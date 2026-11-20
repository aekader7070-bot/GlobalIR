import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import React, { useCallback, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { useNav } from "../nav/navigation";

export function AuthScreen() {
  const { t, isRtl } = useLocale();
  const { login, register, serverUrl } = useAuth();
  const { navigate } = useNav();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const onSubmit = useCallback(async () => {
    setError("");
    setBusy(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, password, displayName);
      }
    } catch (e: any) {
      setError(e.message ?? t("error"));
    } finally {
      setBusy(false);
    }
  }, [email, password, displayName, mode, login, register, t]);

  const isWeak = password.length < 10;

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader title={mode === "login" ? t("signIn") : t("signUp")} />
      <KeyboardAvoidingView behavior="padding" style={styles.content}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.card}>
            <Text style={styles.title}>{mode === "login" ? t("signIn") : t("signUp")}</Text>
            <Text style={styles.subtitle}>
              {mode === "login" ? t("tagline") : t("tagline")}
            </Text>

            <Text style={styles.label}>{t("email")}</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              spellCheck={false}
              keyboardType="email-address"
              placeholder="you@example.com"
              style={styles.input}
            />

            <Text style={styles.label}>{t("password")}</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••••••"
              style={styles.input}
            />

            {mode === "register" && (
              <>
                <Text style={styles.label}>{t("displayName")}</Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder={t("displayName")}
                  style={styles.input}
                />
                {isWeak && <Text style={styles.hint}>{t("passwordWeak")}</Text>}
              </>
            )}

            {error && <Text style={styles.error}>{error}</Text>}

            <Button
              variant="primary"
              title={busy ? t("loading") : mode === "login" ? t("signIn") : t("signUp")}
              disabled={busy || (mode === "register" && isWeak)}
              onPress={onSubmit}
            />
          </View>

          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerText}>{t("or")}</Text>
            <View style={styles.divider} />
          </View>

          <Button
            variant="outline"
            title={mode === "login" ? t("switchToSignUp") : t("switchToSignIn")}
            onPress={() => setMode(mode === "login" ? "register" : "login")}
          />

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              {mode === "login" ? t("noAccount") : t("haveAccount")}
            </Text>
            <Button
              variant="ghost"
              title={`${t("serverSettings")}: ${serverUrl}`}
              onPress={() => navigate("settings")}
            />
          </View>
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
  title: { fontSize: 24, fontWeight: "700", color: colors.ink, marginBottom: spacing.xs },
  subtitle: { fontSize: 14, color: colors.muted, marginBottom: spacing.lg },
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
  hint: { fontSize: 12, color: colors.danger, marginBottom: spacing.md },
  error: { fontSize: 13, color: colors.danger, marginBottom: spacing.md },
  dividerRow: { flexDirection: "row", alignItems: "center", marginVertical: spacing.lg },
  divider: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { paddingHorizontal: spacing.sm, color: colors.faint, fontSize: 13 },
  footer: { alignItems: "center", marginTop: spacing.md },
  footerText: { fontSize: 13, color: colors.muted },
});
