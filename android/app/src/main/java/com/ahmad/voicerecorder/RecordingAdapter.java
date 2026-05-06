package com.ahmad.voicerecorder;

import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.ImageButton;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class RecordingAdapter extends ArrayAdapter<Recording> {

    private MediaPlayer currentPlayer;
    private String currentPlayingId = "";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable progressRunnable;
    private ProgressBar currentProgressBar;
    private ImageButton currentPlayButton;
    private final RecordingsActivity activity;

    public RecordingAdapter(RecordingsActivity activity, List<Recording> recordings) {
        super(activity, 0, recordings);
        this.activity = activity;
    }

    @Override
    public View getView(int position, View convertView, ViewGroup parent) {
        if (convertView == null) {
            convertView = LayoutInflater.from(getContext())
                    .inflate(R.layout.item_recording, parent, false);
        }

        Recording rec = getItem(position);
        if (rec == null) return convertView;

        TextView nameText = convertView.findViewById(R.id.nameText);
        TextView metaText = convertView.findViewById(R.id.metaText);
        ImageButton playButton = convertView.findViewById(R.id.playButton);
        ImageButton deleteButton = convertView.findViewById(R.id.deleteButton);
        ImageButton shareButton = convertView.findViewById(R.id.shareButton);
        ProgressBar progressBar = convertView.findViewById(R.id.progressBar);

        nameText.setText(rec.name);
        metaText.setText(formatMeta(rec));

        boolean isPlaying = rec.id.equals(currentPlayingId);
        playButton.setImageResource(isPlaying ? R.drawable.ic_pause : R.drawable.ic_play);
        progressBar.setVisibility(isPlaying ? View.VISIBLE : View.GONE);

        playButton.setOnClickListener(v -> togglePlay(rec, playButton, progressBar));
        deleteButton.setOnClickListener(v -> confirmDelete(rec, position));
        shareButton.setOnClickListener(v -> share(rec));
        nameText.setOnLongClickListener(v -> { showRename(rec, nameText); return true; });

        return convertView;
    }

    private void togglePlay(Recording rec, ImageButton btn, ProgressBar progress) {
        if (rec.id.equals(currentPlayingId)) {
            stopPlayback();
            return;
        }
        stopPlayback();

        File file = new File(rec.path);
        if (!file.exists()) {
            Toast.makeText(getContext(), "File not found", Toast.LENGTH_SHORT).show();
            return;
        }

        currentPlayer = new MediaPlayer();
        currentPlayingId = rec.id;
        currentPlayButton = btn;
        currentProgressBar = progress;

        try {
            currentPlayer.setDataSource(rec.path);
            currentPlayer.prepare();
            currentPlayer.start();
        } catch (Exception e) {
            stopPlayback();
            Toast.makeText(getContext(), "Cannot play file", Toast.LENGTH_SHORT).show();
            return;
        }

        btn.setImageResource(R.drawable.ic_pause);
        progress.setVisibility(View.VISIBLE);
        progress.setMax(currentPlayer.getDuration());

        currentPlayer.setOnCompletionListener(mp -> stopPlayback());

        progressRunnable = new Runnable() {
            @Override public void run() {
                if (currentPlayer != null && currentPlayer.isPlaying()) {
                    progress.setProgress(currentPlayer.getCurrentPosition());
                    handler.postDelayed(this, 80);
                }
            }
        };
        handler.post(progressRunnable);

        notifyDataSetChanged();
    }

    public void stopPlayback() {
        if (progressRunnable != null) { handler.removeCallbacks(progressRunnable); progressRunnable = null; }
        if (currentPlayer != null) {
            try { if (currentPlayer.isPlaying()) currentPlayer.stop(); } catch (Exception ignored) {}
            currentPlayer.release();
            currentPlayer = null;
        }
        currentPlayingId = "";
        notifyDataSetChanged();
    }

    private void confirmDelete(Recording rec, int position) {
        new android.app.AlertDialog.Builder(getContext())
                .setTitle(R.string.delete)
                .setMessage(R.string.delete_confirm)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.delete, (d, w) -> {
                    StorageHelper.delete(getContext(), rec.id);
                    new File(rec.path).delete();
                    remove(rec);
                    notifyDataSetChanged();
                    activity.updateCount();
                })
                .show();
    }

    private void share(Recording rec) {
        File file = new File(rec.path);
        if (!file.exists()) {
            Toast.makeText(getContext(), "File not found", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(getContext(),
                    getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("audio/m4a");
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getContext().startActivity(Intent.createChooser(intent, "Share recording"));
        } catch (Exception e) {
            Toast.makeText(getContext(), "Cannot share file", Toast.LENGTH_SHORT).show();
        }
    }

    private void showRename(Recording rec, TextView nameView) {
        EditText input = new EditText(getContext());
        input.setText(rec.name);
        input.setTextColor(Color.parseColor("#E6E1E5"));
        input.setBackgroundColor(Color.parseColor("#2D293E"));
        input.setPadding(32, 20, 32, 20);
        input.selectAll();

        new AlertDialog.Builder(getContext())
                .setTitle(R.string.rename)
                .setView(input)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton("Save", (d, w) -> {
                    String name = input.getText().toString().trim();
                    if (!name.isEmpty()) {
                        rec.name = name;
                        StorageHelper.rename(getContext(), rec.id, name);
                        notifyDataSetChanged();
                    }
                })
                .show();
    }

    private String formatMeta(Recording rec) {
        // Date
        Date d = new Date(rec.createdAt);
        Date now = new Date();
        String dateStr;
        if (isSameDay(d, now)) {
            dateStr = new SimpleDateFormat("HH:mm", Locale.US).format(d);
        } else {
            dateStr = new SimpleDateFormat("MMM d", Locale.US).format(d);
        }
        // Duration
        long s = rec.duration / 1000;
        String dur = String.format(Locale.US, "%d:%02d", s / 60, s % 60);
        // Size
        String size = "";
        if (rec.size > 0) {
            if (rec.size < 1024 * 1024) size = " · " + (rec.size / 1024) + " KB";
            else size = String.format(Locale.US, " · %.1f MB", rec.size / 1048576.0);
        }
        return dateStr + " · " + dur + size;
    }

    private boolean isSameDay(Date a, Date b) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyyMMdd", Locale.US);
        return fmt.format(a).equals(fmt.format(b));
    }
}
