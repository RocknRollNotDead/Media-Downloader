package com.scrappyz.ytdlp.download.api.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;

class FormatsControllerUnitTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private final FormatsController controller = new FormatsController(null, null, mapper, null, null);

    private FormatsController.FormatsResponse parse(String json) throws Exception {
        return controller.parse(mapper.readTree(json));
    }

    @Test
    void verticalVideoIsLabelledByShortSide() throws Exception {
        var item = parse("""
            {"title":"short","duration":12.5,"thumbnail":"https://example.com/a.jpg","formats":[
              {"ext":"mp4","vcodec":"avc1","width":1080,"height":1920},
              {"ext":"mp4","vcodec":"avc1","width":720,"height":1280}
            ]}""").items().get(0);

        assertEquals(List.of(
            new FormatsController.VideoOption("2160p", "1080p"),
            new FormatsController.VideoOption("1440p", "720p")), item.video());
        assertEquals(12.5, item.duration());
        assertEquals("https://example.com/a.jpg", item.thumbnail());
        assertNull(item.index());
    }

    @Test
    void audioAndNonMp4FormatsAreSkipped() throws Exception {
        var item = parse("""
            {"formats":[
              {"ext":"m4a","vcodec":"none"},
              {"ext":"webm","vcodec":"vp9","width":3840,"height":2160},
              {"ext":"mp4","vcodec":"avc1","width":640,"height":360}
            ]}""").items().get(0);

        assertEquals(List.of(new FormatsController.VideoOption("360p", "360p")), item.video());
        assertNull(item.duration());
    }

    @Test
    void everyVideoOfAPostBecomesAnItem() throws Exception {
        var response = parse("""
            {"title":"post","entries":[{"playlist_index":1,"formats":[]},{"playlist_index":2,"formats":[]}]}""");

        assertEquals("post", response.title());
        assertEquals(List.of(1, 2), response.items().stream().map(FormatsController.Item::index).toList());
    }
}
