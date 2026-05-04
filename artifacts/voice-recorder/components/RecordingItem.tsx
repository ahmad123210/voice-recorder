import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Audio } from 'expo-av';
import * as Sharing from 'expo-sharing';
import * as Haptics from 'expo-haptics';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { RecordingMetadata } from '@/context/RecordingContext';

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m > 0) return `${m}:${rem.toString().padStart(2, '0')}`;
  return `0:${rem.toString().padStart(2, '0')}`;
}

function formatSize(bytes: number): string {
  if (bytes === 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (isToday) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

interface Props {
  item: RecordingMetadata;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  isCurrentlyPlaying: boolean;
  onPlayToggle: (id: string) => void;
}

export default function RecordingItem({
  item,
  onDelete,
  onRename,
  isCurrentlyPlaying,
  onPlayToggle,
}: Props) {
  const colors = useColors();
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [progress, setProgress] = useState(0);
  const [isRenaming, setIsRenaming] = useState(false);
  const [nameInput, setNameInput] = useState(item.name);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const progressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<TextInput>(null);

  const stopPlayback = useCallback(async () => {
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (sound) {
      try {
        await sound.stopAsync();
        await sound.unloadAsync();
      } catch { }
      setSound(null);
    }
    setProgress(0);
    Animated.spring(progressAnim, { toValue: 0, useNativeDriver: false }).start();
  }, [sound, progressAnim]);

  useEffect(() => {
    if (!isCurrentlyPlaying && sound) {
      stopPlayback();
    }
  }, [isCurrentlyPlaying]);

  useEffect(() => {
    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
      sound?.unloadAsync().catch(() => { });
    };
  }, [sound]);

  const handlePlayToggle = useCallback(async () => {
    if (isCurrentlyPlaying) {
      await stopPlayback();
      onPlayToggle('');
      return;
    }

    try {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
      const { sound: s } = await Audio.Sound.createAsync({ uri: item.uri });
      setSound(s);
      onPlayToggle(item.id);
      await s.playAsync();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      progressTimerRef.current = setInterval(async () => {
        try {
          const status = await s.getStatusAsync();
          if (!status.isLoaded) return;
          const pct = status.durationMillis
            ? status.positionMillis / status.durationMillis
            : 0;
          setProgress(pct);
          Animated.timing(progressAnim, {
            toValue: pct,
            duration: 80,
            useNativeDriver: false,
          }).start();
          if (status.didJustFinish) {
            if (progressTimerRef.current) clearInterval(progressTimerRef.current);
            setProgress(0);
            Animated.spring(progressAnim, { toValue: 0, useNativeDriver: false }).start();
            onPlayToggle('');
          }
        } catch { }
      }, 100);
    } catch (e) {
      console.warn('Playback error', e);
    }
  }, [isCurrentlyPlaying, item, stopPlayback, onPlayToggle, progressAnim]);

  const handleShare = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      const available = await Sharing.isAvailableAsync();
      if (available) {
        await Sharing.shareAsync(item.uri, { mimeType: 'audio/m4a' });
      }
    } catch (e) {
      console.warn('Share error', e);
    }
  }, [item]);

  const handleDelete = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Delete Recording',
      `Delete "${item.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => onDelete(item.id),
        },
      ]
    );
  }, [item, onDelete]);

  const handleRenameConfirm = useCallback(() => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== item.name) {
      onRename(item.id, trimmed);
    }
    setIsRenaming(false);
  }, [nameInput, item, onRename]);

  return (
    <View style={[styles.container, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <TouchableOpacity
        style={styles.playBtn}
        onPress={handlePlayToggle}
        activeOpacity={0.8}
      >
        <View
          style={[
            styles.playCircle,
            {
              backgroundColor: isCurrentlyPlaying
                ? colors.recordingActive + '22'
                : colors.accent + '33',
              borderColor: isCurrentlyPlaying ? colors.recordingActive : colors.primary,
            },
          ]}
        >
          <Feather
            name={isCurrentlyPlaying ? 'pause' : 'play'}
            size={18}
            color={isCurrentlyPlaying ? colors.recordingActive : colors.primary}
          />
        </View>
      </TouchableOpacity>

      <View style={styles.info}>
        {isRenaming ? (
          <TextInput
            ref={inputRef}
            style={[styles.nameInput, { color: colors.foreground, borderColor: colors.primary }]}
            value={nameInput}
            onChangeText={setNameInput}
            onSubmitEditing={handleRenameConfirm}
            onBlur={handleRenameConfirm}
            autoFocus
            returnKeyType="done"
            selectTextOnFocus
          />
        ) : (
          <Text
            style={[styles.name, { color: colors.foreground }]}
            numberOfLines={1}
            onPress={() => setIsRenaming(true)}
          >
            {item.name}
          </Text>
        )}
        <View style={styles.meta}>
          <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
            {formatDate(item.createdAt)}
          </Text>
          <Text style={[styles.dot, { color: colors.mutedForeground }]}>·</Text>
          <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
            {formatDuration(item.duration)}
          </Text>
          {item.size > 0 && (
            <>
              <Text style={[styles.dot, { color: colors.mutedForeground }]}>·</Text>
              <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
                {formatSize(item.size)}
              </Text>
            </>
          )}
        </View>

        {isCurrentlyPlaying && (
          <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
            <Animated.View
              style={[
                styles.progressFill,
                {
                  backgroundColor: colors.recordingActive,
                  width: progressAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>
        )}
      </View>

      <View style={styles.actions}>
        {Platform.OS !== 'web' && (
          <TouchableOpacity onPress={handleShare} style={styles.actionBtn} activeOpacity={0.7}>
            <Feather name="share-2" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => {
            setIsRenaming(true);
            setNameInput(item.name);
            setTimeout(() => inputRef.current?.focus(), 100);
          }}
          style={styles.actionBtn}
          activeOpacity={0.7}
        >
          <Feather name="edit-2" size={16} color={colors.mutedForeground} />
        </TouchableOpacity>
        <TouchableOpacity onPress={handleDelete} style={styles.actionBtn} activeOpacity={0.7}>
          <Feather name="trash-2" size={16} color={colors.destructive} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
    marginBottom: 10,
  },
  playBtn: {
    flexShrink: 0,
  },
  playCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  name: {
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
  },
  nameInput: {
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
    borderBottomWidth: 1,
    paddingBottom: 2,
    paddingTop: 0,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  dot: {
    fontSize: 12,
  },
  progressTrack: {
    height: 2,
    borderRadius: 1,
    marginTop: 6,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: 4,
    flexShrink: 0,
  },
  actionBtn: {
    padding: 6,
  },
});
