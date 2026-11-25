import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { Platform } from "react-native";
import {
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { useAuth } from "../auth";
import { api, errorMessage, type Alignment } from "../api";
import { downloadChapterAudio, isAudioDownloaded, localAudioUri } from "../lib/storage";
import { createWebAudioPlayer } from "../lib/webAudio";
import { activeSentenceId, activeWord as findActiveWord, formatTime, nearestSentenceAtTime, sentenceStart } from "../lib/reader";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { useNav } from "../nav/navigation";

export function PlayerScreen() {
  const { t, isRtl } = useLocale();
  const { route, canBack, back } = useNav();
  const { refreshProfile } = useAuth();
  const assetId = route.params.assetId ?? "";
  const documentId = route.params.documentId;
  const chapterId = route.params.chapterId;
  const title = route.params.chapterTitle || route.params.title || t("document");

  const [downloaded, setDownloaded] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [alignment, setAlignment] = useState<Alignment | null>(null);
  const [barWidth, setBarWidth] = useState(1);
  const [speed, setSpeed] = useState(1);

  const isWeb = Platform.OS === "web";
  const source = useMemo(() => {
    if (!assetId) return null;
    if (downloaded) return localAudioUri(assetId);
    return { uri: api.audioUrl(assetId), headers: api.audioHeaders() };
  }, [assetId, downloaded]);

  const webPlayerRef = useRef<ReturnType<typeof createWebAudioPlayer> | null>(null);
  const [webStatus, setWebStatus] = useState<{
    currentTime: number;
    duration: number;
    playing: boolean;
    isLoaded: boolean;
    error: string | null;
  }>({ currentTime: 0, duration: 0, playing: false, isLoaded: false, error: null });

  const nativePlayer = useAudioPlayer(source, { updateInterval: 500, downloadFirst: false });
  const nativeStatus = useAudioPlayerStatus(nativePlayer);

  const currentTime = isWeb ? webStatus.currentTime : nativeStatus?.currentTime ?? 0;
  const duration = isWeb ? webStatus.duration : nativeStatus?.duration ?? 0;
  const playing = isWeb ? webStatus.playing : nativeStatus?.playing ?? false;
  const isLoaded = isWeb ? webStatus.isLoaded : nativeStatus?.isLoaded ?? false;

  const activeSentence = activeSentenceId(alignment, currentTime) ?? nearestSentenceAtTime(alignment, currentTime);
  const activeWord = findActiveWord(alignment, currentTime)?.split("|")[1] ?? null;

  // Web audio setup - initialize HTML5 Audio element for web
  useEffect(() => {
    if (!isWeb || !assetId) return;
    const uri = downloaded ? localAudioUri(assetId) : api.audioUrl(assetId);
    const player = createWebAudioPlayer(uri);
    webPlayerRef.current = player;

    let raf = 0;
    const poll = () => {
      const s = webPlayerRef.current;
      if (!s) return;
      setWebStatus({
        currentTime: s.currentTime,
        duration: s.duration,
        playing: s.playing,
        isLoaded: s.isLoaded,
        error: s.error,
      });
      raf = requestAnimationFrame(poll);
    };
    poll();

    return () => {
      cancelAnimationFrame(raf);
      player.remove();
      webPlayerRef.current = null;
    };
  }, [isWeb, assetId, downloaded]);

  // Native audio mode (iOS/Android only)
  useEffect(() => {
    if (isWeb) return;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMixPersistent",
      allowsRecording: false,
    }).catch(() => undefined);
    void requestNotificationPermissionsAsync().catch(() => undefined);
  }, [isWeb]);

  useEffect(() => {
    if (!assetId) return;
    void isAudioDownloaded(assetId).then(setDownloaded);
    void api
      .alignment(assetId)
      .then((data) => setAlignment(data))
      .catch(() => setAlignment(null));
  }, [assetId]);

  // Lock screen (native only)
  useEffect(() => {
    if (!source || isWeb) return;
    const p = nativePlayer;
    if (!p) return;
    p.setActiveForLockScreen(true, { title, artist: "GIR" }, {
      showSeekForward: true,
      showSeekBackward: true,
      seekForwardIntervalSeconds: 10,
      seekBackwardIntervalSeconds: 10,
    });
    return () => {
      try {
        p.setActiveForLockScreen(false);
      } catch {
        // Player may already be released.
      }
    };
  }, [nativePlayer, title, source, isWeb]);

  const resumeSeekDone = useRef(false);
  useEffect(() => {
    if (!alignment || !isLoaded || !route.params.sentenceId || resumeSeekDone.current) return;
    const start = sentenceStart(alignment, route.params.sentenceId);
    resumeSeekDone.current = true;
    if (start > 0) {
      if (isWeb) {
        webPlayerRef.current?.seekTo(start);
      } else {
        nativePlayer?.seekTo(start);
      }
    }
  }, [alignment, isLoaded, route.params.sentenceId, isWeb, nativePlayer]);

  const lastSync = useRef(0);
  useEffect(() => {
    if (!documentId || !chapterId || currentTime < 1) return;
    const bucket = Math.floor(currentTime / 10);
    if (bucket === lastSync.current) return;
    lastSync.current = bucket;
    void api
      .updateProgress(documentId, {
        chapterId,
        sentenceId: activeSentence ?? undefined,
        charOffset: Math.floor(currentTime),
      })
      .catch(() => undefined);
  }, [currentTime, documentId, chapterId, activeSentence]);

  const onDownload = useCallback(async () => {
    if (!assetId) return;
    try {
      await downloadChapterAudio(
        assetId,
        api.audioUrl(assetId),
        api.audioHeaders(),
        (fraction) => setDownloadProgress(fraction),
      );
      setDownloaded(true);
      setDownloadProgress(0);
      Alert.alert(t("downloaded"));
    } catch (e) {
      Alert.alert(t("error"), errorMessage(e));
    }
  }, [assetId, t]);

  const onPlayPause = useCallback(() => {
    if (isWeb) {
      const p = webPlayerRef.current;
      if (!p) return;
      if (playing) p.pause();
      else p.play();
    } else {
      const p = nativePlayer;
      if (!p) return;
      if (playing) p.pause();
      else p.play();
    }
  }, [isWeb, playing, nativePlayer]);

  const onSeek = useCallback(
    (seconds: number) => {
      const s = Math.max(0, Math.min(duration || 0, seconds));
      if (isWeb) {
        webPlayerRef.current?.seekTo(s);
      } else {
        void nativePlayer?.seekTo(s);
      }
    },
    [isWeb, duration, nativePlayer],
  );

  const onSkip = useCallback(
    (seconds: number) => onSeek(currentTime + seconds),
    [currentTime, onSeek],
  );

  const onSpeed = useCallback(
    (value: number) => {
      if (isWeb) {
        webPlayerRef.current?.setPlaybackRate(value);
      } else {
        nativePlayer?.setPlaybackRate(value);
      }
      setSpeed(value);
      void refreshProfile().catch(() => undefined);
    },
    [isWeb, nativePlayer, refreshProfile],
  );

  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sleepSeconds, setSleepSeconds] = useState(0);
  const onSleepToggle = useCallback(() => {
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
      setSleepSeconds(0);
      return;
    }
    const ms = Math.max(60, (duration || 60) * 1000);
    sleepTimerRef.current = setTimeout(() => {
      if (isWeb) {
        webPlayerRef.current?.pause();
      } else {
        nativePlayer?.pause();
      }
      setSleepSeconds(0);
      sleepTimerRef.current = null;
    }, ms);
    setSleepSeconds(Math.round(ms / 1000));
  }, [duration, isWeb, nativePlayer]);

  useEffect(() => () => {
    if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
  }, []);

  const progressFraction = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader title={title} subTitle={t("nowReading")} onBack={canBack ? back : undefined} />
      <View style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.nowPlaying}>{t("nowReading")}</Text>
          <Text style={styles.titleText} numberOfLines={2}>{title}</Text>
          {activeWord ? <Text style={styles.wordHighlight}>{activeWord}</Text> : null}
          {webStatus.error ? <Text style={styles.error}>{webStatus.error}</Text> : null}
          {!assetId ? <ActivityIndicator style={styles.loading} /> : null}
        </View>

        <View style={styles.controls}>
          <View style={styles.timeRow}>
            <Text style={styles.time}>{formatTime(currentTime)}</Text>
            <Text style={styles.time}>{formatTime(duration)}</Text>
          </View>
          <View
            style={styles.seekBar}
            onLayout={(event) => setBarWidth(Math.max(1, event.nativeEvent.layout.width))}
          >
            <TouchableOpacity
              style={styles.seekHit}
              accessibilityRole="adjustable"
              accessibilityLabel={t("progress")}
              onPress={(event) => {
                const fraction = Math.max(0, Math.min(1, event.nativeEvent.locationX / barWidth));
                onSeek(fraction * duration);
              }}
            >
              <View style={styles.seekTrack} />
              <View style={[styles.seekFill, { width: `${progressFraction * 100}%` }]} />
              <View style={[styles.seekThumb, { left: `${progressFraction * 100}%` }]} />
            </TouchableOpacity>
          </View>

          <View style={styles.buttonRow}>
            <Button variant="ghost" title="-10s" onPress={() => onSkip(-10)} />
            <Button
              variant="primary"
              title={playing ? t("pause") : t("play")}
              onPress={onPlayPause}
              disabled={!isLoaded}
            />
            <Button variant="ghost" title="+10s" onPress={() => onSkip(10)} />
          </View>
          <View style={styles.buttonRow}>
            {[1, 1.25, 1.5, 2].map((value) => (
              <Button
                key={value}
                variant={speed === value ? "outline" : "ghost"}
                title={`${value}x`}
                onPress={() => onSpeed(value)}
              />
            ))}
          </View>
          <Text style={styles.hint}>{t("speedNote")}</Text>
          <View style={styles.buttonRow}>
            <Button
              variant="outline"
              title={sleepSeconds > 0 ? `${t("sleepTimer")} ${formatTime(sleepSeconds)}` : t("sleepEndChapter")}
              onPress={onSleepToggle}
            />
          </View>
          <View style={styles.buttonRow}>
            {downloaded ? (
              <Button variant="ghost" title={t("downloaded")} disabled />
            ) : (
              <Button
                variant="outline"
                title={downloadProgress > 0 ? t("downloading") : t("download")}
                disabled={downloadProgress > 0}
                onPress={() => void onDownload()}
              />
            )}
          </View>
          {downloadProgress > 0 && downloadProgress < 1 && (
            <Text style={styles.hint}>{Math.round(downloadProgress * 100)}%</Text>
          )}
          {alignment?.mode === "sentence" && activeSentence ? (
            <Text style={styles.hint}>{activeSentence}</Text>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  content: { flex: 1 },
  loading: { marginTop: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  nowPlaying: { fontSize: 13, color: colors.muted },
  titleText: { fontSize: 18, fontWeight: "700", color: colors.ink, marginTop: spacing.xs },
  wordHighlight: { fontSize: 16, fontWeight: "700", color: colors.accentDark, marginTop: spacing.xs },
  error: { fontSize: 12, color: colors.danger, marginTop: spacing.xs },
  controls: { padding: spacing.lg },
  timeRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: spacing.sm },
  time: { fontSize: 13, color: colors.muted },
  seekBar: { height: 28, justifyContent: "center" },
  seekHit: { height: 28, justifyContent: "center" },
  seekTrack: { height: 4, borderRadius: 2, backgroundColor: colors.border },
  seekFill: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: colors.accent },
  seekThumb: { position: "absolute", width: 14, height: 14, borderRadius: 7, backgroundColor: colors.accentDark, marginLeft: -7 },
  buttonRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginVertical: spacing.sm },
  hint: { fontSize: 12, color: colors.faint, textAlign: "center", marginTop: spacing.xs },
});
