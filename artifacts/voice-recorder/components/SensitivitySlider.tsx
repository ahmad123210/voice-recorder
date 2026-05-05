import React, { useCallback, useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';

interface Props {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  label?: string;
}

export default function SensitivitySlider({
  value,
  min = -80,
  max = -10,
  onChange,
  label = 'Sensitivity',
}: Props) {
  const colors = useColors();
  const trackWidth = useRef(0);
  const pan = useRef(new Animated.Value(0)).current;

  const pct = (value - min) / (max - min);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { },
      onPanResponderMove: (_, gs) => {
        if (trackWidth.current <= 0) return;
        const currentPct = (value - min) / (max - min);
        const newPct = Math.max(0, Math.min(1, currentPct + gs.dx / trackWidth.current));
        const newVal = Math.round(min + newPct * (max - min));
        onChange(newVal);
      },
      onPanResponderRelease: () => { },
    })
  ).current;

  const thumbPos = `${pct * 100}%`;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: colors.mutedForeground }]}>{label}</Text>
        <Text style={[styles.value, { color: colors.primary }]}>
          {Math.round((1 - (value - min) / (max - min)) * 100)}% sensitive
        </Text>
      </View>
      <View
        style={[styles.track, { backgroundColor: colors.border }]}
        onLayout={(e) => { trackWidth.current = e.nativeEvent.layout.width; }}
        {...panResponder.panHandlers}
      >
        <View
          style={[
            styles.fill,
            { width: thumbPos, backgroundColor: colors.primary },
          ]}
        />
        <View
          style={[
            styles.thumb,
            {
              left: thumbPos,
              backgroundColor: colors.primary,
              shadowColor: colors.primary,
            },
          ]}
        />
      </View>
      <View style={styles.labels}>
        <Text style={[styles.endLabel, { color: colors.mutedForeground }]}>Any sound</Text>
        <Text style={[styles.endLabel, { color: colors.mutedForeground }]}>Loud only</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingHorizontal: 4,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  value: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  track: {
    height: 4,
    borderRadius: 2,
    position: 'relative',
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    marginLeft: -10,
    top: -8,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 4,
  },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  endLabel: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
  },
});
