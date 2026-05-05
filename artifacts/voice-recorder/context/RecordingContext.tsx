import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Audio } from 'expo-av';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';

const STORAGE_KEY = '@voice_recorder_v1';
const RECORDINGS_DIR =
  FileSystem.documentDirectory
    ? FileSystem.documentDirectory + 'recordings/'
    : null;
const HISTORY_SIZE = 50;
const POLL_MS = 80;
const POST_BUFFER_MS = 1500;

export interface RecordingMetadata {
  id: string;
  uri: string;
  name: string;
  createdAt: number;
  duration: number;
  size: number;
}

export type RecorderState =
  | 'idle'
  | 'monitoring'
  | 'voice-detected'
  | 'post-buffer'
  | 'manual-recording';

interface RecordingContextType {
  recorderState: RecorderState;
  hasPermission: boolean;
  isVoiceActivated: boolean;
  sensitivity: number;
  meteringHistory: number[];
  currentLevel: number;
  timerSeconds: number | null;
  recordings: RecordingMetadata[];
  manualDuration: number;
  requestPermissions: () => Promise<boolean>;
  startMonitoring: () => Promise<void>;
  stopMonitoring: () => Promise<void>;
  startManualRecording: () => Promise<void>;
  stopManualRecording: () => Promise<void>;
  setIsVoiceActivated: (v: boolean) => void;
  setSensitivity: (v: number) => void;
  setTimerSeconds: (v: number | null) => void;
  deleteRecording: (id: string) => Promise<void>;
  renameRecording: (id: string, name: string) => Promise<void>;
  refreshRecordings: () => Promise<void>;
}

const Ctx = createContext<RecordingContextType | null>(null);

const RECORDING_OPTIONS: Audio.RecordingOptions = {
  isMeteringEnabled: true,
  android: {
    extension: '.m4a',
    outputFormat: Audio.AndroidOutputFormat.MPEG_4,
    audioEncoder: Audio.AndroidAudioEncoder.AAC,
    sampleRate: 44100,
    numberOfChannels: 1,
    bitRate: 128000,
  },
  ios: {
    extension: '.m4a',
    outputFormat: Audio.IOSOutputFormat.MPEG4AAC,
    audioQuality: Audio.IOSAudioQuality.HIGH,
    sampleRate: 44100,
    numberOfChannels: 1,
    bitRate: 128000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 128000,
  },
};

export function RecordingProvider({ children }: { children: React.ReactNode }) {
  const [recorderState, setRecorderState] = useState<RecorderState>('idle');
  const [hasPermission, setHasPermission] = useState(false);
  const [isVoiceActivated, setIsVoiceActivated] = useState(false);
  const [sensitivity, setSensitivity] = useState(-40);
  const [meteringHistory, setMeteringHistory] = useState<number[]>(
    Array(HISTORY_SIZE).fill(-80)
  );
  const [currentLevel, setCurrentLevel] = useState(-80);
  const [timerSeconds, setTimerSeconds] = useState<number | null>(null);
  const [recordings, setRecordings] = useState<RecordingMetadata[]>([]);
  const [manualDuration, setManualDuration] = useState(0);

  const recordingRef = useRef<Audio.Recording | null>(null);
  const pollRef = useRef<NodeJS.Timeout | null>(null);
  const postBufferRef = useRef<NodeJS.Timeout | null>(null);
  const autoStopRef = useRef<NodeJS.Timeout | null>(null);
  const durationRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef(0);
  // Consecutive frames above threshold required before triggering (avoids noise spikes)
  const voiceFramesRef = useRef(0);
  const stateRef = useRef<RecorderState>('idle');
  const sensitivityRef = useRef(-40);
  const isVARef = useRef(false);
  const timerSecondsRef = useRef<number | null>(null);

  useEffect(() => { stateRef.current = recorderState; }, [recorderState]);
  useEffect(() => { sensitivityRef.current = sensitivity; }, [sensitivity]);
  useEffect(() => { isVARef.current = isVoiceActivated; }, [isVoiceActivated]);
  useEffect(() => { timerSecondsRef.current = timerSeconds; }, [timerSeconds]);

  const saveList = useCallback(async (list: RecordingMetadata[]) => {
    const sorted = [...list].sort((a, b) => b.createdAt - a.createdAt);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
    setRecordings(sorted);
  }, []);

  const refreshRecordings = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) setRecordings(JSON.parse(raw));
    } catch { }
  }, []);

  useEffect(() => { refreshRecordings(); }, [refreshRecordings]);

  const requestPermissions = useCallback(async (): Promise<boolean> => {
    try {
      const { granted } = await Audio.requestPermissionsAsync();
      if (granted) {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });
      }
      setHasPermission(granted);
      return granted;
    } catch {
      return false;
    }
  }, []);

  const beginRecording = useCallback(async () => {
    const rec = new Audio.Recording();
    await rec.prepareToRecordAsync(RECORDING_OPTIONS);
    await rec.startAsync();
    recordingRef.current = rec;
    startTimeRef.current = Date.now();
    return rec;
  }, []);

  const finalizeRecording = useCallback(
    async (rec: Audio.Recording): Promise<RecordingMetadata | null> => {
      try {
        await rec.stopAndUnloadAsync();
        const uri = rec.getURI();
        if (!uri) return null;

        const duration = Date.now() - startTimeRef.current;
        const now = Date.now();
        const id = now.toString() + Math.random().toString(36).substr(2, 6);
        const date = new Date(now);
        const name = `Rec ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;

        let finalUri = uri;
        let size = 0;

        if (RECORDINGS_DIR && Platform.OS !== 'web') {
          const dirInfo = await FileSystem.getInfoAsync(RECORDINGS_DIR);
          if (!dirInfo.exists) {
            await FileSystem.makeDirectoryAsync(RECORDINGS_DIR, { intermediates: true });
          }
          const dest = RECORDINGS_DIR + `rec_${id}.m4a`;
          await FileSystem.moveAsync({ from: uri, to: dest });
          finalUri = dest;
          const info = await FileSystem.getInfoAsync(dest, { size: true });
          size = (info as any).size ?? 0;
        }

        return { id, uri: finalUri, name, createdAt: now, duration, size };
      } catch (e) {
        console.warn('Finalize error', e);
        return null;
      }
    },
    []
  );

  const saveAndRestartForVA = useCallback(async () => {
    const rec = recordingRef.current;
    recordingRef.current = null;
    setRecorderState('monitoring');

    if (rec) {
      const meta = await finalizeRecording(rec);
      if (meta) {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const list: RecordingMetadata[] = raw ? JSON.parse(raw) : [];
        await saveList([meta, ...list]);
      }
    }

    try {
      await beginRecording();
    } catch { }
  }, [finalizeRecording, saveList, beginRecording]);

  const poll = useCallback(() => {
    const rec = recordingRef.current;
    if (!rec) return;

    rec.getStatusAsync().then((status) => {
      if (!status.isRecording) return;
      const level = status.metering ?? -80;
      setCurrentLevel(level);
      setMeteringHistory((prev) => [...prev.slice(1), level]);

      if (!isVARef.current) return;

      const state = stateRef.current;
      const thresh = sensitivityRef.current;

      if (level > thresh) {
        voiceFramesRef.current++;
        // Cancel post-buffer if voice returned
        if (postBufferRef.current) {
          clearTimeout(postBufferRef.current);
          postBufferRef.current = null;
        }
        // Require 3 consecutive frames (~240ms) to confirm real voice, not a noise spike
        if (voiceFramesRef.current >= 3 && state === 'monitoring') {
          setRecorderState('voice-detected');
        }
        if (state === 'post-buffer') {
          setRecorderState('voice-detected');
        }
      } else {
        voiceFramesRef.current = 0; // reset on silence
        if (state === 'voice-detected' && !postBufferRef.current) {
          setRecorderState('post-buffer');
          postBufferRef.current = setTimeout(() => {
            postBufferRef.current = null;
            saveAndRestartForVA();
          }, POST_BUFFER_MS);
        }
      }
    }).catch(() => { });
  }, [saveAndRestartForVA]);

  const clearAll = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (postBufferRef.current) { clearTimeout(postBufferRef.current); postBufferRef.current = null; }
    if (autoStopRef.current) { clearTimeout(autoStopRef.current); autoStopRef.current = null; }
    if (durationRef.current) { clearInterval(durationRef.current); durationRef.current = null; }
  }, []);

  const resetMeter = useCallback(() => {
    setCurrentLevel(-80);
    setMeteringHistory(Array(HISTORY_SIZE).fill(-80));
  }, []);

  const startMonitoring = useCallback(async () => {
    const ok = hasPermission || (await requestPermissions());
    if (!ok) return;

    try {
      await beginRecording();
      setRecorderState('monitoring');
      pollRef.current = setInterval(poll, POLL_MS);

      const secs = timerSecondsRef.current;
      if (secs) {
        autoStopRef.current = setTimeout(async () => {
          await stopMonitoringRef.current();
        }, secs * 1000);
      }
    } catch (e) {
      console.warn('startMonitoring error', e);
    }
  }, [hasPermission, requestPermissions, beginRecording, poll]);

  const stopMonitoring = useCallback(async () => {
    clearAll();
    const rec = recordingRef.current;
    recordingRef.current = null;
    const state = stateRef.current;

    if (rec) {
      if (state === 'voice-detected' || state === 'post-buffer') {
        const meta = await finalizeRecording(rec);
        if (meta) {
          const raw = await AsyncStorage.getItem(STORAGE_KEY);
          const list: RecordingMetadata[] = raw ? JSON.parse(raw) : [];
          await saveList([meta, ...list]);
        }
      } else {
        try { await rec.stopAndUnloadAsync(); } catch { }
      }
    }

    setRecorderState('idle');
    resetMeter();
  }, [clearAll, finalizeRecording, saveList, resetMeter]);

  const stopMonitoringRef = useRef(stopMonitoring);
  useEffect(() => { stopMonitoringRef.current = stopMonitoring; }, [stopMonitoring]);

  const startManualRecording = useCallback(async () => {
    const ok = hasPermission || (await requestPermissions());
    if (!ok) return;

    try {
      await beginRecording();
      setRecorderState('manual-recording');
      setManualDuration(0);

      pollRef.current = setInterval(poll, POLL_MS);
      durationRef.current = setInterval(() => {
        setManualDuration((d) => d + 100);
      }, 100);

      const secs = timerSecondsRef.current;
      if (secs) {
        autoStopRef.current = setTimeout(async () => {
          await stopManualRef.current();
        }, secs * 1000);
      }
    } catch (e) {
      console.warn('startManual error', e);
    }
  }, [hasPermission, requestPermissions, beginRecording, poll]);

  const stopManualRecording = useCallback(async () => {
    clearAll();
    const rec = recordingRef.current;
    recordingRef.current = null;

    if (rec) {
      const meta = await finalizeRecording(rec);
      if (meta) {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const list: RecordingMetadata[] = raw ? JSON.parse(raw) : [];
        await saveList([meta, ...list]);
      }
    }

    setRecorderState('idle');
    setManualDuration(0);
    resetMeter();
  }, [clearAll, finalizeRecording, saveList, resetMeter]);

  const stopManualRef = useRef(stopManualRecording);
  useEffect(() => { stopManualRef.current = stopManualRecording; }, [stopManualRecording]);

  const deleteRecording = useCallback(async (id: string) => {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const list: RecordingMetadata[] = raw ? JSON.parse(raw) : [];
    const item = list.find((r) => r.id === id);
    if (item && Platform.OS !== 'web') {
      try { await FileSystem.deleteAsync(item.uri, { idempotent: true }); } catch { }
    }
    await saveList(list.filter((r) => r.id !== id));
  }, [saveList]);

  const renameRecording = useCallback(async (id: string, name: string) => {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const list: RecordingMetadata[] = raw ? JSON.parse(raw) : [];
    await saveList(list.map((r) => (r.id === id ? { ...r, name } : r)));
  }, [saveList]);

  useEffect(() => {
    return () => {
      clearAll();
      recordingRef.current?.stopAndUnloadAsync().catch(() => { });
    };
  }, [clearAll]);

  return (
    <Ctx.Provider
      value={{
        recorderState,
        hasPermission,
        isVoiceActivated,
        sensitivity,
        meteringHistory,
        currentLevel,
        timerSeconds,
        recordings,
        manualDuration,
        requestPermissions,
        startMonitoring,
        stopMonitoring,
        startManualRecording,
        stopManualRecording,
        setIsVoiceActivated,
        setSensitivity,
        setTimerSeconds,
        deleteRecording,
        renameRecording,
        refreshRecordings,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useRecording() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useRecording must be used within RecordingProvider');
  return ctx;
}
