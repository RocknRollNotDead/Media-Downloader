package com.scrappyz.ytdlp.download.domain.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class QualityUnitTest {

    @Test
    void videoQuality() {
        assertEquals("best", YtdlpDownloadService.resolveVideoQuality(null));
        assertEquals("1440", YtdlpDownloadService.resolveVideoQuality("1440p"));
        assertEquals("720", YtdlpDownloadService.resolveVideoQuality("1000p"));
        assertEquals("144", YtdlpDownloadService.resolveVideoQuality("100p"));
    }

    @Test
    void audioQuality() {
        assertEquals("best", YtdlpDownloadService.resolveAudioQuality(""));
        assertEquals("192", YtdlpDownloadService.resolveAudioQuality("192kbps"));
        assertEquals("128", YtdlpDownloadService.resolveAudioQuality("160kbps"));
    }
}
