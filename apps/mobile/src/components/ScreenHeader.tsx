import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocale } from "../i18n";
import { colors } from "../theme";

interface ScreenHeaderProps {
  title: string;
  onBack?: () => void;
  subTitle?: string;
}

export function ScreenHeader({ title, onBack, subTitle }: ScreenHeaderProps) {
  const { t, isRtl } = useLocale();
  return (
    <View style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <View style={[styles.container, { flexDirection: isRtl ? "row-reverse" : "row" }]}>
          {onBack ? (
            <TouchableOpacity
              style={styles.backButton}
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={t("back")}
            >
              <Text style={styles.backText}>{isRtl ? "→" : "←"}</Text>
            </TouchableOpacity>
          ) : null}
          <View style={styles.titleWrapper}>
            <Text style={[styles.title, { textAlign: isRtl ? "right" : "left" }]} numberOfLines={1} accessibilityLabel={title}>
              {title}
            </Text>
            {subTitle ? <Text style={styles.subTitle}>{subTitle}</Text> : null}
          </View>
          <View style={[styles.spacer, isRtl ? { marginLeft: 0 } : { marginRight: 0 }]} />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%" },
  safeArea: { flex: 1 },
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.paper,
  },
  backButton: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  backText: { fontSize: 26, color: colors.accent, lineHeight: 30 },
  titleWrapper: { flex: 1 },
  title: { fontSize: 18, fontWeight: "700", color: colors.ink },
  subTitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  spacer: { width: 44 },
});
