package com.scrappyz.ytdlp.download.domain.service.helper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

// cookies.txt uploaded through the UI
@Component
public class CookieStore {

    private final Path file;

    public CookieStore(@Value("${ytdlp.cookies-store:${user.dir}/storage/cookies.txt}") String path) {
        this.file = Path.of(path);
    }

    public boolean exists() { return Files.exists(file); }

    public void save(byte[] content) throws IOException {
        Files.createDirectories(file.toAbsolutePath().getParent());
        Files.write(file, content);
    }

    public void delete() throws IOException { Files.deleteIfExists(file); }

    // yt-dlp rewrites its cookie file, so every run gets a private copy
    public Path copyForRun() {
        if(!exists()) return null;
        try {
            Path copy = Files.createTempFile("cookies", ".txt");
            Files.copy(file, copy, StandardCopyOption.REPLACE_EXISTING);
            return copy;
        } catch(IOException e) {
            return null;
        }
    }

    public void discard(Path copy) {
        if(copy != null) copy.toFile().delete();
    }
}
