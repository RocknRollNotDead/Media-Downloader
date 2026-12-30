package com.scrappyz.ytdlp.download.api.controller;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.TimeUnit;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.scrappyz.ytdlp.config.properties.PathProperties;
import com.scrappyz.ytdlp.config.properties.YtdlpProperties;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@RestController
@RequiredArgsConstructor
@RequestMapping("/formats")
@Slf4j
public class FormatsController {

    // Values the download endpoint (and the DB constraint) accepts
    private static final int[] BUCKETS = {144, 240, 360, 480, 720, 1080, 1440, 2160};

    private final PathProperties paths;
    private final YtdlpProperties ytdlp;
    private final ObjectMapper mapper;
    private final com.scrappyz.ytdlp.download.domain.service.helper.CookieStore cookies;
    private final com.scrappyz.ytdlp.download.domain.service.helper.ProxyDetector proxy;

    public record FormatsRequest(String url) {}
    public record VideoOption(String value, String label) {}
    public record Item(Integer index, Double duration, Double startTime, String thumbnail, List<VideoOption> video) {}
    public record FormatsResponse(String title, List<Item> items) {}

    @PostMapping
    public ResponseEntity<?> formats(@RequestBody FormatsRequest request) throws IOException, InterruptedException {
        String url = request.url() == null ? "" : request.url().trim();
        if(!url.startsWith("http://") && !url.startsWith("https://")) {
            return error("Invalid URL");
        }

        List<String> commands = new ArrayList<>(List.of(
            paths.getYtdlpBinPath().toString(), "-J", "--no-playlist", "--playlist-items", "1-10", "--no-warnings", "--encoding", "utf-8"));
        java.nio.file.Path cookieCopy = cookies.copyForRun();
        if(cookieCopy != null) {
            commands.addAll(List.of("--cookies", cookieCopy.toString()));
        } else if(ytdlp.isUseCookies()) {
            if(ytdlp.getCookiesPath() == null || ytdlp.getCookiesPath().isEmpty()) {
                commands.addAll(List.of("--cookies-from-browser", ytdlp.getBrowserCookies()));
            } else {
                commands.addAll(List.of("--cookies", ytdlp.getCookiesPath()));
            }
        }
        commands.addAll(proxy.args());
        commands.add("--"); // the URL can never be read as an option
        commands.add(url);

        File out = File.createTempFile("formats", ".json");
        File err = File.createTempFile("formats", ".log");
        try {
            // the first request sometimes fails on a flaky VPN or site, so try twice
            for(int attempt = 1; ; attempt++) {
                Process process = new ProcessBuilder(commands).redirectOutput(out).redirectError(err).start();
                if(!process.waitFor(60, TimeUnit.SECONDS)) {
                    process.destroyForcibly();
                    return error("Timed out while reading formats");
                }
                if(process.exitValue() == 0) break;
                // not readString: it throws on text that is not valid UTF-8 (Windows messages)
                log.warn("yt-dlp failed (attempt {}): {}", attempt,
                    new String(java.nio.file.Files.readAllBytes(err.toPath()), java.nio.charset.StandardCharsets.UTF_8));
                if(attempt == 2) return error("Could not read formats for this link");
            }
            return ResponseEntity.ok(parse(mapper.readTree(out)));
        } finally {
            cookies.discard(cookieCopy);
            out.delete();
            err.delete();
        }
    }

    FormatsResponse parse(JsonNode info) {
        List<Item> items = new ArrayList<>();
        if(info.has("entries")) { // several videos behind one link
            int position = 0;
            for(JsonNode entry : info.path("entries")) {
                position++;
                items.add(item(entry.path("playlist_index").asInt(position), entry));
            }
        } else {
            items.add(item(null, info));
        }
        return new FormatsResponse(info.path("title").asText(""), items);
    }

    private Item item(Integer index, JsonNode info) {
        // bucket -> tallest mp4 format that falls into it
        TreeMap<Integer, JsonNode> found = new TreeMap<>();
        for(JsonNode f : info.path("formats")) {
            int height = f.path("height").asInt(0);
            if(height <= 0 || "none".equals(f.path("vcodec").asText()) || !"mp4".equals(f.path("ext").asText())) {
                continue;
            }
            for(int bucket : BUCKETS) {
                if(height <= bucket) {
                    JsonNode current = found.get(bucket);
                    if(current == null || height > current.path("height").asInt()) found.put(bucket, f);
                    break;
                }
            }
        }

        List<VideoOption> video = new ArrayList<>();
        for(Map.Entry<Integer, JsonNode> e : found.descendingMap().entrySet()) {
            int height = e.getValue().path("height").asInt();
            int width = e.getValue().path("width").asInt(height);
            // the short side is what people call "1080p", also for vertical video
            video.add(new VideoOption(e.getKey() + "p", Math.min(width, height) + "p"));
        }
        Double duration = info.hasNonNull("duration") ? info.get("duration").asDouble() : null; // seconds
        Double startTime = info.hasNonNull("start_time") ? info.get("start_time").asDouble() : null; // from ?t= in the link
        String thumbnail = info.hasNonNull("thumbnail") ? info.get("thumbnail").asText() : null;
        return new Item(index, duration, startTime, thumbnail, video);
    }

    private ResponseEntity<Map<String, String>> error(String message) {
        return ResponseEntity.unprocessableEntity().body(Map.of("message", message));
    }
}
