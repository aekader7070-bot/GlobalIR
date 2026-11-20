import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import React, { useCallback, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth, isValidServerUrl } from "../auth";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { useNav } from "../nav/navigation";

export function SettingsScreen() {
  const { t, isRtl, locale, setLocale } = useLocale();
  const { serverUrl, changeServerUrl, logout, profile } = useAuth();
  const { canBack, back } = useNav();
  const [url, setUrl] = useState(serverUrl);
  const [saving, setSaving] = useState(false);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      await changeServerUrl(url.trim());
    } catch (e) {
      Alert.alert(t("error"), e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [url, changeServerUrl, t]);

  const onSave = useCallback(() => {
    if (/^http:/i.test(url.trim())) {
      Alert.alert(t("insecureServerTitle"), t("insecureServerBody"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("save"), onPress: () => void save() },
      ]);
      return;
    }
    void save();
  }, [save, t, url]);

  const onLogout = useCallback(async () => {
    Alert.alert(t("logout"), t("deleteBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("logout"),
        style: "destructive",
        onPress: () => {
          void logout().catch(() => undefined);
        },
      },
    ]);
  }, [logout, t]);

  const setLanguage = useCallback(
    (next: "ar" | "fr" | "en") => {
      void setLocale(next);
    },
    [setLocale],
  );

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader title={t("serverSettings")} onBack={canBack ? back : undefined} />
      <KeyboardAvoidingView behavior="padding" style={styles.content}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.card}>
            <Text style={styles.label}>{t("serverUrl")}</Text>
            <TextInput
              value={url}
              onChangeText={setUrl}
              placeholder="http://192.168.1.20:8787"
              autoCapitalize="none"
              spellCheck={false}
              style={styles.input}
            />
            <Text style={styles.hint}>{t("serverHint")}</Text>
            <Button variant="primary" title={t("save")} disabled={saving || !isValidServerUrl(url)} onPress={onSave} />
          </View>

          <View style={[styles.card, styles.cardTop]}>
            <Text style={styles.label}>{t("language")}</Text>
            <View style={styles.row}>
              <Button variant="outline" title="العربية" onPress={() => setLanguage("ar")} />
              <Button variant="outline" title="Français" onPress={() => setLanguage("fr")} />
              <Button variant="outline" title="English" onPress={() => setLanguage("en")} />
            </View>
            <Text style={styles.hint}>{t("rtlRestart")}</Text>
          </View>

          {profile && (
            <View style={[styles.card, styles.cardTop]}>
              <Text style={styles.label}>{t("accountTitle")}</Text>
              <Text style={styles.value}>{profile.email}</Text>
              <Text style={styles.value}>{profile.plan === "pro" ? t("planPro") : t("planFree")}</Text>
              <Button variant="danger" title={t("logout")} onPress={onLogout} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  content: { flex: 1 },
  scroll: { padding: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTop: { marginTop: spacing.lg },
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
  },
  hint: { fontSize: 12, color: colors.faint, marginTop: spacing.xs },
  row: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  value: { fontSize: 15, color: colors.ink, marginBottom: spacing.xs },
});
