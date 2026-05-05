import React, { useCallback, useEffect, useRef } from "react";
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useRecording } from "@/context/RecordingContext";
import Waveform from "@/components/Waveform";
import SensitivitySlider from "@/components/SensitivitySlider";
import TimerPicker from "@/components/TimerPicker";
import DeveloperBadge from "@/components/DeveloperBadge";

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0)
    return `${h}:${(m % 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
  return `${m.toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
}

function StatusLabel({ state, isVA }: { state: string; isVA: boolean }) {
  const colors = useColors();
  const colorMap: Record<string, string> = {
    idle: colors.mutedForeground,
    monitoring: colors.monitoring,
    "voice-detected": colors.voiceDetected,
    "post-buffer": colors.postBuffer,
    "manual-recording": colors.recordingActive,
  };
  const labelMap: Record<string, string> = {
    idle: "TAP TO START",
    monitoring: isVA ? "LISTENING…" : "MONITORING",
    "voice-detected": "CAPTURING",
    "post-buffer": "SAVING…",
    "manual-recording": "RECORDING",
  };

  return (
    <Text
      style={[
        styles.statusLabel,
        { color: colorMap[state] ?? colors.mutedForeground },
      ]}
    >
      {labelMap[state] ?? "IDLE"}
    </Text>
  );
}

export default function RecorderScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const {
    recorderState,
    isVoiceActivated,
    sensitivity,
    meteringHistory,
    currentLevel,
    timerSeconds,
    manualDuration,
    startMonitoring,
    stopMonitoring,
    startManualRecording,
    stopManualRecording,
    setIsVoiceActivated,
    setSensitivity,
    setTimerSeconds,
    requestPermissions,
  } = useRecording();

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const dotAnim = useRef(new Animated.Value(1)).current;

  const isActive =
    recorderState === "monitoring" ||
    recorderState === "voice-detected" ||
    recorderState === "post-buffer" ||
    recorderState === "manual-recording";

  useEffect(() => {
    requestPermissions();
  }, []);

  useEffect(() => {
    if (
      recorderState === "manual-recording" ||
      recorderState === "voice-detected"
    ) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
        ]),
      );
      const glow = Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 0,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      );
      pulse.start();
      glow.start();
      return () => {
        pulse.stop();
        glow.stop();
      };
    } else {
      pulseAnim.setValue(1);
      glowAnim.setValue(0);
    }
  }, [recorderState]);

  useEffect(() => {
    if (isActive) {
      const blink = Animated.loop(
        Animated.sequence([
          Animated.timing(dotAnim, {
            toValue: 0.2,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(dotAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ]),
      );
      blink.start();
      return () => blink.stop();
    } else {
      dotAnim.setValue(1);
    }
  }, [isActive]);

  const handleMainButton = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isActive) {
      if (isVoiceActivated) {
        await stopMonitoring();
      } else {
        await stopManualRecording();
      }
    } else {
      if (isVoiceActivated) {
        await startMonitoring();
      } else {
        await startManualRecording();
      }
    }
  }, [
    isActive,
    isVoiceActivated,
    startMonitoring,
    stopMonitoring,
    startManualRecording,
    stopManualRecording,
  ]);

  const btnColor = () => {
    if (recorderState === "manual-recording") return colors.recordingActive;
    if (recorderState === "voice-detected") return colors.voiceDetected;
    if (recorderState === "post-buffer") return colors.postBuffer;
    if (recorderState === "monitoring") return colors.monitoring;
    return colors.primary;
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const botPad = Platform.OS === "web" ? 34 : insets.bottom + 90;

  // Convert dBFS (-80 to 0) → volume percentage (0–100%)
  const volumePct = Math.round(Math.max(0, Math.min(100, ((currentLevel + 80) / 80) * 100)));
  const dbNormalized = Math.max(0, Math.min(1, (currentLevel + 80) / 80));
  const dbColor =
    currentLevel > sensitivity ? colors.voiceDetected : colors.primary;
  // Threshold marker position using same scale
  const thresholdPct = Math.max(0, Math.min(100, ((sensitivity + 80) / 80) * 100));

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: topPad, paddingBottom: botPad },
        ]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <Text style={[styles.appTitle, { color: colors.foreground }]}>
            Voice Recorder
          </Text>
          {isActive && (
            <Animated.View
              style={[
                styles.liveBadge,
                {
                  backgroundColor: colors.recordingActive + "22",
                  opacity: dotAnim,
                },
              ]}
            >
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: colors.recordingActive },
                ]}
              />
              <Text
                style={[styles.liveText, { color: colors.recordingActive }]}
              >
                LIVE
              </Text>
            </Animated.View>
          )}
        </View>

        {/* Waveform */}
        <View
          style={[
            styles.waveContainer,
            { backgroundColor: colors.muted, borderColor: colors.border },
          ]}
        >
          <Waveform
            history={meteringHistory}
            state={recorderState}
            barCount={48}
          />
        </View>

        {/* Status + Level */}
        <View style={styles.statusRow}>
          <StatusLabel state={recorderState} isVA={isVoiceActivated} />
          {recorderState === "manual-recording" && (
            <Text style={[styles.duration, { color: colors.recordingActive }]}>
              {formatDuration(manualDuration)}
            </Text>
          )}
        </View>

        {/* dB meter */}
        <View style={styles.dbRow}>
          <View style={[styles.dbTrack, { backgroundColor: colors.border }]}>
            <View
              style={[
                styles.dbFill,
                {
                  width: `${dbNormalized * 100}%`,
                  backgroundColor: dbColor,
                },
              ]}
            />
            {isVoiceActivated && (
              <View
                style={[
                  styles.dbThreshold,
                  {
                    left: `${thresholdPct}%`,
                    backgroundColor: colors.mutedForeground,
                  },
                ]}
              />
            )}
          </View>
          <Text style={[styles.dbLabel, { color: dbColor }]}>
            Volume: {volumePct}%
          </Text>
        </View>

        {/* Main button */}
        <View style={styles.buttonSection}>
          <Animated.View
            style={[
              styles.glowRing,
              {
                borderColor: btnColor(),
                opacity: glowAnim,
                transform: [{ scale: pulseAnim }],
              },
            ]}
          />
          <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
            <Pressable
              onPress={handleMainButton}
              style={({ pressed }) => [
                styles.mainButton,
                {
                  backgroundColor: isActive ? btnColor() : colors.card,
                  borderColor: btnColor(),
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Feather
                name={isActive ? "square" : "mic"}
                size={30}
                color={isActive ? "#fff" : btnColor()}
              />
            </Pressable>
          </Animated.View>
          <Text style={[styles.buttonHint, { color: colors.mutedForeground }]}>
            {isActive ? "Tap to stop" : "Tap to start"}
          </Text>
        </View>

        {/* Controls */}
        <View
          style={[
            styles.controls,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {/* Mode toggle */}
          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                !isVoiceActivated && {
                  backgroundColor: colors.accent + "55",
                  borderColor: colors.primary,
                },
              ]}
              onPress={() => {
                if (isActive) return;
                setIsVoiceActivated(false);
                Haptics.selectionAsync();
              }}
              activeOpacity={0.8}
              disabled={isActive}
            >
              <Feather
                name="mic"
                size={14}
                color={
                  !isVoiceActivated ? colors.primary : colors.mutedForeground
                }
              />
              <Text
                style={[
                  styles.modeBtnText,
                  {
                    color: !isVoiceActivated
                      ? colors.primary
                      : colors.mutedForeground,
                  },
                ]}
              >
                Manual
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                isVoiceActivated && {
                  backgroundColor: colors.accent + "55",
                  borderColor: colors.primary,
                },
              ]}
              onPress={() => {
                if (isActive) return;
                setIsVoiceActivated(true);
                Haptics.selectionAsync();
              }}
              activeOpacity={0.8}
              disabled={isActive}
            >
              <Feather
                name="activity"
                size={14}
                color={
                  isVoiceActivated ? colors.primary : colors.mutedForeground
                }
              />
              <Text
                style={[
                  styles.modeBtnText,
                  {
                    color: isVoiceActivated
                      ? colors.primary
                      : colors.mutedForeground,
                  },
                ]}
              >
                Smart Detect
              </Text>
            </TouchableOpacity>
          </View>

          {/* Sensitivity slider — only in Smart Detect mode */}
          {isVoiceActivated && (
            <View style={styles.sliderSection}>
              <View
                style={[styles.divider, { backgroundColor: colors.border }]}
              />
              <SensitivitySlider
                value={sensitivity}
                min={-70}
                max={-15}
                onChange={setSensitivity}
                label="Threshold"
              />
            </View>
          )}

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Timer */}
          <View style={styles.timerRow}>
            <View style={styles.timerRowInner}>
              <TimerPicker value={timerSeconds} onChange={setTimerSeconds} />
            </View>
          </View>
        </View>

        {/* Info note for smart detect */}
        {isVoiceActivated && (
          <Text style={[styles.infoNote, { color: colors.mutedForeground }]}>
            Smart Detect starts recording
          </Text>
        )}

        <DeveloperBadge />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: 20,
    gap: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
  },
  appTitle: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveText: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    letterSpacing: 1,
  },
  waveContainer: {
    height: 140,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    overflow: "hidden",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  statusLabel: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 2,
  },
  duration: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
    letterSpacing: 1,
  },
  dbRow: {
    gap: 6,
  },
  dbTrack: {
    height: 4,
    borderRadius: 2,
    overflow: "hidden",
    position: "relative",
  },
  dbFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 2,
  },
  dbThreshold: {
    position: "absolute",
    width: 2,
    top: -2,
    bottom: -2,
    borderRadius: 1,
  },
  dbLabel: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    textAlign: "right",
  },
  buttonSection: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    gap: 12,
  },
  glowRing: {
    position: "absolute",
    width: 106,
    height: 106,
    borderRadius: 53,
    borderWidth: 2,
  },
  mainButton: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonHint: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  controls: {
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 8,
    overflow: "hidden",
  },
  modeRow: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
  },
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
  },
  modeBtnText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  sliderSection: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 12,
  },
  divider: {
    height: 1,
    marginHorizontal: 0,
  },
  timerRow: {
    padding: 12,
  },
  timerRowInner: {
    flexDirection: "row",
  },
  infoNote: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 18,
    paddingBottom: 8,
  },
});
