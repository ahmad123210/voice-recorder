package com.ahmad.voicerecorder;

public class Recording {
    public String id;
    public String path;
    public String name;
    public long createdAt;
    public long duration;
    public long size;

    public Recording(String id, String path, String name, long createdAt, long duration, long size) {
        this.id = id;
        this.path = path;
        this.name = name;
        this.createdAt = createdAt;
        this.duration = duration;
        this.size = size;
    }
}
