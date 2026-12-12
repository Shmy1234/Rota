import { Pressable, StyleSheet, Text, View } from "react-native";

export const colors = { paper: "#fbf6ee", ink: "#2b2118", muted: "#6b5a4a", accent: "#b4532a", line: "#e4d8c8" };

export function Button({ label, hint, onPress, disabled }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dim]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function Section({ title, empty, children }) {
  const items = [children].flat().filter(Boolean);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      {items.length === 0 ? <Text style={styles.muted}>{empty}</Text> : items}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { padding: 16, gap: 16 },
  section: { gap: 8 },
  heading: { fontSize: 18, fontWeight: "700", color: colors.ink },
  row: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 12, gap: 8, backgroundColor: "#fff" },
  title: { fontSize: 16, color: colors.ink, fontWeight: "600" },
  muted: { fontSize: 14, color: colors.muted },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: 8,
    backgroundColor: colors.accent },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  dim: { opacity: 0.6 },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.line, borderRadius: 8, paddingHorizontal: 12,
    backgroundColor: "#fff", color: colors.ink },
  status: { fontSize: 14, color: colors.ink },
});
