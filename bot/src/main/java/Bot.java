import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.*;

/** Personal Telegram bot on top of the Media Downloader API. */
public class Bot {

    static final ObjectMapper JSON = new ObjectMapper();
    static final String BACKEND = env("BACKEND_URL", "http://backend:8080/api/v1");
    static final String CLOUD = "https://api.telegram.org";
    // with api_id and api_hash the files go through our own Bot API server
    static final boolean LOCAL = !env("TELEGRAM_API_ID", "").isEmpty();
    static final String TELEGRAM = env("TELEGRAM_API_URL", LOCAL ? "http://telegram-api:8081" : CLOUD)
            + "/bot" + env("TELEGRAM_BOT_TOKEN", "");
    static final long MAX_BYTES = Long.parseLong(env("MAX_FILE_MB", LOCAL ? "2000" : "50")) * 1_000_000;
    static final Set<String> ALLOWED = new HashSet<>(Arrays.asList(env("TELEGRAM_ALLOWED_IDS", "").split("[,\\s]+")));
    static final Pattern LINK = Pattern.compile("https?://\\S+");
    static final Pattern RANGE = Pattern.compile("(?<!\\S)([\\d:]+)-([\\d:]+)(?!\\S)");

    static final HttpClient backend = HttpClient.newHttpClient();
    static final HttpClient telegram = telegramClient(!LOCAL);
    static final HttpClient web = telegramClient(true);   // for cover images
    static final ExecutorService workers = Executors.newCachedThreadPool();
    static final Semaphore downloads = new Semaphore(3);
    static final Map<String, Pick> picks = new ConcurrentHashMap<>();
    static final Map<String, Choice> choices = new ConcurrentHashMap<>();

    /** What one button means. */
    record Choice(long chat, String title, Map<String, Object> request, String pickId) {}

    /** Several videos behind one link and the ones ticked so far. */
    record Pick(String title, Map<String, Object> base, List<Integer> all, Set<Integer> selected,
                Map<Integer, Integer> messages, Set<Integer> sent, AtomicInteger menu) {}

    static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    // only Telegram goes through the proxy, the backend is local
    static HttpClient telegramClient(boolean useProxy) {
        var builder = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20));
        // a local Bot API server is reached directly
        String proxy = useProxy ? env("TELEGRAM_PROXY", "") : "";
        if (!proxy.isEmpty()) {
            URI uri = URI.create(proxy);
            builder.proxy(ProxySelector.of(new InetSocketAddress(uri.getHost(), uri.getPort())));
        }
        return builder.build();
    }

    public static void main(String[] args) throws InterruptedException {
        if (env("TELEGRAM_BOT_TOKEN", "").isEmpty()) {
            System.err.println("TELEGRAM_BOT_TOKEN is not set");
            System.exit(1);
        }
        System.out.println("Bot started. Allowed IDs: " + ALLOWED);
        if (LOCAL && env("TELEGRAM_API_URL", "").isEmpty()) leaveCloud();
        long offset = 0;
        while (true) {
            try {
                for (JsonNode update : call("getUpdates", Map.of("offset", offset, "timeout", 30)).path("result")) {
                    offset = update.path("update_id").asLong() + 1;
                    workers.submit(() -> handle(update));
                }
            } catch (IOException e) {
                // the message of a network error may contain the URL with the token
                System.err.println("Telegram is unreachable: " + e.getClass().getSimpleName());
                Thread.sleep(5000);
            }
        }
    }

    // Telegram requires logOut before a bot moves to a local server; repeating it is harmless
    static void leaveCloud() throws InterruptedException {
        var request = HttpRequest.newBuilder(URI.create(CLOUD + "/bot" + env("TELEGRAM_BOT_TOKEN", "") + "/logOut"))
                .timeout(Duration.ofSeconds(30)).build();
        while (true) {
            try {
                telegramClient(true).send(request, BodyHandlers.discarding());
                return;
            } catch (IOException e) {
                System.err.println("Telegram is unreachable: " + e.getClass().getSimpleName());
                Thread.sleep(5000);
            }
        }
    }

    static void handle(JsonNode update) {
        boolean button = update.has("callback_query");
        JsonNode event = button ? update.get("callback_query") : update.path("message");
        JsonNode message = button ? event.path("message") : event;
        String user = event.path("from").path("id").asText();
        // strangers and groups get no answer at all
        if (!ALLOWED.contains(user) || !"private".equals(message.path("chat").path("type").asText())) {
            System.out.println("Ignored user ID " + user);
            // first run, nobody is configured yet: tell the person which number to put into .env
            if (ALLOWED.stream().allMatch(String::isBlank) && "private".equals(message.path("chat").path("type").asText())) {
                try { say(message.path("chat").path("id").asLong(), "Ваш ID: " + user + ". Впишите его в TELEGRAM_ALLOWED_IDS в файле .env и перезапустите бота."); }
                catch (Exception ignored) {}
            }
            return;
        }
        long chat = message.path("chat").path("id").asLong();
        try {
            if (button) {
                call("answerCallbackQuery", Map.of("callback_query_id", event.path("id").asText()));
                String data = event.path("data").asText();
                if (data.startsWith("p|")) { pick(chat, message.path("message_id").asInt(), data.split("\\|")); return; }
                Choice choice = choices.get(data);
                if (choice == null) say(chat, "Кнопка устарела, пришлите ссылку ещё раз.");
                else if (download(choice)) {
                    delete(chat, message.path("message_id").asInt());
                    sent(chat, choice.pickId(), (Integer) choice.request().get("item"));
                }
            } else {
                offer(chat, event.path("text").asText());
            }
        } catch (Exception e) {
            System.err.println("Failed: " + e.getClass().getSimpleName());
            try { say(chat, "Что-то пошло не так, попробуйте ещё раз."); } catch (Exception ignored) {}
        }
    }

    static void offer(long chat, String text) throws Exception {
        Matcher link = LINK.matcher(text);
        if (!link.find()) {
            say(chat, "Пришлите ссылку. Чтобы вырезать фрагмент, добавьте время: ссылка 1:30-2:00");
            return;
        }
        Map<String, Object> clip = new HashMap<>();
        Matcher range = RANGE.matcher(text.replace(link.group(), " "));
        if (range.find()) {
            int from = seconds(range.group(1)), to = seconds(range.group(2));
            if (to <= from) { say(chat, "Конец фрагмента должен быть позже начала."); return; }
            clip.put("start", from);
            clip.put("end", to);
        }
        int searching = say(chat, "Ищу варианты…");
        var response = post("/formats", Map.of("url", link.group()));
        if (response.statusCode() != 200) { say(chat, "Не удалось получить варианты для этой ссылки."); return; }
        JsonNode info = JSON.readTree(response.body());
        String title = info.path("title").asText("video");

        List<Integer> indexes = new ArrayList<>();
        Map<Integer, Integer> messages = new ConcurrentHashMap<>();
        String pickId = UUID.randomUUID().toString();
        for (JsonNode item : info.path("items")) {
            Map<String, Object> base = new HashMap<>(clip);
            base.put("url", link.group());
            base.put("embedMetadata", true);
            String name = title;
            if (item.hasNonNull("index")) {
                int index = item.get("index").asInt();
                base.put("item", index);
                indexes.add(index);
                name = title + " (видео " + index + ")";
            }

            List<Map<String, String>> video = new ArrayList<>();
            for (JsonNode v : item.path("video")) {
                video.add(button(chat, v.path("label").asText(), name, pickId, base,
                        Map.of("requestType", "video", "videoFormat", "mp4", "videoQuality", v.path("value").asText())));
            }
            if (video.isEmpty()) {
                video.add(button(chat, "Видео", name, pickId, base,
                        Map.of("requestType", "video", "videoFormat", "mp4", "videoQuality", "best")));
            }
            List<Map<String, String>> audio = new ArrayList<>();
            for (String format : List.of("mp3", "m4a")) {
                audio.add(button(chat, format.toUpperCase(), name, pickId, base,
                        Map.of("requestType", "audio_only", "audioFormat", format, "audioQuality", "best")));
            }
            List<List<Map<String, String>>> rows = new ArrayList<>();
            for (int i = 0; i < video.size(); i += 4) rows.add(video.subList(i, Math.min(i + 4, video.size())));
            rows.add(audio);
            int sentId = preview(chat, item.path("thumbnail").asText(""), name, Map.of("inline_keyboard", rows));
            if (item.hasNonNull("index")) messages.put(item.get("index").asInt(), sentId);
        }

        if (indexes.size() > 1) {
            Map<String, Object> base = new HashMap<>(clip);
            base.put("url", link.group());
            base.put("embedMetadata", true);
            Pick pick = new Pick(title, base, indexes, new ConcurrentSkipListSet<>(), messages,
                    ConcurrentHashMap.newKeySet(), new AtomicInteger());
            picks.put(pickId, pick);
            pick.menu().set(call("sendMessage", Map.of("chat_id", chat, "text", "Или отметьте несколько видео и скачайте разом:",
                    "reply_markup", keyboard(pickId, pick))).path("result").path("message_id").asInt());
        }
        delete(chat, searching);
    }

    static Map<String, Object> keyboard(String id, Pick pick) {
        List<List<Map<String, String>>> rows = new ArrayList<>();
        for (int index : pick.all()) {
            String mark = pick.selected().contains(index) ? "✅ " : "⬜ ";
            rows.add(List.of(key(mark + "Видео " + index, id, String.valueOf(index))));
        }
        rows.add(List.of(key("Отметить все", id, "all")));
        rows.add(List.of(key("Скачать: лучшее", id, "best"), key("Скачать: поменьше", id, "480p")));
        rows.add(List.of(key("Скачать: MP3", id, "mp3")));
        return Map.of("inline_keyboard", rows);
    }

    static Map<String, String> key(String label, String id, String action) {
        return Map.of("text", label, "callback_data", "p|" + id + "|" + action);
    }

    static void pick(long chat, int messageId, String[] data) throws Exception {
        Pick pick = picks.get(data[1]);
        if (pick == null) { say(chat, "Кнопка устарела, пришлите ссылку ещё раз."); return; }
        String action = data[2];
        if (action.matches("\\d+") || action.equals("all")) {
            if (action.equals("all")) pick.selected().addAll(pick.all());
            else if (!pick.selected().remove(Integer.valueOf(action))) pick.selected().add(Integer.valueOf(action));
            try {
                call("editMessageReplyMarkup", Map.of("chat_id", chat, "message_id", messageId, "reply_markup", keyboard(data[1], pick)));
            } catch (IOException ignored) {
                // Telegram answers with an error when nothing changed
            }
            return;
        }
        if (pick.selected().isEmpty()) { say(chat, "Сначала отметьте видео."); return; }
        for (int index : List.copyOf(pick.selected())) {
            Map<String, Object> request = new HashMap<>(pick.base());
            request.put("item", index);
            request.putAll(action.equals("mp3")
                    ? Map.of("requestType", "audio_only", "audioFormat", "mp3", "audioQuality", "best")
                    : Map.of("requestType", "video", "videoFormat", "mp4", "videoQuality", action));
            try {
                if (download(new Choice(chat, pick.title() + " (видео " + index + ")", request, data[1]))) {
                    delete(chat, pick.messages().getOrDefault(index, 0));
                    sent(chat, data[1], index);
                    pick.selected().remove(index);
                }
            } catch (Exception e) {
                say(chat, "Видео " + index + ": не удалось скачать.");
            }
        }
    }

    // the list with check marks goes away once every video has been sent
    static void sent(long chat, String pickId, Integer index) {
        Pick pick = picks.get(pickId);
        if (pick == null || index == null) return;
        pick.sent().add(index);
        if (pick.sent().containsAll(pick.all())) delete(chat, pick.menu().get());
    }

    static void delete(long chat, int messageId) {
        try {
            call("deleteMessage", Map.of("chat_id", chat, "message_id", messageId));
        } catch (Exception ignored) {
            // already deleted
        }
    }

    // The cover is downloaded here and uploaded: Telegram cannot fetch every site's images itself
    static int preview(long chat, String thumbnail, String caption, Object keyboard) throws Exception {
        if (thumbnail.startsWith("http")) {
            try {
                var image = web.send(HttpRequest.newBuilder(URI.create(thumbnail)).timeout(Duration.ofSeconds(20)).build(),
                        BodyHandlers.ofByteArray());
                if (image.statusCode() == 200) {
                    var response = multipart("sendPhoto", "photo", "cover.jpg", BodyPublishers.ofByteArray(image.body()),
                            Map.of("chat_id", String.valueOf(chat),
                                    "caption", caption.substring(0, Math.min(caption.length(), 1000)),
                                    "reply_markup", JSON.writeValueAsString(keyboard)));
                    if (response.statusCode() == 200) return JSON.readTree(response.body()).path("result").path("message_id").asInt();
                }
            } catch (IOException | IllegalArgumentException e) {
                System.out.println("No cover: " + e.getClass().getSimpleName());
            }
        }
        return call("sendMessage", Map.of("chat_id", chat, "text", caption, "reply_markup", keyboard))
                .path("result").path("message_id").asInt();
    }

    static HttpResponse<String> multipart(String method, String field, String name, HttpRequest.BodyPublisher content,
            Map<String, String> fields) throws Exception {
        String line = "--" + UUID.randomUUID();
        StringBuilder head = new StringBuilder();
        fields.forEach((key, value) -> head.append(line).append("\r\nContent-Disposition: form-data; name=\"")
                .append(key).append("\"\r\n\r\n").append(value).append("\r\n"));
        head.append(line).append("\r\nContent-Disposition: form-data; name=\"").append(field)
                .append("\"; filename=\"").append(name).append("\"\r\nContent-Type: application/octet-stream\r\n\r\n");
        return telegram.send(HttpRequest.newBuilder(URI.create(TELEGRAM + "/" + method))
                .header("Content-Type", "multipart/form-data; boundary=" + line.substring(2))
                .POST(BodyPublishers.concat(BodyPublishers.ofString(head.toString()), content,
                        BodyPublishers.ofString("\r\n" + line + "--\r\n")))
                .build(), BodyHandlers.ofString());
    }

    // Telegram allows only 64 bytes of button data, so it holds just a key
    static Map<String, String> button(long chat, String label, String title, String pickId, Map<String, Object> base, Map<String, Object> extra) {
        Map<String, Object> request = new HashMap<>(base);
        request.putAll(extra);
        String key = UUID.randomUUID().toString();
        choices.put(key, new Choice(chat, title, request, pickId));
        return Map.of("text", label, "callback_data", key);
    }

    static boolean download(Choice choice) throws Exception {
        downloads.acquire();
        try {
            int status = say(choice.chat(), "Скачиваю… Большое видео может занять несколько минут.");
            boolean ok = transfer(choice);
            delete(choice.chat(), status);
            return ok;
        } finally {
            downloads.release();
        }
    }

    static boolean transfer(Choice choice) throws Exception {
        long chat = choice.chat();
        var response = post("/downloads", choice.request());
        String id = JSON.readTree(response.body()).path("requestId").asText();
        if (response.statusCode() >= 300 || id.isEmpty()) { say(chat, "Сервер не принял запрос."); return false; }

        // the status stream ends when the download does
        var status = backend.send(request("/downloads/" + id + "/status").build(), BodyHandlers.ofLines());
        try (var lines = status.body()) {
            lines.anyMatch(l -> l.contains("\"completed\"") || l.contains("\"failed") || l.contains("\"code\""));
        }

        Path file = Files.createTempFile("bot", ".bin");
        try {
            var result = backend.send(request("/downloads/" + id + "/file").build(), BodyHandlers.ofFile(file));
            if (result.statusCode() != 200) { say(chat, "Не удалось скачать."); return false; }
            if (Files.size(file) > MAX_BYTES) {
                say(chat, "Файл " + Files.size(file) / 1_000_000 + " МБ больше лимита Telegram. Выберите качество ниже или фрагмент.");
                return false;
            }
            Matcher name = Pattern.compile("\\.(\\w+)\"?$").matcher(result.headers().firstValue("Content-Disposition").orElse(""));
            String extension = name.find() ? name.group(1) : "mp4";
            String title = choice.title().replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim();
            return upload(chat, file, title.substring(0, Math.min(title.length(), 80)) + "." + extension, extension, choice.title());
        } finally {
            Files.deleteIfExists(file);
        }
    }

    static boolean upload(long chat, Path file, String name, String extension, String title) throws Exception {
        String method = extension.equals("mp4") ? "sendVideo" : extension.matches("mp3|m4a") ? "sendAudio" : "sendDocument";
        // the caption is shown under the file; Telegram allows 1024 characters
        var response = multipart(method, method.substring(4).toLowerCase(), name, BodyPublishers.ofFile(file),
                Map.of("chat_id", String.valueOf(chat), "caption", title.substring(0, Math.min(title.length(), 1000))));
        if (response.statusCode() == 200) return true;
        say(chat, "Telegram не принял файл (код " + response.statusCode() + ").");
        return false;
    }

    static int seconds(String time) {
        int total = 0;
        for (String part : time.split(":")) total = total * 60 + Integer.parseInt(part);
        return total;
    }

    static HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create(BACKEND + path));
    }

    static HttpResponse<String> post(String path, Object body) throws Exception {
        return backend.send(request(path).header("Content-Type", "application/json")
                .POST(BodyPublishers.ofString(JSON.writeValueAsString(body))).build(), BodyHandlers.ofString());
    }

    static JsonNode call(String method, Object body) throws IOException, InterruptedException {
        var response = telegram.send(HttpRequest.newBuilder(URI.create(TELEGRAM + "/" + method))
                .timeout(Duration.ofSeconds(60)).header("Content-Type", "application/json")
                .POST(BodyPublishers.ofString(JSON.writeValueAsString(body))).build(), BodyHandlers.ofString());
        if (response.statusCode() != 200) throw new IOException("HTTP " + response.statusCode());
        return JSON.readTree(response.body());
    }

    static int say(long chat, String text) throws Exception {
        return call("sendMessage", Map.of("chat_id", chat, "text", text)).path("result").path("message_id").asInt();
    }
}
