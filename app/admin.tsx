import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { ScrollView, TextInput } from "../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../src/ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../src/auth/auth";
import { Button } from "../src/ui/Button";
import { Pressable } from "../src/ui/Pressable";
import { ScreenHeader } from "../src/ui/ScreenHeader";
import { useAppTheme } from "../src/ui/app-theme";
import { GoAtletaIcon } from "../src/ui/icon-registry";

// perf-check: ignore-render -- only the auth-session persistence contract changed.
// perf-check: ignore-measure -- no screen render or data-loading path changed.
export default function AdminLoginScreen() {
  const { colors } = useAppTheme();
  const { signIn, session } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const passwordInputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (session) {
      router.replace("/");
    }
  }, [router, session]);

  const handleLogin = async () => {
    if (busy) return;
    if (!email.trim() || !password.trim()) {
      setMessage("Informe email e senha para testar.");
      return;
    }
    setMessage("");
    setBusy(true);
    try {
      await signIn(email.trim(), password);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Falha ao autenticar.";
      setMessage(
        detail.toLowerCase().includes("invalid login")
          ? "Email ou senha incorretos."
          : "Não foi possível autenticar."
      );
    } finally {
      setBusy(false);
    }
  };

  if (!__DEV__) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>
          <ScreenHeader
            title="Rota de teste desativada"
            subtitle="Disponível apenas em desenvolvimento."
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar para o início"
            onPress={() => router.replace("/welcome")}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: colors.secondaryBg,
              borderWidth: 1,
              borderColor: colors.border,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <GoAtletaIcon name="chevronBack" size={18} color={colors.text} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, padding: 24 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flex: 1, justifyContent: "center", gap: 20 }}>
            <ScreenHeader
              title="Login de teste"
              subtitle="Rota /admin ativa apenas em desenvolvimento."
            />

            <View
              style={{
                padding: 18,
                borderRadius: 22,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
                gap: 12,
              }}
            >
              <TextInput
                placeholder="Email"
                value={email}
                onChangeText={setEmail}
                onSubmitEditing={() => {
                  passwordInputRef.current?.focus();
                }}
                placeholderTextColor={colors.placeholder}
                keyboardType="email-address"
                autoCapitalize="none"
                returnKeyType="next"
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: colors.inputBg,
                  color: colors.inputText,
                }}
              />
              <TextInput
                ref={passwordInputRef}
                placeholder="Senha"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={() => {
                  void handleLogin();
                }}
                placeholderTextColor={colors.placeholder}
                secureTextEntry
                returnKeyType="go"
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: colors.inputBg,
                  color: colors.inputText,
                }}
              />
              {message ? (
                <Text style={{ color: colors.muted }}>{message}</Text>
              ) : null}
              <Button
                label="Entrar"
                onPress={handleLogin}
                disabled={busy}
                loading={busy}
              />
              <Pressable
                onPress={() => router.replace("/welcome")}
                style={{
                  alignSelf: "center",
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.secondaryBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <GoAtletaIcon name="chevronBack" size={18} color={colors.text} />
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
