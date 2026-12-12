import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Button, styles } from "./ui.js";

function Field({ label, ...props }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} style={styles.input} {...props} />
    </View>
  );
}

export function SignIn({ onSubmit, error, busy, baseUrl: savedUrl }) {
  const [baseUrl, setBaseUrl] = useState(savedUrl ?? "http://10.0.2.2:8787");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  return (
    <View style={styles.body}>
      <Text accessibilityRole="header" style={styles.heading}>Sign in to Rota</Text>
      <Field label="Server address" value={baseUrl} onChangeText={setBaseUrl} keyboardType="url" />
      <Field label="Username" value={username} onChangeText={setUsername} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
      {error ? <Text accessibilityRole="alert" style={styles.status}>{error}</Text> : null}
      <Button label={busy ? "Signing in" : "Sign in"} disabled={busy}
        onPress={() => onSubmit({ baseUrl, username, password })} />
    </View>
  );
}
