import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TextInput, View } from "react-native";
import { getStudentParticipations, removeStudentRedePlan, setStudentParticipation, type SportParticipationKey, type StudentParticipations } from "../../../api/student-participations";
import { CLASS_MODALITY_OPTIONS, getClassModalityLabel } from "../../../core/class-modality";
import { getSessionIdentity } from "../../../auth/session";
import { getReadCacheGeneration } from "../../../db/client";
import { compactUiMetrics as metrics } from "../../../theme/tokens";
import { Button } from "../../../ui/Button";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { useAppTheme } from "../../../ui/app-theme";

type Props = { organizationId: string; studentId: string; editable?: boolean };

export function StudentSportsParticipations(props: Props) {
  const { userId, generation } = getSessionIdentity();
  const cacheGeneration = getReadCacheGeneration();
  if (!userId || !props.organizationId || !props.studentId) return null;
  return <ScopedParticipations key={JSON.stringify([props.organizationId, props.studentId, userId, generation, cacheGeneration, props.editable])}
    {...props} userId={userId} generation={generation} cacheGeneration={cacheGeneration} />;
}

const titleFor = ({ modality, category }: SportParticipationKey) => [getClassModalityLabel(modality), category].filter(Boolean).join(" · ");
const sameText = (a: string, b: string) => a.localeCompare(b.trim(), "pt-BR", { sensitivity: "base" }) === 0;

function ParticipationAction({ label, onPress, disabled, accessibilityLabel = label }: {
  label: string; onPress: () => void; disabled: boolean; accessibilityLabel?: string;
}) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} onPress={onPress}
    style={{ minHeight: metrics.touchTarget, justifyContent: "center" }}>
    <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600" }}>{label}</Text>
  </Pressable>;
}

function ScopedParticipations({ organizationId, studentId, editable, userId, generation, cacheGeneration }: Props & {
  userId: string; generation: number; cacheGeneration: number;
}) {
  const { colors } = useAppTheme();
  const [data, setData] = useState<StudentParticipations>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [planToRemove, setPlanToRemove] = useState("");
  const [modality, setModality] = useState("");
  const [category, setCategory] = useState("");
  const mounted = useRef(false);
  const writing = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const current = useCallback(() => {
    const session = getSessionIdentity();
    return mounted.current && session.userId === userId && session.generation === generation && getReadCacheGeneration() === cacheGeneration;
  }, [userId, generation, cacheGeneration]);
  const read = useCallback(async () => {
    if (!current()) return;
    try {
      const result = await getStudentParticipations(organizationId, studentId);
      if (current()) { setError(""); setData(result); }
    } catch {
      if (current()) { setData(undefined); setError("Não foi possível carregar as participações."); }
    }
  }, [current, organizationId, studentId]);
  useEffect(() => {
    void Promise.resolve().then(read);
  }, [read]);
  const saveChange = async (write: () => Promise<unknown>) => {
    if (!editable || writing.current || !current()) return;
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      await write();
      if (!current()) return;
      setPlanToRemove("");
      setAdding(false);
      setModality("");
      setCategory("");
      await read();
    } catch {
      if (current()) setError("Não foi possível salvar a participação. Tente novamente.");
    } finally {
      writing.current = false;
      if (current()) setBusy(false);
    }
  };
  const apply = (item: SportParticipationKey, mode: "include" | "exclude" | "automatic") =>
    saveChange(() => setStudentParticipation(organizationId, studentId, item, mode));
  const caption = { color: colors.muted, fontSize: metrics.bodyFontSize };
  const heading = { color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" as const };
  const field = (label: string, value: string, change: (text: string) => void, placeholder: string) => <View style={{ gap: metrics.smallGap }}>
    <Text style={caption}>{label}</Text>
    <View style={{ backgroundColor: colors.inputBg, minHeight: 50, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center" }}>
      <TextInput accessibilityLabel={label} value={value} onChangeText={change} editable={!busy} placeholder={placeholder}
        placeholderTextColor={colors.muted} maxLength={80} style={{ color: colors.text, borderRadius: 0 }} />
    </View>
  </View>;
  const alreadyActive = data?.participations.some(item => sameText(item.modality, modality) && sameText(item.category, category));
  return <View style={{ backgroundColor: colors.card, borderRadius: 14, borderWidth: editable ? 0 : 1,
    borderColor: colors.border, padding: editable ? 0 : 12, gap: metrics.gap }}>
    <Text accessibilityRole="header" style={{ ...heading, fontSize: metrics.titleFontSize }}>Participações esportivas</Text>
    {data?.plans.length ? <View style={{ gap: metrics.smallGap }}>
      <Text style={heading}>Planos da Rede</Text>
      {data.plans.map(plan => <View key={plan} style={{ gap: metrics.smallGap }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap }}>
          <Text style={{ ...caption, flex: 1 }}>{plan}</Text>
          {editable && planToRemove !== plan && <ParticipationAction label="Desvincular" disabled={busy} onPress={() => setPlanToRemove(plan)} accessibilityLabel={"Desvincular plano " + plan} />}
        </View>
        {editable && planToRemove === plan && <>
          <Text style={caption}>Desvincular este plano e retirar as participações que dependem apenas dele?</Text>
          <Button label="Confirmar desvínculo" variant="outline" disabled={busy} onPress={() => void saveChange(() => removeStudentRedePlan(organizationId, studentId, plan))} />
          <ParticipationAction label="Cancelar desvínculo" disabled={busy} onPress={() => setPlanToRemove("")} />
        </>}
      </View>)}
    </View> : null}
    {error ? <Text accessibilityRole="alert" style={{ ...caption, color: colors.dangerText }}>{error}</Text> : null}
    {!data ? error ? <ParticipationAction label="Tentar novamente" disabled={busy} onPress={() => void read()} /> : <Text style={caption}>Carregando participações...</Text> : <>
      {!data.participations.length && <Text style={caption}>Nenhuma participação registrada.</Text>}
      {data.participations.map(item => <View key={JSON.stringify([item.modality, item.category])}
        style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: metrics.gap, gap: metrics.smallGap }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap }}>
          <View style={{ flex: 1, gap: metrics.smallGap }}>
            <Text style={heading}>{titleFor(item)}</Text>
            <Text style={caption}>{item.source === "plan" ? "Pelo plano · " + item.plans.join(" / ") : "Pela coordenação"}</Text>
          </View>
          {editable && <ParticipationAction label="Retirar" disabled={busy} onPress={() => void apply(item, item.source === "manual" && !item.plans.length ? "automatic" : "exclude")} accessibilityLabel={"Retirar " + titleFor(item)} />}
        </View>
        {editable && item.source === "manual" && item.plans.length > 0 && <ParticipationAction label="Voltar a seguir o plano" disabled={busy} onPress={() => void apply(item, "automatic")} />}
      </View>)}
      {editable && data.excluded.map(item => <View key={JSON.stringify(item)} style={{ gap: metrics.smallGap }}>
        <Text style={caption}>{titleFor(item)} · Retirada pela coordenação</Text>
        <ParticipationAction label="Voltar a seguir o plano" disabled={busy} onPress={() => void apply(item, "automatic")} accessibilityLabel={"Voltar a seguir o plano para " + titleFor(item)} />
      </View>)}
      {editable && (adding ? <View style={{ gap: metrics.gap }}>
        <Text style={caption}>Modalidade</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap }}>
          {CLASS_MODALITY_OPTIONS.map(option => <Pressable key={option.value} accessibilityRole="button" disabled={busy}
            accessibilityState={{ selected: modality === option.value }} onPress={() => setModality(option.value)}
            style={{ minHeight: metrics.touchTarget, justifyContent: "center", paddingHorizontal: metrics.gap, borderRadius: 10,
              backgroundColor: modality === option.value ? colors.primaryBg : colors.secondaryBg }}>
            <Text style={{ ...caption, color: modality === option.value ? colors.primaryText : colors.text }}>{option.label}</Text>
          </Pressable>)}
        </View>
        {field("Categoria (opcional)", category, setCategory, "Ex. Sub 13-15")}
        {alreadyActive && <Text style={caption}>Esta participação já está na ficha.</Text>}
        <Button label="Salvar participação" disabled={busy || !modality.trim() || alreadyActive} onPress={() => void apply({ modality: modality.trim(), category: category.trim() }, "include")} />
        <ParticipationAction label="Cancelar inclusão" disabled={busy} onPress={() => setAdding(false)} />
      </View> : <ParticipationAction label="Adicionar participação" disabled={busy} onPress={() => setAdding(true)} />)}
    </>}
  </View>;
}
