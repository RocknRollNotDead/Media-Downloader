package com.scrappyz.ytdlp.download.api.controller;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import com.scrappyz.ytdlp.download.domain.service.helper.CookieStore;

import lombok.RequiredArgsConstructor;

// The content is never sent back. The custom header stops other websites from calling this silently.
@RestController
@RequiredArgsConstructor
@RequestMapping("/cookies")
public class CookiesController {

    private final CookieStore store;

    @GetMapping
    public Map<String, Boolean> status() {
        return Map.of("present", store.exists());
    }

    @PostMapping
    public ResponseEntity<?> upload(@RequestHeader("X-Requested-With") String by, @RequestParam("file") MultipartFile file) throws IOException {
        String text = new String(file.getBytes(), StandardCharsets.UTF_8);
        // Netscape format: 7 tab-separated fields per cookie
        boolean valid = text.lines().anyMatch(line -> line.split("\t", -1).length == 7);
        if(!valid) return ResponseEntity.unprocessableEntity().build();
        // yt-dlp rejects a file without this first line
        if(text.startsWith("\uFEFF")) text = text.substring(1);
        if(!text.startsWith("# Netscape HTTP Cookie File") && !text.startsWith("# HTTP Cookie File")) {
            text = "# Netscape HTTP Cookie File\n" + text;
        }
        store.save(text.getBytes(StandardCharsets.UTF_8));
        return ResponseEntity.ok(status());
    }

    @DeleteMapping
    public Map<String, Boolean> delete(@RequestHeader("X-Requested-With") String by) throws IOException {
        store.delete();
        return status();
    }
}
