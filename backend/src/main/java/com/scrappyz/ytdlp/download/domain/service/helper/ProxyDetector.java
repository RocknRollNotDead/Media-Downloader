package com.scrappyz.ytdlp.download.domain.service.helper;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import lombok.extern.slf4j.Slf4j;

// Finds the local proxy of a VPN client, so the desktop app works without any setup.
// ytdlp.proxy: "auto" = detect, empty = leave it to the environment, anything else = use as is
@Component
@Slf4j
public class ProxyDetector {

    // default HTTP proxy ports of popular VPN clients (Happ, v2rayN, Clash, Nekoray)
    private static final int[] PORTS = {10809, 10808, 7890, 2081};

    private final String setting;

    public ProxyDetector(@Value("${ytdlp.proxy:}") String setting) {
        this.setting = setting;
    }

    // Checked on every run: the VPN may be switched on or off while the app is open
    public List<String> args() {
        String proxy = setting.equals("auto") ? detect() : setting;
        if(proxy == null || proxy.isBlank()) return List.of(); // direct connection or TUN
        log.info("Using proxy {}", proxy);
        return List.of("--proxy", proxy);
    }

    String detect() {
        List<String> candidates = new ArrayList<>();
        String env = System.getenv("HTTPS_PROXY");
        if(env != null) candidates.add(env);
        String system = windowsProxy();
        if(system != null) candidates.add(system);
        for(int port : PORTS) candidates.add("http://127.0.0.1:" + port);
        return candidates.stream().filter(ProxyDetector::works).findFirst().orElse(null);
    }

    // true if an HTTP proxy at this address opens a tunnel to YouTube
    static boolean works(String proxy) {
        try(Socket socket = new Socket()) {
            URI uri = URI.create(proxy);
            socket.connect(new InetSocketAddress(uri.getHost(), uri.getPort()), 300);
            socket.setSoTimeout(4000);
            socket.getOutputStream().write("CONNECT www.youtube.com:443 HTTP/1.1\r\nHost: www.youtube.com:443\r\n\r\n"
                .getBytes(StandardCharsets.US_ASCII));
            String status = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII)).readLine();
            return status != null && status.contains(" 200");
        } catch(IOException | IllegalArgumentException e) {
            return false;
        }
    }

    // the "system proxy" from Windows settings; null elsewhere or when it is off
    private static String windowsProxy() {
        if(!System.getProperty("os.name").startsWith("Windows")) return null;
        String key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";
        try {
            if(!query(key, "ProxyEnable").contains("0x1")) return null;
            // either "host:port" or "http=host:port;https=host:port;..."
            Matcher match = Pattern.compile("REG_SZ\\s+(?:.*?https?=)?([\\w.\\-]+:\\d+)").matcher(query(key, "ProxyServer"));
            return match.find() ? "http://" + match.group(1) : null;
        } catch(IOException e) {
            return null;
        }
    }

    private static String query(String key, String value) throws IOException {
        Process process = new ProcessBuilder("reg", "query", key, "/v", value).start();
        return new String(process.getInputStream().readAllBytes());
    }
}
