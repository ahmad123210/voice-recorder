package com.ahmad.voicerecorder;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageButton;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class MainActivity extends AppCompatActivity {

    private static final String TAG = "VoiceRecorder";
    private static final int REQUEST_PERMISSION = 1;
    private static final int POLL_MS = 80;
    private static final int POST_BUFFER_MS = 1500;
    private static final int MIN_VOICE_FRAMES = 3;

    private enum State { IDLE, MONITORING, VOICE_DETECTED, POST_BUFFER, MANUAL_RECORDING }

    private State state = State.IDLE;
    private boolean isVoiceActivated = false;

    private MediaRecorder mediaRecorder;
    private String currentFilePath;
    private long recordingStartTime;
    private int voiceFrameCount = 0;
    private int sensitivityThreshold = 8000;
    private Integer autoStopSeconds = null;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable pollRunnable;
    private Runnable postBufferRunnable;
    private Runnable autoStopRunnable;
    private Runnable blinkRunnable;

    // UI
    private WaveformView waveformView;
    private TextView statusText;
    private TextView volumeText;
    private TextView durationText;
    private TextView liveBadge;
    private ProgressBar volumeBar;
    private ImageButton recordButton;
    private SeekBar sensitivitySeekBar;
    private View sensitivityGroup;
    private TextView sensitivityLabel;
    private TextView btnManual;
    private TextView btnSmartDetect;
    private TextView timerButton;
    private TextView buttonHint;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_main);
        initViews();
        setupListeners();
        requestAudioPermission();
    }

    private void initViews() {
        waveformView = findViewById(R.id.waveformView);
        statusText = findViewById(R.id.statusText);
        volumeText = findViewById(R.id.volumeText);
        durationText = findViewById(R.id.durationText);
        liveBadge = findViewById(R.id.liveBadge);
        volumeBar = findViewById(R.id.volumeBar);
        recordButton = findViewById(R.id.recordButton);
        sensitivitySeekBar = findViewById(R.id.sensitivitySeekBar);
        sensitivityGroup = findViewById(R.id.sensitivityGroup);
        sensitivityLabel = findViewById(R.id.sensitivityLabel);
        btnManual = findViewById(R.id.btnManual);
        btnSmartDetect = findViewById(R.id.btnSmartDetect);
        timerButton = findViewById(R.id.timerButton);
        buttonHint = findViewById(R.id.buttonHint);

        updateSensitivityFromSeekBar(30); // default: 70% sensitive → threshold ~1200
    }

    private void setupListeners() {
        recordButton.setOnClickListener(v -> handleMainButton());

        btnManual.setOnClickListener(v -> {
            if (state != State.IDLE) return;
            isVoiceActivated = false;
            sensitivityGroup.setVisibility(View.GONE);
            btnManual.setBackgroundResource(R.drawable.pill_bg_active);
            btnManual.setTextColor(Color.parseColor("#D0BCFF"));
            btnSmartDetect.setBackgroundResource(R.drawable.pill_bg);
            btnSmartDetect.setTextColor(Color.parseColor("#938F99"));
        });

        btnSmartDetect.setOnClickListener(v -> {
            if (state != State.IDLE) return;
            isVoiceActivated = true;
            sensitivityGroup.setVisibility(View.VISIBLE);
            btnSmartDetect.setBackgroundResource(R.drawable.pill_bg_active);
            btnSmartDetect.setTextColor(Color.parseColor("#D0BCFF"));
            btnManual.setBackgroundResource(R.drawable.pill_bg);
            btnManual.setTextColor(Color.parseColor("#938F99"));
        });

        sensitivitySeekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar sb, int p, boolean u) { updateSensitivityFromSeekBar(p); }
            @Override public void onStartTrackingTouch(SeekBar sb) {}
            @Override public void onStopTrackingTouch(SeekBar sb) {}
        });

        timerButton.setOnClickListener(v -> showTimerDialog());

        findViewById(R.id.recordingsButton).setOnClickListener(v ->
                startActivity(new Intent(this, RecordingsActivity.class)));
    }

    private void updateSensitivityFromSeekBar(int progress) {
        // Logarithmic mapping:
        //   progress=0   (left  / "Any sound")  → threshold ~300  (very sensitive)
        //   progress=100 (right / "Loud only")   → threshold ~20000 (barely triggers)
        double minThresh = 300.0;
        double maxThresh = 20000.0;
        sensitivityThreshold = (int) (minThresh * Math.pow(maxThresh / minThresh, progress / 100.0));
        if (sensitivityLabel != null) {
            // higher progress = less sensitive → label shows inverse
            sensitivityLabel.setText((100 - progress) + "% sensitive");
        }
    }

    private void handleMainButton() {
        switch (state) {
            case IDLE:
                if (isVoiceActivated) startMonitoring();
                else startManualRecording();
                break;
            case MONITORING:
            case VOICE_DETECTED:
            case POST_BUFFER:
                stopMonitoring();
                break;
            case MANUAL_RECORDING:
                stopManualRecording();
                break;
        }
    }

    // ── MONITORING MODE ──────────────────────────────────────────────────────

    private void startMonitoring() {
        if (!checkPermission()) return;
        try {
            beginRecording();
            state = State.MONITORING;
            updateUI();
            startPolling();
            scheduleAutoStop();
        } catch (IOException e) {
            Log.e(TAG, "startMonitoring", e);
            Toast.makeText(this, "Failed to start: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private void stopMonitoring() {
        State prev = state;
        cancelAllTimers();
        state = State.IDLE;
        voiceFrameCount = 0;

        stopMediaRecorder();

        if ((prev == State.VOICE_DETECTED || prev == State.POST_BUFFER) && currentFilePath != null) {
            saveCurrentRecording();
        } else {
            deleteCurrentFile();
        }
        currentFilePath = null;
        waveformView.reset();
        updateUI();
    }

    // ── MANUAL MODE ──────────────────────────────────────────────────────────

    private void startManualRecording() {
        if (!checkPermission()) return;
        try {
            beginRecording();
            state = State.MANUAL_RECORDING;
            updateUI();
            startPolling();
            scheduleAutoStop();
        } catch (IOException e) {
            Log.e(TAG, "startManual", e);
        }
    }

    private void stopManualRecording() {
        cancelAllTimers();
        state = State.IDLE;
        stopMediaRecorder();
        saveCurrentRecording();
        currentFilePath = null;
        waveformView.reset();
        updateUI();
    }

    // ── CORE RECORDING ───────────────────────────────────────────────────────

    private void beginRecording() throws IOException {
        File dir = getExternalFilesDir(null);
        if (dir == null) dir = getFilesDir();
        String ts = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
        currentFilePath = dir.getAbsolutePath() + "/rec_" + ts + ".m4a";
        recordingStartTime = System.currentTimeMillis();

        mediaRecorder = new MediaRecorder();
        mediaRecorder.setAudioSource(MediaRecorder.AudioSource.MIC);
        mediaRecorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
        mediaRecorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
        mediaRecorder.setAudioSamplingRate(44100);
        mediaRecorder.setAudioEncodingBitRate(128000);
        mediaRecorder.setOutputFile(currentFilePath);
        mediaRecorder.prepare();
        mediaRecorder.start();
    }

    private void stopMediaRecorder() {
        if (mediaRecorder != null) {
            try { mediaRecorder.stop(); } catch (Exception ignored) {}
            try { mediaRecorder.release(); } catch (Exception ignored) {}
            mediaRecorder = null;
        }
    }

    private void saveCurrentRecording() {
        if (currentFilePath == null) return;
        File file = new File(currentFilePath);
        if (!file.exists() || file.length() < 1024) {
            file.delete();
            return;
        }
        long duration = System.currentTimeMillis() - recordingStartTime;
        long now = System.currentTimeMillis();
        String name = "Rec " + new SimpleDateFormat("MMM d, HH:mm", Locale.US).format(new Date());
        Recording rec = new Recording(String.valueOf(now), currentFilePath, name, now, duration, file.length());
        StorageHelper.saveRecording(this, rec);
        Toast.makeText(this, "✓ Saved: " + name, Toast.LENGTH_SHORT).show();
    }

    private void deleteCurrentFile() {
        if (currentFilePath != null) new File(currentFilePath).delete();
    }

    // ── POLLING + VOICE ACTIVATION ───────────────────────────────────────────

    private void startPolling() {
        pollRunnable = new Runnable() {
            @Override
            public void run() {
                if (mediaRecorder == null) return;
                int amplitude = 0;
                try { amplitude = mediaRecorder.getMaxAmplitude(); } catch (Exception e) { return; }

                int pct = (int) ((amplitude / 32767f) * 100);
                int waveColor = getWaveColor();
                waveformView.addAmplitude(amplitude, waveColor);
                volumeBar.setProgress(pct);
                volumeText.setText(String.format(Locale.US, "Volume: %d%%", pct));

                if (state == State.MANUAL_RECORDING) {
                    long elapsed = System.currentTimeMillis() - recordingStartTime;
                    long s = elapsed / 1000;
                    durationText.setText(String.format(Locale.US, "%02d:%02d", s / 60, s % 60));
                }

                if (isVoiceActivated) processVoiceActivation(amplitude);

                handler.postDelayed(this, POLL_MS);
            }
        };
        handler.post(pollRunnable);
    }

    private void processVoiceActivation(int amplitude) {
        if (amplitude > sensitivityThreshold) {
            voiceFrameCount++;
            if (postBufferRunnable != null) {
                handler.removeCallbacks(postBufferRunnable);
                postBufferRunnable = null;
            }
            if (voiceFrameCount >= MIN_VOICE_FRAMES && state == State.MONITORING) {
                state = State.VOICE_DETECTED;
                updateUI();
            }
            if (state == State.POST_BUFFER) {
                state = State.VOICE_DETECTED;
                updateUI();
            }
        } else {
            voiceFrameCount = 0;
            if (state == State.VOICE_DETECTED && postBufferRunnable == null) {
                state = State.POST_BUFFER;
                updateUI();
                postBufferRunnable = () -> {
                    postBufferRunnable = null;
                    saveAndRestartForVA();
                };
                handler.postDelayed(postBufferRunnable, POST_BUFFER_MS);
            }
        }
    }

    private void saveAndRestartForVA() {
        stopMediaRecorder();
        saveCurrentRecording();
        currentFilePath = null;
        voiceFrameCount = 0;
        state = State.MONITORING;
        updateUI();
        try {
            beginRecording();
        } catch (IOException e) {
            Log.e(TAG, "saveAndRestartForVA", e);
            state = State.IDLE;
            updateUI();
        }
    }

    // ── TIMERS ───────────────────────────────────────────────────────────────

    private void scheduleAutoStop() {
        if (autoStopSeconds == null) return;
        autoStopRunnable = () -> {
            if (state == State.MANUAL_RECORDING) stopManualRecording();
            else stopMonitoring();
        };
        handler.postDelayed(autoStopRunnable, autoStopSeconds * 1000L);
    }

    private void cancelAllTimers() {
        if (pollRunnable != null) { handler.removeCallbacks(pollRunnable); pollRunnable = null; }
        if (postBufferRunnable != null) { handler.removeCallbacks(postBufferRunnable); postBufferRunnable = null; }
        if (autoStopRunnable != null) { handler.removeCallbacks(autoStopRunnable); autoStopRunnable = null; }
        if (blinkRunnable != null) { handler.removeCallbacks(blinkRunnable); blinkRunnable = null; }
    }

    // ── UI ───────────────────────────────────────────────────────────────────

    private int getWaveColor() {
        switch (state) {
            case VOICE_DETECTED: return Color.parseColor("#FF9F0A");
            case POST_BUFFER:    return Color.parseColor("#5AC8FA");
            case MANUAL_RECORDING: return Color.parseColor("#FF453A");
            default: return Color.parseColor("#D0BCFF");
        }
    }

    private void updateUI() {
        switch (state) {
            case IDLE:
                statusText.setText("TAP TO START");
                statusText.setTextColor(Color.parseColor("#938F99"));
                recordButton.setBackgroundResource(R.drawable.btn_circle_bg);
                recordButton.setImageResource(R.drawable.ic_mic);
                buttonHint.setText("Tap to start");
                liveBadge.setVisibility(View.GONE);
                durationText.setVisibility(View.GONE);
                volumeText.setText("Volume: 0%");
                volumeBar.setProgress(0);
                break;

            case MONITORING:
                statusText.setText(isVoiceActivated ? "LISTENING…" : "MONITORING");
                statusText.setTextColor(Color.parseColor("#30D158"));
                recordButton.setBackgroundResource(R.drawable.btn_circle_active);
                recordButton.setImageResource(R.drawable.ic_stop);
                buttonHint.setText("Tap to stop");
                liveBadge.setVisibility(View.VISIBLE);
                durationText.setVisibility(View.GONE);
                break;

            case VOICE_DETECTED:
                statusText.setText("CAPTURING");
                statusText.setTextColor(Color.parseColor("#FF9F0A"));
                break;

            case POST_BUFFER:
                statusText.setText("SAVING…");
                statusText.setTextColor(Color.parseColor("#5AC8FA"));
                break;

            case MANUAL_RECORDING:
                statusText.setText("RECORDING");
                statusText.setTextColor(Color.parseColor("#FF453A"));
                recordButton.setBackgroundResource(R.drawable.btn_circle_active);
                recordButton.setImageResource(R.drawable.ic_stop);
                buttonHint.setText("Tap to stop");
                liveBadge.setVisibility(View.VISIBLE);
                durationText.setVisibility(View.VISIBLE);
                break;
        }
    }

    private void showTimerDialog() {
        String[] labels = {"Off", "30 sec", "1 min", "2 min", "5 min", "10 min", "30 min"};
        Integer[] vals = {null, 30, 60, 120, 300, 600, 1800};
        new AlertDialog.Builder(this, R.style.AppTheme_Dialog)
                .setTitle("Auto-stop timer")
                .setItems(labels, (d, which) -> {
                    autoStopSeconds = vals[which];
                    timerButton.setText(autoStopSeconds == null ? "⏱ No timer" : "⏱ Stop after " + labels[which]);
                    timerButton.setTextColor(autoStopSeconds != null
                            ? Color.parseColor("#D0BCFF") : Color.parseColor("#938F99"));
                })
                .show();
    }

    // ── PERMISSIONS ──────────────────────────────────────────────────────────

    private boolean checkPermission() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            Toast.makeText(this, getString(R.string.permission_required), Toast.LENGTH_LONG).show();
            requestAudioPermission();
            return false;
        }
        return true;
    }

    private void requestAudioPermission() {
        ActivityCompat.requestPermissions(this,
                new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_PERMISSION);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == REQUEST_PERMISSION && (results.length == 0 || results[0] != PackageManager.PERMISSION_GRANTED)) {
            Toast.makeText(this, getString(R.string.permission_required), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        cancelAllTimers();
        stopMediaRecorder();
    }
}
