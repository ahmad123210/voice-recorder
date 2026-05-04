import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useRecording } from '@/context/RecordingContext';
import RecordingItem from '@/components/RecordingItem';

export default function RecordingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { recordings, deleteRecording, renameRecording } = useRecording();
  const [playingId, setPlayingId] = useState('');

  const handlePlayToggle = useCallback((id: string) => {
    setPlayingId(id);
  }, []);

  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const botPad = Platform.OS === 'web' ? 34 : insets.bottom + 90;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>
          Recordings
        </Text>
        <Text style={[styles.headerCount, { color: colors.mutedForeground }]}>
          {recordings.length} {recordings.length === 1 ? 'file' : 'files'}
        </Text>
      </View>

      {recordings.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyIcon, { color: colors.mutedForeground }]}>
            ⏺
          </Text>
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            No recordings yet
          </Text>
          <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
            Head to the Recorder tab to capture audio
          </Text>
        </View>
      ) : (
        <FlatList
          data={recordings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: botPad },
          ]}
          renderItem={({ item }) => (
            <RecordingItem
              item={item}
              onDelete={deleteRecording}
              onRename={renameRecording}
              isCurrentlyPlaying={playingId === item.id}
              onPlayToggle={handlePlayToggle}
            />
          )}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: 'Inter_700Bold',
  },
  headerCount: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    marginTop: 2,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 40,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    textAlign: 'center',
    lineHeight: 20,
  },
});
