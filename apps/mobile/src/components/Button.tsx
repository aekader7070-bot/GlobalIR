import { StyleSheet, TouchableOpacity, Text, View } from "react-native";
import React from "react";
import { colors } from "../theme";

type Variant = "primary" | "outline" | "ghost" | "danger";

interface ButtonProps extends React.ComponentProps<typeof TouchableOpacity> {
  variant?: Variant;
  title: string;
  disabled?: boolean;
  loading?: boolean;
}

export function Button({ variant = "primary", title, disabled, loading, style, ...rest }: ButtonProps) {
  const base = [
    styles.base,
    variantStyles[variant],
    disabled && styles.disabled,
    loading && styles.loading,
    style,
  ];
  return (
    <TouchableOpacity
      disabled={disabled || loading}
      style={base}
      accessibilityRole="button"
      accessibilityLabel={title}
      {...rest}
    >
      {loading ? <View style={styles.spinner} /> : null}
      <Text style={[styles.text, variantText[variant], disabled && styles.disabledText]}>
        {title}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 50,
    borderRadius: 12,
    paddingHorizontal: 16,
    marginHorizontal: 16,
  },
  primary: { backgroundColor: colors.accent },
  outline: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.accent },
  ghost: { backgroundColor: "transparent" },
  danger: { backgroundColor: colors.danger },
  text: { fontSize: 15, fontWeight: "600" },
  textPrimary: { color: colors.white },
  textOutline: { color: colors.accent },
  textGhost: { color: colors.accent },
  textDanger: { color: colors.white },
  disabled: { backgroundColor: colors.surfaceAlt },
  disabledText: { color: colors.faint },
  loading: { opacity: 0.6 },
  spinner: { width: 20, height: 20, marginRight: 8, borderRadius: 10, backgroundColor: colors.faint },
});

const variantStyles = {
  primary: styles.primary,
  outline: styles.outline,
  ghost: styles.ghost,
  danger: styles.danger,
};

const variantText = {
  primary: styles.textPrimary,
  outline: styles.textOutline,
  ghost: styles.textGhost,
  danger: styles.textDanger,
};
