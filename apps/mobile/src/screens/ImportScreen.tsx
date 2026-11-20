import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import React, { useCallback, useState } from "react";
import * as DocumentPicker from "expo-document-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errorMessage } from "../api";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { useNav } from "../nav/navigation";

type ImportTab = "file" | "text" | "url";
const TABS: ImportTab[] = ["file", "text", "url"];

function mimeTypeFor(name: string, declared: string | null | undefined): string {
  if (declared && declared.length > 0) return declared;
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".epub")) return "application/epub+zip";
  return "text/plain";
}

export function ImportScreen() {
  const { t, isRtl } = useLocale();
  const { replace, canBack, back } = useNav();
  const [tab, setTab] = useState<ImportTab>("file");
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const finish = useCallback(() => {
    Alert.alert(t("importSuccess"), undefined, [
      {
        text: t("done"),
        onPress: () => replace("library"),
      },
    ]);
  }, [replace, t]);

  const pickFile = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "application/epub+zip", "text/plain"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setBusy(true);
      try {
        await api.importFile({
          uri: asset.uri,
          name: asset.name,
          mimeType: mimeTypeFor(asset.name, asset.mimeType),
        });
        finish();
      } finally {
        setBusy(false);
      }
    } catch (e) {
      Alert.alert(t("error"), errorMessage(e));
    }
  }, [finish, t]);

  const importText = useCallback(async () => {
    if (text.trim().length < 20) {
      Alert.alert(t("error"), "Text too short.");
      return;
    }
    setBusy(true);
    try {
      await api.importText(text, title.trim() || undefined);
      setText("");
      setTitle("");
      finish();
    } catch (e) {
      Alert.alert(t("error"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [finish, text, title, t]);

  const importUrl = useCallback(async () => {
    if (!url.trim()) return;
    setBusy(true);
    try {
      await api.importUrl(url.trim());
      setUrl("");
      finish();
    } catch (e) {
      Alert.alert(t("error"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [finish, url, t]);

  const tabLabel = (key: ImportTab) =>
    key === "file" ? t("importFile") : key === "text" ? t("importText") : t("importUrl");

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader title={t("import")} onBack={canBack ? back : undefined} />
      <KeyboardAvoidingView behavior="padding" style={styles.content}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.tabs}>
            {TABS.map((key) => (
              <TouchableOpacity
                key={key}
                style={[styles.tab, tab === key && styles.tabActive]}
                onPress={() => setTab(key)}
                accessibilityRole="button"
                accessibilityLabel={tabLabel(key)}
              >
                <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{tabLabel(key)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {tab === "file" && (
            <View style={styles.card}>
              <Text style={styles.label}>{t("chooseFile")}</Text>
              <Text style={styles.hint}>{t("fileTypes")}</Text>
              <Button variant="primary" title={t("importFile")} disabled={busy} onPress={() => void pickFile()} />
            </View>
          )}

          {tab === "text" && (
            <View style={styles.card}>
              <Text style={styles.label}>{t("pasteText")}</Text>
              <TextInput
                value={text}
                onChangeText={setText}
                multiline
                numberOfLines={6}
                placeholder={t("pasteText")}
                style={styles.textarea}
              />
              <Text style={styles.label}>{t("textTitle")}</Text>
              <TextInput value={title} onChangeText={setTitle} placeholder={t("textTitle")} style={styles.input} />
              <Text style={styles.hint}>{t("importHint")}</Text>
              <Button
                variant="primary"
                title={t("importAction")}
                disabled={busy || text.trim().length < 20}
                onPress={() => void importText()}
              />
            </View>
          )}

          {tab === "url" && (
            <View style={styles.card}>
              <Text style={styles.label}>{t("articleUrl")}</Text>
              <TextInput value={url} onChangeText={setUrl} placeholder="https://example.com/article" style={styles.input} />
              <Text style={styles.hint}>{t("importHint")}</Text>
              <Button
                variant="primary"
                title={t("importAction")}
                disabled={busy || !url.trim()}
                onPress={() => void importUrl()}
              />
            </View>
          )}

          {busy && <ActivityIndicator style={styles.loading} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  content: { flex: 1 },
  scroll: { padding: spacing.lg },
  tabs: { flexDirection: "row", marginBottom: spacing.lg, gap: 4 },
  tab: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  tabActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  tabText: { fontSize: 13, color: colors.muted },
  tabTextActive: { color: colors.accent, fontWeight: "600" },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  label: { fontSize: 13, color: colors.muted, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: spacing.md,
    fontSize: 15,
    color: colors.ink,
    minHeight: 48,
    textAlignVertical: "center",
    marginBottom: spacing.lg,
  },
  textarea: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: spacing.md,
    fontSize: 15,
    color: colors.ink,
    minHeight: 120,
    textAlignVertical: "top",
    marginBottom: spacing.lg,
  },
  hint: { fontSize: 12, color: colors.faint, marginBottom: spacing.md },
  loading: { marginTop: spacing.md },
});
