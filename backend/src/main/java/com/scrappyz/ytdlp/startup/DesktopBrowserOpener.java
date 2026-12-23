package com.scrappyz.ytdlp.startup;

import java.io.IOException;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import lombok.extern.slf4j.Slf4j;

// Opens the UI once the Windows app has started
@Component
@Profile("desktop")
@Slf4j
public class DesktopBrowserOpener {

    @EventListener(ApplicationReadyEvent.class)
    public void open() {
        String url = "http://localhost:8765/api/v1/";
        log.info("Open {} in your browser. Close this window to stop the app.", url);
        try {
            new ProcessBuilder("rundll32", "url.dll,FileProtocolHandler", url).start();
        } catch(IOException e) {
            log.warn("Could not open the browser: {}", e.getMessage());
        }
    }
}
