import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Speech from "expo-speech";
import { useAuth } from "../auth";
import {
  api,
  errorMessage,
  type Chapter,
  type DocumentDetail,
  type Lang,
  type Summary,
} from "../api";
import { cacheDocument, loadCachedDocument } from "../lib/storage";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { useNav } from "../nav/navigation";

const LANGS: Lang[] = ["ar", "fr", "en"];
const SPEECH_LANG: Record<Lang, string> = { ar: "ar", fr: "fr-FR", en: "en-US" };
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function DocumentScreen() {
  const { t, isRtl } = useLocale();
  const { route, navigate, canBack, back } = useNav();
  const { refreshProfile, consentActive } = useAuth();
  const documentId = route.params.documentId ?? "";

  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyChapterId, setBusyChapterId] = useState<string | null>(null);
  const [expandedChapterId, setExpandedChapterId] = useState<string | null>(null);
  const speechActive = useRef(false);

  const load = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);
      try {
        const data = await api.getDocument(documentId);
        setDocument(data);
        if (data.progress.chapterId) setExpandedChapterId(data.progress.chapterId);
        await cacheDocument(data);
      } catch {
        const cached = await loadCachedDocument(documentId);
        setDocument(cached);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [documentId],
  );

  const loadSummary = useCallback(async () => {
    try {
      const data = await api.listSummaries(documentId);
      setSummary(data.summaries[0] ?? null);
    } catch {
      setSummary(null);
    }
  }, [documentId]);

  useEffect(() => {
    void Promise.all([load(), loadSummary()]).catch(() => undefined);
    return () => {
      if (speechActive.current) void Speech.stop();
    };
  }, [load, loadSummary]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load(false);
    void loadSummary();
  }, [load, loadSummary]);

  const openPlayer = useCallback(
    (assetId: string, chapter: Chapter) => {
      navigate("player", {
        assetId,
        documentId,
        chapterId: chapter.id,
        sentenceId:
          document?.progress.chapterId === chapter.id ? (document.progress.sentenceId ?? undefined) : undefined,
        title: document?.title,
        chapterTitle: chapter.title,
      });
      void api.updateProgress(documentId, { chapterId: chapter.id }).catch(() => undefined);
    },
    [navigate, documentId, document?.title, document?.progress.chapterId, document?.progress.sentenceId],
  );

  const onDeviceRead = useCallback(
    (chapter: Chapter) => {
      if (speechActive.current) {
        void Speech.stop();
        speechActive.current = false;
        return;
      }
      const text = chapter.sentences.map((sentence) => sentence.text).join(" ") || chapter.text;
      if (!text.trim()) return;
      const lang = chapter.sentences.find((sentence) => sentence.lang)?.lang ?? document?.language ?? "en";
      speechActive.current = true;
      Alert.alert(t("onDevice"), t("onDeviceHint"), [
        {
          text: t("cancel"),
          style: "cancel",
          onPress: () => {
            speechActive.current = false;
            void Speech.stop();
          },
        },
        {
          text: t("play"),
          onPress: () => {
            Speech.speak(text, {
              language: SPEECH_LANG[lang],
              rate: 1,
              onDone: () => {
                speechActive.current = false;
              },
              onError: () => {
                speechActive.current = false;
              },
            });
          },
        },
      ]);
    },
    [document?.language, t],
  );

  const generateAudio = useCallback(
    async (chapter: Chapter, existingAssetId?: string) => {
      if (existingAssetId) {
        openPlayer(existingAssetId, chapter);
        return;
      }
      if (!consentActive) {
        Alert.alert(t("error"), t("consentRequiredError"));
        return;
      }
      setBusyChapterId(chapter.id);
      try {
        const estimate = await api.estimate(documentId, chapter.id);
        const body = [
          t("estimateBody", { minutes: estimate.estimate.minutes.toFixed(1) }),
          t("estimateRemaining", { remaining: estimate.quota.remainingMinutes.toFixed(1) }),
          t("speedNote"),
        ].join("\n");
        const confirmed = await new Promise<boolean>((resolve) => {
          Alert.alert(t("estimateTitle"), body, [
            { text: t("cancel"), style: "cancel", onPress: () => resolve(false) },
            { text: t("confirmGenerate"), onPress: () => resolve(true) },
          ]);
        });
        if (!confirmed) return;
        if (!estimate.allowed) {
          Alert.alert(t("error"), t("estimateNotEnough"));
          return;
        }

        const started = await api.createJob(documentId, chapter.id);
        if ("reused" in started) {
          await load(false);
          openPlayer(started.assetId, chapter);
          return;
        }
        const jobId = started.job.id;

        let assetId: string | null = null;
        for (let attempt = 0; attempt < 60; attempt += 1) {
          await wait(1200);
          const status = await api.getJob(jobId);
          if (status.job.status === "done" && status.asset) {
            assetId = status.asset.assetId;
            break;
          }
          if (status.job.status === "failed") {
            throw new Error(status.job.errorMessage ?? t("generationFailed"));
          }
        }
        await refreshProfile().catch(() => undefined);
        await load(false);
        if (assetId) {
          openPlayer(assetId, chapter);
        } else {
          Alert.alert(t("generationQueued"));
        }
      } catch (e) {
        // Any provider/job failure can fall back to platform speech.
        Alert.alert(t("configRequired"), `${errorMessage(e)}\n${t("onDeviceHint")}`, [
          { text: t("cancel"), style: "cancel" },
          { text: t("onDevice"), onPress: () => onDeviceRead(chapter) },
        ]);
      } finally {
        setBusyChapterId(null);
      }
    },
    [consentActive, documentId, load, refreshProfile, openPlayer, onDeviceRead, t],
  );

  const onSummarize = useCallback(async () => {
    if (!consentActive) {
      Alert.alert(t("error"), t("consentRequiredError"));
      return;
    }
    setBusyChapterId("summary");
    try {
      const data = await api.createSummary(documentId);
      setSummary(data);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "CONFIG_REQUIRED" || code === "NETWORK") Alert.alert(t("configRequired"));
      else Alert.alert(t("error"), errorMessage(e));
    } finally {
      setBusyChapterId(null);
    }
  }, [consentActive, documentId, t]);

  const onOverrideLanguage = useCallback(
    async (sentenceId: string, current: Lang) => {
      const next = LANGS[(LANGS.indexOf(current) + 1) % LANGS.length] ?? "en";
      try {
        await api.updateSentenceLanguage(sentenceId, next);
        await load(false);
      } catch (e) {
        Alert.alert(t("error"), errorMessage(e));
      }
    },
    [load, t],
  );

  const renderChapter = useCallback(
    ({ item }: { item: Chapter }) => {
      const asset = document?.audio.find((entry) => entry.chapterId === item.id);
      const expanded = expandedChapterId === item.id;
      const busy = busyChapterId === item.id;
      return (
        <View style={styles.chapterCard}>
          <TouchableOpacity
            style={styles.chapterHeader}
            accessibilityRole="button"
            onPress={() => setExpandedChapterId(expanded ? null : item.id)}
          >
            <View style={styles.chapterBody}>
              <Text style={styles.chapterTitle}>{item.title}</Text>
              <Text style={styles.chapterMeta}>
                {item.sentences.length} {t("sentences")} &middot; {item.wordCount} {t("words")}
              </Text>
            </View>
            <Text style={styles.chevron}>{expanded ? "▴" : "▾"}</Text>
          </TouchableOpacity>

          <View style={styles.chapterActions}>
            <Button
              variant="primary"
              title={busy ? t("generating") : asset ? t("listen") : t("generateAudio")}
              disabled={busy}
              onPress={() => void generateAudio(item, asset?.assetId)}
            />
            <Button variant="ghost" title={t("onDevice")} onPress={() => onDeviceRead(item)} />
          </View>

          {expanded && (
            <View style={styles.sentences}>
              {item.sentences.slice(0, 80).map((sentence) => (
                <View key={sentence.id} style={styles.sentenceRow}>
                  <Text style={styles.sentenceText}>{sentence.text}</Text>
                  <TouchableOpacity
                    style={styles.langBadge}
                    accessibilityRole="button"
                    accessibilityLabel={t("overrideLanguage")}
                    onPress={() => void onOverrideLanguage(sentence.id, sentence.lang)}
                  >
                    <Text style={styles.langBadgeText}>{sentence.lang.toUpperCase()}</Text>
                  </TouchableOpacity>
                </View>
              ))}
              {item.sentences.length > 80 && <Text style={styles.hint}>…</Text>}
            </View>
          )}
        </View>
      );
    },
    [document?.audio, expandedChapterId, busyChapterId, generateAudio, onDeviceRead, onOverrideLanguage, t],
  );

  const renderSummary = () => {
    if (!summary) return null;
    const passageText = (id: string) => summary.passages.find((passage) => passage.id === id)?.text ?? id;
    return (
      <View style={styles.summaryCard}>
        <Text style={styles.sectionTitle}>{t("summary")}</Text>
        <Text style={styles.summaryText}>{summary.overview}</Text>
        {summary.coverage.truncated && <Text style={styles.hint}>{t("summaryTruncated")}</Text>}
        <Text style={styles.hint}>
          {t("summaryCoverage", {
            included: summary.coverage.passagesIncluded,
            total: summary.coverage.passagesTotal,
          })}
        </Text>
        {summary.claims.map((claim, index) => (
          <View key={`${claim.text}-${index}`} style={styles.claim}>
            <Text style={claim.kind === "fact" ? styles.factLabel : styles.interpretationLabel}>
              {claim.kind === "fact" ? t("fact") : t("interpretation")}
            </Text>
            <Text style={styles.claimText}>{claim.text}</Text>
            {claim.citationIds.length > 0 && (
              <Text style={styles.citation}>
                {t("citations")}: {claim.citationIds.map(passageText).join(" / ")}
              </Text>
            )}
          </View>
        ))}
      </View>
    );
  };

  const resumeChapter = document?.chapters.find((chapter) => chapter.id === document.progress.chapterId);
  const resumeAsset = resumeChapter
    ? document?.audio.find((asset) => asset.chapterId === resumeChapter.id)
    : undefined;

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader
        title={document?.title || route.params.title || t("document")}
        subTitle={document ? `${document.chapters.length} ${t("chapters")}` : undefined}
        onBack={canBack ? back : undefined}
      />
      {loading ? (
        <View style={styles.loadingContainer}>
          <View style={[styles.summaryCardSkeleton, styles.summaryActions]}>
            <View style={[styles.sectionTitleSkeleton, styles.summaryActions]} />
            <View style={styles.summaryTextSkeleton} />
            <View style={[styles.claimSkeleton, styles.summaryActions]} />
            <View style={[styles.claimTextSkeleton, styles.summaryActions]} />
          </View>
          <View style={styles.summaryCardSkeleton}>
            <Text style={styles.hint}>{t("loadingDocument")}</Text>
          </View>
          <View style={styles.summaryCardSkeleton}>
            <Text style={styles.loadingHint}>{t("loadingChapters")}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.content}>
          <View style={styles.summaryActions}>
            <Button
              variant="outline"
              title={busyChapterId === "summary" ? t("summarizing") : t("summarize")}
              disabled={busyChapterId === "summary"}
              onPress={() => void onSummarize()}
            />
            {resumeChapter && resumeAsset ? (
              <Button
                variant="primary"
                title={`${t("listenFrom")}: ${resumeChapter.title}`}
                onPress={() => openPlayer(resumeAsset.assetId, resumeChapter)}
              />
            ) : null}
          </View>
          <ScrollView style={styles.summaryScroll} showsVerticalScrollIndicator={false}>
            {renderSummary()}
            {!summary && <Text style={styles.hint}>{t("noSummary")}</Text>}
          </ScrollView>
          <FlatList
            data={document?.chapters ?? []}
            renderItem={renderChapter}
            keyExtractor={(item) => item.id}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            ListEmptyComponent={<Text style={styles.empty}>{t("noSummary")}</Text>}
            contentContainerStyle={styles.listContent}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  content: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  skeleton: {
    width: "100%",
    height: 16,
    borderRadius: 6,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  skeletonRowText: {
    width: "70%",
    height: 14,
    borderRadius: 4,
    backgroundColor: colors.border,
    marginRight: spacing.sm,
  },
  summaryCardSkeleton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  summaryTextSkeleton: {
    width: "100%",
    height: 20,
    borderRadius: 6,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  claimSkeleton: {
    width: "100%",
    height: 28,
    borderRadius: 6,
    backgroundColor: colors.border,
    marginBottom: spacing.xs,
  },
  sectionTitleSkeleton: {
    width: "40%",
    height: 16,
    borderRadius: 6,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  claimTextSkeleton: {
    width: "80%",
    height: 20,
    borderRadius: 6,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  loadingHint: {
    marginTop: spacing.lg,
    fontSize: 13,
    color: colors.muted,
    alignItems: "center",
  },
  summaryActions: { marginVertical: spacing.sm },
  summaryScroll: { maxHeight: 220, paddingHorizontal: spacing.lg },
  summaryCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: colors.ink, marginBottom: spacing.xs },
  summaryText: { fontSize: 14, color: colors.ink, lineHeight: 21, marginBottom: spacing.sm },
  claim: { marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  factLabel: { fontSize: 11, color: colors.accentDark, fontWeight: "700" },
  interpretationLabel: { fontSize: 11, color: colors.danger, fontWeight: "700" },
  claimText: { fontSize: 14, color: colors.ink, marginTop: 2 },
  citation: { fontSize: 11, color: colors.faint, marginTop: 4 },
  hint: { fontSize: 12, color: colors.faint, marginTop: spacing.xs },
  listContent: { padding: spacing.lg, paddingBottom: 120 },
  chapterCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    marginBottom: spacing.sm,
    overflow: "hidden",
  },
  chapterHeader: { flexDirection: "row", alignItems: "center", padding: spacing.md },
  chapterBody: { flex: 1 },
  chapterTitle: { fontSize: 16, fontWeight: "600", color: colors.ink },
  chapterMeta: { fontSize: 12, color: colors.muted, marginTop: spacing.xs },
  chevron: { fontSize: 18, color: colors.muted },
  chapterActions: { flexDirection: "row", marginBottom: spacing.sm },
  sentences: { borderTopWidth: 1, borderTopColor: colors.border, padding: spacing.sm },
  sentenceRow: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 4 },
  sentenceText: { flex: 1, fontSize: 13, color: colors.ink, lineHeight: 19 },
  langBadge: { backgroundColor: colors.accentSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginLeft: 6 },
  langBadgeText: { fontSize: 10, color: colors.accentDark, fontWeight: "700" },
  empty: { textAlign: "center", color: colors.muted, paddingVertical: spacing.xxl },
});
