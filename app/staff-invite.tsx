import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { ScrollView } from "../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../src/ui/OperationalText";
import type { StaffInviteResult, StaffSignupFields } from "../src/api/staff-invite";
import { refreshStaffSignupSession, resumeStaffSignup, StaffInviteUnavailableError } from "../src/api/staff-invite";
import SignupScreen from "../src/screens/auth/SignupScreen";
import { markRender } from "../src/observability/perf";
import { useAuth } from "../src/auth/auth";
import { useStaffInviteEntry } from "../src/auth/staff-invite-entry";
import { clearPendingTrainerInvite, savePendingTrainerInvite } from "../src/auth/pending-invite";
import { useOrganization } from "../src/providers/organization-context";
import { Button } from "../src/ui/Button";
import { useAppTheme } from "../src/ui/app-theme";
import { Pressable } from "../src/ui/Pressable";
import { GoAtletaIcon } from "../src/ui/icon-registry";

// perf-check: ignore-measure - validation runs only after explicit acceptance, not on load.
export default function StaffInviteScreen() {
  markRender("screen.staff-invite.render.root");
  const { colors } = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const resumeCode = typeof params.code === "string" && /^[A-Z0-9-]{4,128}$/i.test(params.code) ? params.code : "";
  const { session, loading, acceptStaffInvite, completeStaffInvite, signOut } = useAuth();
  const needsSignup = session?.user.app_metadata?.staff_invite_setup_required === true;
  const { setActiveOrganizationId } = useOrganization();
  const { proof, clear: clearProof } = useStaffInviteEntry();
  const inFlight = useRef(false);
  const ready = true;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [setup, setSetup] = useState<StaffInviteResult | null>(null);
  useEffect(() => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      // Keep credentials only in memory, never in navigation history or analytics.
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }, [router]);
  useEffect(() => {
    if (!ready || Platform.OS !== "web") return;
    // Run after React Navigation's initial URL synchronization: it can restore
    // the original fragment after the first mount effect cleaned history.
    const timer = setTimeout(() => {
      router.setParams({ "#": "" });
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }, 0);
    return () => clearTimeout(timer);
  }, [ready, router]);
  const accept = async () => {
    if ((!proof && !resumeCode) || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await savePendingTrainerInvite(proof?.code ?? resumeCode);
      if (!proof && !session) {
        router.replace({ pathname: "/signup", params: { inviteCode: resumeCode } });
        return;
      }
      if (!proof && session && !needsSignup) {
        // Existing accounts claim the code through the same verified access
        // boundary as login/OTP, not the temporary password-setup endpoint.
        router.replace("/pending");
        return;
      }
      // Preserve the old session if validation fails. Replace only after the
      // recipient is authenticated AND the organization accepted the claim.
      const result = proof ? await acceptStaffInvite(proof)
        : session ? await resumeStaffSignup(resumeCode, session) : null;
      if (!result) throw new Error("Entre com a conta convidada para continuar.");
      if (result.setup_required) {
        setSetup(result);
        return;
      }
      await setActiveOrganizationId(result.organization_id);
      await clearPendingTrainerInvite();
      clearProof();
      router.replace("/");
    } catch (err) {
      if (err instanceof StaffInviteUnavailableError) setUnavailable(true);
      setError(err instanceof Error ? err.message : "Não foi possível aceitar o convite.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const complete = async (fields: StaffSignupFields) => {
    if ((!proof && !resumeCode) || !setup || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const activeSetup = await refreshStaffSignupSession(setup);
      // Preserve a rotated refresh token in memory if applying the membership
      // fails, so retrying never falls back to the expired temporary session.
      setSetup(activeSetup);
      const result = await completeStaffInvite(proof?.code ?? resumeCode, activeSetup, fields);
      await setActiveOrganizationId(result.organization_id);
      await clearPendingTrainerInvite();
      setSetup(null);
      clearProof();
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir o cadastro.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const login = async () => {
    const code = proof?.code ?? resumeCode;
    if (!code) return;
    if (session) await signOut();
    await savePendingTrainerInvite(code);
    router.replace({ pathname: "/login", params: { inviteCode: code } });
  };
  const invalid = unavailable || (ready && !proof && !resumeCode);
  const leave = async () => {
    await clearPendingTrainerInvite();
    clearProof();
    router.replace("/");
  };
  if (setup) {
    return <SignupScreen completion={{
      email: setup.session.user.email ?? "",
      busy,
      error,
      onChange: () => setError(""),
      onSubmit: complete,
      onCancel: () => {
        setSetup(null);
        void leave();
      },
    }} />;
  }
  return <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <View style={styles.block}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar para o início"
        disabled={busy} onPress={() => void leave()} suppressWebHoverFeedback
        style={({ pressed, hovered }: any) => ({
          width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center",
          backgroundColor: colors.secondaryBg, borderWidth: 1,
          borderColor: hovered ? colors.primaryBg : colors.border, opacity: pressed ? 0.8 : 1,
        })}>
        {({ hovered }: any) => <GoAtletaIcon name="chevronBack" size={18} color={hovered ? colors.primaryBg : colors.text} />}
      </Pressable>
      <Text style={[styles.title, { color: colors.text }]}>{invalid ? "Convite indisponível" : "Convite da instituição"}</Text>
      <Text style={[styles.copy, { color: colors.muted }]}>
        {invalid ? "Peça um novo convite à instituição." : resumeCode
          ? session ? needsSignup ? "Continue o cadastro com a conta convidada." : "Use o convite com a conta conectada." : "Crie sua conta ou entre para usar este convite."
          : session
          ? `Você está conectado como ${session.user.email}. Continuar troca para a conta convidada.`
          : "Aceite para entrar com a conta que recebeu este convite."}
      </Text>
      {error && !invalid ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text> : null}
      {!invalid ? <Button label={busy ? "Validando convite..." : resumeCode ? session ? needsSignup ? "Continuar cadastro" : "Aceitar convite" : "Criar conta" : session ? "Trocar conta e aceitar" : "Aceitar e entrar"}
        disabled={!ready || loading || busy} onPress={() => void accept()} /> : null}
      {error && proof && !invalid ? <Button label="Entrar com a conta convidada" variant="secondary" disabled={busy} onPress={() => void login()} /> : null}
      {!invalid && resumeCode && !session ? <Button label="Já tenho conta" variant="secondary" disabled={busy} onPress={() => void login()} /> : null}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 16 },
  block: { width: "100%", maxWidth: 440, alignSelf: "center", gap: 12 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: "800" },
  copy: { fontSize: 14, lineHeight: 20 },
});
