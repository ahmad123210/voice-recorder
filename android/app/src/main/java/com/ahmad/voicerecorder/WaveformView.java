package com.ahmad.voicerecorder;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;

public class WaveformView extends View {

    private static final int HISTORY_SIZE = 50;
    private static final int NOISE_FLOOR = 500;

    private final int[] history = new int[HISTORY_SIZE];
    private final Paint activePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint idlePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint detectedPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();

    private int activeColor = Color.parseColor("#D0BCFF");
    private boolean isActive = false;

    public WaveformView(Context context, AttributeSet attrs) {
        super(context, attrs);
        activePaint.setColor(Color.parseColor("#D0BCFF"));
        idlePaint.setColor(Color.parseColor("#2D293E"));
        detectedPaint.setColor(Color.parseColor("#FF9F0A"));
    }

    public void addAmplitude(int amplitude, int color) {
        System.arraycopy(history, 1, history, 0, HISTORY_SIZE - 1);
        history[HISTORY_SIZE - 1] = amplitude;
        isActive = true;
        activePaint.setColor(color);
        invalidate();
    }

    public void reset() {
        for (int i = 0; i < HISTORY_SIZE; i++) history[i] = 0;
        isActive = false;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        int w = getWidth();
        int h = getHeight();
        if (w == 0 || h == 0) return;

        float slotWidth = (float) w / (HISTORY_SIZE * 1.45f);
        float barWidth = slotWidth * 0.72f;
        float cornerR = barWidth / 2f;

        for (int i = 0; i < HISTORY_SIZE; i++) {
            int amp = history[i];
            float norm;
            if (amp <= NOISE_FLOOR) {
                norm = 0.03f;
            } else {
                norm = (float) (amp - NOISE_FLOOR) / (32767f - NOISE_FLOOR);
                norm = Math.max(0.03f, Math.min(1f, norm));
            }

            float barH = norm * h;
            float x = i * slotWidth;
            float top = (h - barH) / 2f;
            float bottom = top + barH;

            rect.set(x, top, x + barWidth, bottom);
            canvas.drawRoundRect(rect, cornerR, cornerR, isActive ? activePaint : idlePaint);
        }
    }
}
