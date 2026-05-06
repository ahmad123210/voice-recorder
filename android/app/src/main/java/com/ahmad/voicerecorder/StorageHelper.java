package com.ahmad.voicerecorder;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class StorageHelper {

    private static final String PREFS = "voice_recorder_prefs";
    private static final String KEY = "recordings_v1";

    public static void saveRecording(Context ctx, Recording rec) {
        List<Recording> list = getAll(ctx);
        list.add(0, rec);
        persist(ctx, list);
    }

    public static List<Recording> getAll(Context ctx) {
        List<Recording> list = new ArrayList<>();
        try {
            String json = prefs(ctx).getString(KEY, "[]");
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                list.add(new Recording(
                        o.getString("id"),
                        o.getString("path"),
                        o.getString("name"),
                        o.getLong("createdAt"),
                        o.getLong("duration"),
                        o.getLong("size")
                ));
            }
        } catch (JSONException ignored) {
        }
        return list;
    }

    public static void delete(Context ctx, String id) {
        List<Recording> list = getAll(ctx);
        list.removeIf(r -> r.id.equals(id));
        persist(ctx, list);
    }

    public static void rename(Context ctx, String id, String newName) {
        List<Recording> list = getAll(ctx);
        for (Recording r : list) {
            if (r.id.equals(id)) {
                r.name = newName;
                break;
            }
        }
        persist(ctx, list);
    }

    private static void persist(Context ctx, List<Recording> list) {
        try {
            JSONArray arr = new JSONArray();
            for (Recording r : list) {
                JSONObject o = new JSONObject();
                o.put("id", r.id);
                o.put("path", r.path);
                o.put("name", r.name);
                o.put("createdAt", r.createdAt);
                o.put("duration", r.duration);
                o.put("size", r.size);
                arr.put(o);
            }
            prefs(ctx).edit().putString(KEY, arr.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
