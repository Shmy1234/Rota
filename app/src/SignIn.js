import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { BrandMark, Button, styles, usePalette } from "./ui.js";

function Field({ label, ...props }) {
  const palette = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.muted, { color: palette.muted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={palette.muted}
        style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.lineStrong, color: palette.ink }]}
        {...props}
      />
    </View>
  );
}

export function SignIn({ onSubmit, error, busy, baseUrl: savedUrl }) {
  const palette = usePalette();
  const [baseUrl, setBaseUrl] = useState(savedUrl ?? "http://10.0.2.2:8787");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  return (
    <View style={styles.body}>
      <View style={[styles.heroBanner, { backgroundColor: palette.surface2, borderColor: palette.line }]}>
        <BrandMark />
        <Text style={[styles.muted, { color: palette.muted }]}>
          Connect to your Rota server with your account. Changes stay on this phone while offline.
        </Text>
      </View>
      <View style={[styles.row, { backgroundColor: palette.surface, borderColor: palette.line, gap: 12 }]}>
        <Text accessibilityRole="header" style={[styles.heading, { color: palette.ink }]}>Sign in to Rota</Text>
        <Field label="Server address" value={baseUrl} onChangeText={setBaseUrl} keyboardType="url" />
        <Field label="Username" value={username} onChangeText={setUsername} />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
        {error ? (
          <View style={[styles.statusPill, { backgroundColor: palette.badSoft, borderColor: palette.bad }]}>
            <Text accessibilityRole="alert" style={[styles.status, { color: palette.bad }]}>{error}</Text>
          </View>
        ) : null}
        <Button label={busy ? "Signing in" : "Sign in"} disabled={busy}
          onPress={() => onSubmit({ baseUrl, username, password })} />
      </View>
    </View>
  );
}
