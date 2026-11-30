import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { TextInput } from "../../../ui/KeyboardAwareFields";
import { getRedePlanParticipations, setRedePlanParticipations, type SportParticipationKey } from "../../../api/student-participations";
import { CLASS_MODALITY_OPTIONS, getClassModalityLabel } from "../../../core/class-modality";
import { Button } from "../../../ui/Button";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { useAppTheme } from "../../../ui/app-theme";
import { RedePlanClassRule } from "./RedePlanClassRule";

type Props = { organizationId: string; plan: string; onSaved: () => void };

function suggestedModality(plan: string) {
  const name = plan.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
  if (name === "volei de praia") return "voleibol_areia";
  if (/^escola de futebol(?: fut 7)?(?:\s*[123] (?:vez|vezes) (?:na|por) semana)?$/.test(name)) return "futebol";
  return "";
}

export function SportPlanRuleEditor(props: Props) {
  return <RuleForm key={JSON.stringify([props.organizationId, props.plan])} {...props} />;
}

function RuleForm({ organizationId, plan, onSaved }: Props) {
  const { colors } = useAppTheme();
  const [original, setOriginal] = useState<SportParticipationKey[] | null>(null);
  const [items, setItems] = useState<SportParticipationKey[]>([]);
  const [modality, setModality] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [configuringClasses, setConfiguringClasses] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    let active = true;
    getRedePlanParticipations(organizationId, plan).then((rows) => {
      if (active) { setOriginal(rows); setItems(rows); setModality(rows.length ? "" : suggestedModality(plan)); }
    }).catch(() => {
      if (active) setError("Não foi possível carregar as atividades deste plano.");
    });
    return () => { active = false; alive.current = false; };
  }, [organizationId, plan, attempt]);

  const cleanCategory = category.trim().replace(/\s+/g, " ");
  const duplicate = items.some((row) => row.modality === modality &&
    row.category.localeCompare(cleanCategory, "pt-BR", { sensitivity: "base" }) === 0);
  const save = async () => {
    if (!original || saving) return;
    setSaving(true);
    setError("");
    try {
      await setRedePlanParticipations(organizationId, plan, items, original);
      if (alive.current) { onSaved(); setOriginal(null); setAttempt(value => value + 1); }
    } catch {
      if (alive.current) setError("Não foi possível salvar. Recarregue a regra para conferir a versão atual.");
    } finally { if (alive.current) setSaving(false); }
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.text, fontWeight: "700" }}>Atividades do plano {plan}</Text>
      <Text style={{ color: colors.muted }}>Esta regra vale para todos os atletas da instituição vinculados a este plano.</Text>
      {original && configuringClasses ? <>
        <RedePlanClassRule organizationId={organizationId} plan={plan} activities={original} onSaved={onSaved} />
        <Button label="Voltar às atividades do plano" variant="ghost" onPress={() => setConfiguringClasses(false)} />
      </> : original && <>
        {items.map((row, index) => (
          <View key={JSON.stringify(row)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ flex: 1, color: colors.text }}>{[getClassModalityLabel(row.modality), row.category].filter(Boolean).join(" · ")}</Text>
            <Button variant="ghost" label="Remover" disabled={saving} onPress={() => setItems(items.filter((_, i) => i !== index))} />
          </View>
        ))}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {CLASS_MODALITY_OPTIONS.map((option) => (
            <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected: modality === option.value }}
              disabled={saving} onPress={() => setModality(option.value)}
              style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: modality === option.value ? colors.primaryBg : colors.secondaryBg }}>
              <Text style={{ color: modality === option.value ? colors.primaryText : colors.text }}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ borderRadius: 12, minHeight: 50, justifyContent: "center", paddingHorizontal: 14, backgroundColor: colors.inputBg }}>
          <TextInput accessibilityLabel="Equipe ou categoria opcional" placeholder="Equipe ou categoria (opcional)" editable={!saving}
            maxLength={80} placeholderTextColor={colors.placeholder} value={category} onChangeText={setCategory} style={{ borderRadius: 0, color: colors.inputText }} />
        </View>
        <Button label="Adicionar à regra" variant="outline" disabled={!modality || duplicate || saving}
          onPress={() => { setItems([...items, { modality, category: cleanCategory }]); setModality(""); setCategory(""); }} />
        <Button label="Salvar regra do plano" loading={saving} disabled={Boolean(modality || cleanCategory) || JSON.stringify(items) === JSON.stringify(original)} onPress={save} />
        <Button label="Configurar turmas do plano" variant="outline" disabled={saving || !original.length || Boolean(modality || cleanCategory) || JSON.stringify(items) !== JSON.stringify(original)}
          onPress={() => setConfiguringClasses(true)} />
        {Boolean(modality || cleanCategory) && <Button label="Descartar atividade em edição" variant="ghost" disabled={saving} onPress={() => { setModality(""); setCategory(""); }} />}
      </>}
      {!original && !error && <Text style={{ color: colors.muted }}>Carregando atividades…</Text>}
      {Boolean(error) && <>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{error}</Text>
        <Button variant="outline" label="Recarregar regra" onPress={() => { setError(""); setOriginal(null); setCategory(""); setModality(""); setAttempt(attempt + 1); }} />
      </>}
    </View>
  );
}
