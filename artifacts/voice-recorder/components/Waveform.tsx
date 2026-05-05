import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { RecorderState } from '@/context/RecordingContext';

interface Props {
  history: number[];
  state: RecorderState;
  barCount?: number;
}

// Noise floor at -55 dBFS — anything below appears as flat bars (silence)
function normalizeDb(db: number): number {
  const noiseFloor = -55;
  const max = -5;
  if (db <= noiseFloor) return 0.03;
  return Math.max(0.03, Math.min(1, (db - noiseFloor) / (max - noiseFloor)));
}

export default function Waveform({ history, state, barCount = 48 }: Props) {
  const colors = useColors();
  const animValues = useRef<Animated.Value[]>(
    Array.from({ length: barCount }, () => new Animated.Value(0.04))
  ).current;

  const getBarColor = () => {
    switch (state) {
      case 'voice-detected': return colors.voiceDetected;
      case 'post-buffer': return colors.postBuffer;
      case 'manual-recording': return colors.recordingActive;
      case 'monitoring': return colors.waveformActive;
      default: return colors.waveformIdle;
    }
  };

  useEffect(() => {
    const slice = history.slice(-barCount);
    const anims = slice.map((db, i) =>
      Animated.spring(animValues[i], {
        toValue: normalizeDb(db),
        useNativeDriver: false,
        speed: 30,
        bounciness: 0,
      })
    );
    Animated.parallel(anims).start();
  }, [history]);

  const barColor = getBarColor();
  const isActive = state !== 'idle';

  return (
    <View style={styles.container}>
      {animValues.map((anim, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            {
              backgroundColor: isActive ? barColor : colors.waveformIdle,
              height: anim.interpolate({
                inputRange: [0, 1],
                outputRange: ['2%', '100%'],
              }),
              opacity: isActive ? 1 : 0.4,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    width: '100%',
    height: '100%',
  },
  bar: {
    flex: 1,
    borderRadius: 3,
    maxWidth: 6,
  },
});
