import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import { TextInput } from "../../../ui/KeyboardAwareFields";
import {
  addAdditionalGuardian, GuardianAccessDenied, GuardianAlreadyRegistered, listAdditionalGuardians,
  validAdditionalGuardianName, type AdditionalGuardian,
} from "../../../api/student-additional-guardians";
import { getSessionIdentity } from "../../../auth/session";
import { getReadCacheGeneration } from "../../../db/client";
import { compactUiMetrics as metrics } from "../../../theme/tokens";
import { Button } from "../../../ui/Button";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { Pressable } from "../../../ui/Pressable";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { useAppTheme } from "../../../ui/app-theme";
import { maskCpf, validateCpf } from "../../../utils/cpf";

type Scope = { organizationId: string; studentId: string };

export function StudentAdditionalGuardians(props: Scope) {
  const { userId, generation } = getSessionIdentity();
  const cacheGeneration = getReadCacheGeneration();
  if (!props.organizationId || !props.studentId || !userId) return null;
  return <ScopedGuardians key={JSON.stringify([props.organizationId, props.studentId, userId, generation, cacheGeneration])}
    {...props} userId={userId} generation={generation} cacheGeneration={cacheGeneration} />;
}

function ScopedGuardians({ organizationId, studentId, userId, generation, cacheGeneration }: Scope & {
  userId: string; generation: number; cacheGeneration: number;
}) {
  const { colors } = useAppTheme();
  const mounted = useRef(false);
  const writing = useRef(false);
  const [readStatus, setReadStatus] = useState<"loading" | "ready" | "error" | "denied">("loading");
  const [guardians, setGuardians] = useState<AdditionalGuardian[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [touched, setTouched] = useState(false);
  const [message, setMessage] = useState("");
  const valid = validAdditionalGuardianName(name) && validateCpf(cpf);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const current = useCallback(() => {
    const identity = getSessionIdentity();
    return mounted.current && identity.userId === userId && identity.generation === generation &&
      getReadCacheGeneration() === cacheGeneration;
  }, [userId, generation, cacheGeneration]);
  const assertCurrent = useCallback(() => {
    if (!current()) throw new Error("A ficha ativa mudou.");
  }, [current]);
  useEffect(() => {
    let active = true;
    listAdditionalGuardians({ organizationId, studentId }, assertCurrent).then((rows) => {
      if (active && current()) { setGuardians(rows); setReadStatus("ready"); }
    }, (error) => {
      if (active && current()) setReadStatus(error instanceof GuardianAccessDenied ? "denied" : "error");
    });
    return () => { active = false; };
  }, [organizationId, studentId, assertCurrent, current, attempt]);

  const closeForm = () => { setEditing(false); setName(""); setCpf(""); setTouched(false); };
  const save = async () => {
    if (!valid || !current() || writing.current || readStatus !== "ready") return;
    writing.current = true;
    setBusy(true);
    setMessage("");
    try {
      const saved = await addAdditionalGuardian({ organizationId, studentId }, name, cpf, assertCurrent);
      if (!current()) return;
      setGuardians((items) => [...items.filter((item) => item.id !== saved.id), saved]);
      closeForm();
      setMessage("Responsável cadastrado.");
      setAttempt((value) => value + 1);
    } catch (error) {
      if (!current()) return;
      if (error instanceof GuardianAccessDenied) { closeForm(); setReadStatus("denied"); }
      else setMessage(error instanceof GuardianAlreadyRegistered
        ? "Este nome ou CPF já está vinculado à ficha. Confira os responsáveis cadastrados."
        : "Não foi possível salvar. Confira os dados e tente novamente.");
    } finally {
      writing.current = false;
      if (current()) setBusy(false);
    }
  };
  if (readStatus === "denied") return null;
  const label = { color: colors.muted, fontSize: metrics.bodyFontSize };
  const field = { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background,
    color: colors.inputText, fontSize: metrics.bodyFontSize, paddingHorizontal: 10 };
  return <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: metrics.gap }}>
    {!!guardians.length && <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>Outros responsáveis</Text>}
    {guardians.map((item) => <View key={item.id} style={{ gap: 2 }}>
      <Text style={{ color: colors.text, fontWeight: "600" }}>{item.name}</Text>
      <Text style={label}>CPF com final {item.cpfSuffix}</Text>
    </View>)}
    {readStatus === "loading" ? <Text style={label}>Carregando responsáveis…</Text> : null}
    {readStatus === "error" ? <>
      <Text style={label}>Não foi possível carregar a lista.</Text>
      <Button label="Tentar novamente" variant="outline" onPress={() => { setReadStatus("loading"); setAttempt(value => value + 1); }} />
    </> : null}
    {editing ? <>
      <Text style={label}>Este cadastro guarda os dados do familiar. O acesso ao aplicativo depende de convite separado.</Text>
      <Text style={label}>Nome completo</Text>
      <TextInput accessibilityLabel="Nome completo do responsável adicional" value={name} editable={!busy}
        onChangeText={(value) => { setName(value); setMessage(""); }} maxLength={160} autoCapitalize="words" style={field} />
      <Text style={label}>CPF</Text>
      <TextInput accessibilityLabel="CPF do responsável adicional" value={cpf} editable={!busy} keyboardType="numeric" autoComplete="off"
        onChangeText={(value) => { setCpf(maskCpf(value)); setMessage(""); }} onBlur={() => setTouched(true)} style={field} />
      {touched && cpf && !validateCpf(cpf) ? <Text style={{ color: colors.dangerText }}>Confira os dígitos do CPF.</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap }}>
        <Button label="Cancelar" variant="ghost" disabled={busy} onPress={() => { closeForm(); setMessage(""); }} />
        <Button label="Salvar responsável" onPress={() => void save()} disabled={!valid || busy} loading={busy} />
      </View>
    </> : readStatus === "ready" && (
      <Pressable accessibilityRole="button" accessibilityLabel="Adicionar responsável" suppressWebHoverFeedback disableWebPressScale
        onPress={() => { setMessage(""); setEditing(true); }}
        style={{ alignSelf: "center", minHeight: metrics.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: metrics.smallGap, paddingHorizontal: metrics.gap }}>
        {(state) => (
          <>
          <GoAtletaIcon name="add" size={metrics.secondaryIconSize} color={colors.text} />
          <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600", textAlign: "center",
            textDecorationLine: "hovered" in state && state.hovered ? "underline" : "none" }}>
            Adicionar responsável
          </Text>
          </>
        )}
      </Pressable>
    )}
    {message ? <Text accessibilityLiveRegion="polite" style={label}>{message}</Text> : null}
  </View>;
}
