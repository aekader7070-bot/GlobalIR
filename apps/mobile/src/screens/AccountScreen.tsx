import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import { useAuth } from "../auth";
import { api, errorMessage } from "../api";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { clearExportFiles, writeExportFile } from "../lib/storage";
import { useNav } from "../nav/navigation";

export function AccountScreen() {
  const { t, isRtl } = useLocale();
  const { profile, quota, consentActive, sharingWarning, revokeConsent, deleteAccount } = useAuth();
  const { canBack, back, navigate } = useNav();

  const onExport = async () => {
    let wroteFile = false;
    try {
      const json = await api.exportAccount();
      const path = await writeExportFile(json);
      wroteFile = true;
      await Sharing.shareAsync(path, { mimeType: "application/json" });
      Alert.alert(t("exportReady"));
    } catch (e) {
      Alert.alert(t("error"), errorMessage(e));
    } finally {
      if (wroteFile) await clearExportFiles();
    }
  };

  const onDelete = () => {
    Alert.alert(t("deleteTitle"), t("deleteBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("deleteConfirm"),
        style: "destructive",
        onPress: () => {
          void deleteAccount().catch((e) => Alert.alert(t("error"), errorMessage(e)));
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader title={t("accountTitle")} onBack={canBack ? back : undefined} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.label}>{t("version")}</Text>
          <Text style={styles.value}>0.1.0 (RC)</Text>
          {profile ? <Text style={styles.value}>{profile.email}</Text> : null}
          <Text style={styles.label}>{consentActive ? t("consentActive") : t("consentInactive")}</Text>
          <Button
            variant="outline"
            title={t("revokeConsent")}
            disabled={!consentActive}
            onPress={() => void revokeConsent()}
          />
        </View>

        {sharingWarning && (
          <View style={[styles.card, styles.cardTop, styles.warningCard]}>
            <Text style={styles.warningTitle}>{t("sharingWarningTitle")}</Text>
            <Text style={styles.warningBody}>{t("sharingWarningBody")}</Text>
          </View>
        )}

        {quota && (
          <View style={[styles.card, styles.cardTop]}>
            <Text style={styles.label}>{t("quota")}</Text>
            <Text style={styles.value}>
              {quota.usedMinutes} / {quota.monthlyQuotaMinutes} {t("minutes")}
            </Text>
            <Text style={styles.value}>
              {t("remaining")}: {quota.remainingMinutes}
            </Text>
            <Text style={styles.hint}>{t("quotaNote")}</Text>
          </View>
        )}

        <View style={[styles.card, styles.cardTop]}>
          <Text style={styles.label}>{t("exportData")}</Text>
          <Text style={styles.hint}>{t("exportHint")}</Text>
          <Text style={styles.hint}>{t("exportWarning")}</Text>
          <Button variant="outline" title={t("exportData")} onPress={() => void onExport()} />
        </View>

        <View style={[styles.card, styles.cardTop]}>
          <Text style={styles.label}>{t("privacy")}</Text>
          <Text style={styles.hint}>{t("privacyBody")}</Text>
          <Button variant="outline" title={t("serverSettings")} onPress={() => navigate("settings")} />
          <Button variant="danger" title={t("deleteAccount")} onPress={onDelete} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  cardTop: { marginTop: spacing.sm },
  label: { fontSize: 13, color: colors.muted, marginBottom: spacing.xs },
  value: { fontSize: 15, color: colors.ink, marginBottom: spacing.md },
  hint: { fontSize: 12, color: colors.faint, marginBottom: spacing.md },
  warningCard: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  warningTitle: { fontSize: 14, fontWeight: "600", color: colors.gold, marginBottom: spacing.xs },
  warningBody: { fontSize: 12, color: colors.ink },
});
