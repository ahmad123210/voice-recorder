package com.ahmad.voicerecorder;

import android.os.Bundle;
import android.view.View;
import android.widget.ListView;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

import java.util.List;

public class RecordingsActivity extends AppCompatActivity {

    private RecordingAdapter adapter;
    private ListView listView;
    private View emptyView;
    private TextView countText;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_recordings);

        listView = findViewById(R.id.recordingsList);
        emptyView = findViewById(R.id.emptyView);
        countText = findViewById(R.id.countText);

        findViewById(R.id.backButton).setOnClickListener(v -> finish());

        loadRecordings();
    }

    private void loadRecordings() {
        List<Recording> recordings = StorageHelper.getAll(this);
        adapter = new RecordingAdapter(this, recordings);
        listView.setAdapter(adapter);
        updateCount();
    }

    public void updateCount() {
        int count = adapter != null ? adapter.getCount() : 0;
        countText.setText(count + (count == 1 ? " file" : " files"));
        listView.setVisibility(count > 0 ? View.VISIBLE : View.GONE);
        emptyView.setVisibility(count > 0 ? View.GONE : View.VISIBLE);
    }

    @Override
    protected void onResume() {
        super.onResume();
        loadRecordings();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (adapter != null) adapter.stopPlayback();
    }
}
