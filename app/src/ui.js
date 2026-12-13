import { Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";

export const palettes = {
  light: {
    paper: "#fff5e7",
    surface: "#ffffff",
    surface2: "#fbecd9",
    ink: "#362a20",
    muted: "#6e5e50",
    accent: "#a34c30",
    accentSoft: "#f7e1d3",
    onAccent: "#fffaf4",
    line: "#e5d5c2",
    lineStrong: "#b89a80",
    sun: "#e9824f",
    sky: "#f3c9a0",
    ok: "#2c6246",
    okSoft: "#e3eedf",
    bad: "#963b2a",
    badSoft: "#f8e1d8",
    wait: "#775021",
    waitSoft: "#f7e5bf",
    barista: "#395a42",
    cashier: "#8b442e",
    opener: "#435b65",
  },
  dark: {
    paper: "#1b1512",
    surface: "#241c17",
    surface2: "#2e241e",
    ink: "#f6eadb",
    muted: "#c7b39f",
    accent: "#ee9a73",
    accentSoft: "#3d271e",
    onAccent: "#1b1512",
    line: "#3e322a",
    lineStrong: "#6b5848",
    sun: "#f0a066",
    sky: "#6a3a2f",
    ok: "#8fcfa6",
    okSoft: "#1f3327",
    bad: "#f19a86",
    badSoft: "#3f221b",
    wait: "#e8c27e",
    waitSoft: "#3b2e17",
    barista: "#9fcfaa",
    cashier: "#f0a98e",
    opener: "#a9c3cf",
  },
};

export const colors = palettes.light;

export function usePalette() {
  return useColorScheme() === "dark" ? palettes.dark : palettes.light;
}

export function BrandMark() {
  const palette = usePalette();
  return (
    <View style={styles.brandRow}>
      <View style={[styles.markBox, { backgroundColor: palette.surface2, borderColor: palette.line }]}>
        <View style={[styles.markSun, { backgroundColor: palette.sun }]} />
        <View style={styles.markBars}>
          <View style={[styles.markBar, { backgroundColor: palette.accent }]} />
          <View style={[styles.markBar, { backgroundColor: palette.ink }]} />
          <View style={[styles.markBar, { backgroundColor: palette.accent }]} />
        </View>
      </View>
      <View>
        <Text style={[styles.wordmark, { color: palette.ink }]}>Rota</Text>
        <Text style={[styles.tagline, { color: palette.muted }]}>Offline shift scheduling</Text>
      </View>
    </View>
  );
}

export function Button({ label, hint, onPress, disabled, tone = "primary" }) {
  const palette = usePalette();
  const isGhost = tone === "ghost";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isGhost
          ? { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong }
          : { backgroundColor: palette.accent },
        pressed && styles.pressed,
        disabled && styles.dim,
      ]}
    >
      <Text style={[styles.buttonText, { color: isGhost ? palette.ink : palette.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

export function Section({ title, empty, children }) {
  const palette = usePalette();
  const items = [children].flat().filter(Boolean);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.ink }]}>{title}</Text>
      {items.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: palette.surface2, borderColor: palette.line }]}>
          <Text style={[styles.muted, { color: palette.muted }]}>{empty}</Text>
        </View>
      ) : items}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { padding: 16, gap: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  markBox: { width: 38, height: 38, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  markSun: { width: 18, height: 9, borderTopLeftRadius: 9, borderTopRightRadius: 9 },
  markBars: { flexDirection: "row", gap: 2 },
  markBar: { width: 7, height: 3, borderRadius: 1.5 },
  wordmark: { fontSize: 22, fontWeight: "700", letterSpacing: -0.3 },
  tagline: { fontSize: 12 },
  heroBanner: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  section: { gap: 8 },
  heading: { fontSize: 17, fontWeight: "700", color: colors.ink },
  row: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 14, gap: 8, backgroundColor: colors.surface },
  emptyCard: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
  title: { fontSize: 15, color: colors.ink, fontWeight: "600" },
  muted: { fontSize: 14, color: colors.muted },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 16, justifyContent: "center", alignItems: "center", borderRadius: 10,
    backgroundColor: colors.accent },
  buttonText: { color: colors.onAccent, fontSize: 15, fontWeight: "600" },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  dim: { opacity: 0.55 },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 10, paddingHorizontal: 12,
    backgroundColor: colors.surface, color: colors.ink },
  status: { fontSize: 14, color: colors.ink },
  statusPill: { borderRadius: 10, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12 },
  roleDot: { width: 8, height: 8, borderRadius: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
});
