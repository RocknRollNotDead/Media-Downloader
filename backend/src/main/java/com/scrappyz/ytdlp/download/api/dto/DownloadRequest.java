package com.scrappyz.ytdlp.download.api.dto;

import lombok.Getter;
import lombok.Setter;

@Getter @Setter
public class DownloadRequest {
    
    private String requestType;
    private String url;
    private String videoFormat;
    private String videoQuality;
    private String audioQuality;
    private String audioFormat;
    private boolean embedMetadata;
    private Integer start; // clip bounds in seconds, both or neither (not stored in DB)
    private Integer end;
    private Integer item; // 1-based video number when a link has several (not stored in DB)

}
