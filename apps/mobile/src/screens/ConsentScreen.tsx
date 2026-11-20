import { ScrollView, StyleSheet, Text, View } from "react-native";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { useNav } from "../nav/navigation";

export function ConsentScreen() {
  const { t, isRtl } = useLocale();
  const { grantConsent, revokeConsent, consentActive } = useAuth();
  const { navigate, canBack, back } = useNav();

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader title={t("consentTitle")} onBack={canBack ? back : undefined} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.heading}>{t("consentTitle")}</Text>
          <Text style={styles.body}>{t("consentBody")}</Text>
          <View style={styles.bullet}>
            <Text style={styles.bulletText}>• {t("consentBullet1")}</Text>
          </View>
          <View style={styles.bullet}>
            <Text style={styles.bulletText}>• {t("consentBullet2")}</Text>
          </View>
          <View style={styles.bullet}>
            <Text style={styles.bulletText}>• {t("consentBullet3")}</Text>
          </View>
          <Button
            variant="primary"
            title={consentActive ? t("consentActive") : t("consentAgree")}
            disabled={consentActive}
            onPress={() => void grantConsent()}
          />
          <Button variant="ghost" title={t("consentLater")} onPress={() => navigate("settings")} />
        </View>

        <View style={[styles.card, styles.cardTop]}>
          <Text style={styles.label}>{consentActive ? t("consentActive") : t("consentInactive")}</Text>
          <Text style={styles.value}>{consentActive ? t("consentActive") : t("consentInactive")}</Text>
          <Button
            variant="outline"
            title={t("revokeConsent")}
            disabled={!consentActive}
            onPress={() => void revokeConsent()}
          />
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
  heading: { fontSize: 20, fontWeight: "700", color: colors.ink, marginBottom: spacing.md },
  body: { fontSize: 15, lineHeight: 24, color: colors.ink, marginBottom: spacing.lg },
  bullet: { flexDirection: "row", marginBottom: spacing.md },
  bulletText: { fontSize: 14, color: colors.ink, flex: 1 },
  label: { fontSize: 13, color: colors.muted, marginBottom: spacing.xs },
  value: { fontSize: 15, color: colors.ink, marginBottom: spacing.md },
});
