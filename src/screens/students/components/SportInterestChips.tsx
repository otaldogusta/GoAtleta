import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { requestSportParticipation } from "../../../api/student-participations";
import { getSessionIdentity } from "../../../auth/session";
import { CLASS_MODALITY_OPTIONS, getClassModalityLabel } from "../../../core/class-modality";
import { getReadCacheGeneration } from "../../../db/client";
import { compactUiMetrics as metrics } from "../../../theme/tokens";
import { Button } from "../../../ui/Button";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { useAppTheme } from "../../../ui/app-theme";

const options = [
  ...CLASS_MODALITY_OPTIONS,
  { value: "corrida", label: "Corrida" },
  { value: "natacao", label: "Natação" },
  { value: "ciclismo", label: "Ciclismo" },
  { value: "tenis", label: "Tênis" },
  { value: "danca", label: "Dança" },
  { value: "artes_marciais", label: "Artes marciais" },
  { value: "handebol", label: "Handebol" },
  { value: "skate", label: "Skate" },
  { value: "caminhada", label: "Caminhada" },
];

type Props = { organizationId: string; studentId: string; priorityModalities?: readonly string[] };

export function SportInterestChips(props: Props) {
  const { userId, generation } = getSessionIdentity();
  const revision = getReadCacheGeneration();
  if (!userId || !props.organizationId || !props.studentId) return null;
  return <InterestForm key={JSON.stringify([userId, generation, revision, props.organizationId, props.studentId])} {...props} />;
}

function InterestForm({ organizationId, studentId, priorityModalities = [] }: Props) {
  const { colors } = useAppTheme();
  const [saved, setSaved] = useState<string[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [planModalities, setPlanModalities] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const current = useRef(false);
  const writing = useRef(false);
  useEffect(() => {
    current.current = true;
    let active = true;
    void requestSportParticipation<string[]>(organizationId, "get_student_sport_interests", { p_student: studentId })
      .then(values => {
        if (!active) return;
        setSaved(values);
        setSelected(values);
      }, () => { if (active) setMessage("Não foi possível carregar os interesses."); });
    void requestSportParticipation<string[]>(organizationId, "get_student_plan_sport_modalities", { p_student: studentId })
      .then(values => { if (active) setPlanModalities(values); }, () => { if (active) setPlanModalities([]); });
    return () => { active = false; current.current = false; };
  }, [organizationId, studentId, retry]);

  async function save() {
    if (writing.current || !saved) return;
    writing.current = true;
    setSaving(true);
    setMessage("");
    try {
      await requestSportParticipation(organizationId, "set_student_sport_interests", { p_student: studentId, p_interests: selected });
      if (current.current) {
        setSaved(selected);
        setMessage("Interesses salvos.");
      }
    } catch {
      if (current.current) setMessage("Não foi possível salvar os interesses. Tente novamente.");
    } finally {
      writing.current = false;
      if (current.current) setSaving(false);
    }
  }

  const priority = [...new Set([...planModalities, ...priorityModalities].filter(Boolean))];
  const dirty = Boolean(saved && (saved.length !== selected.length || selected.some(value => !saved.includes(value))));
  const row = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: metrics.smallGap };
  const heading = { color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" as const };
  return <View style={{ gap: metrics.gap }}>
    {priority.length ? <>
      <Text style={heading}>Esportes do plano ou da turma</Text>
      <View style={row}>{priority.map(value => (
        <View key={value} style={{ minHeight: metrics.controlHeight, justifyContent: "center", borderRadius: 999,
          backgroundColor: colors.successBg, paddingHorizontal: 12 }}>
          <Text style={{ color: colors.successText, fontSize: metrics.bodyFontSize }}>{getClassModalityLabel(value)}</Text>
        </View>
      ))}</View>
    </> : null}
    <Text accessibilityRole="header" style={{ ...heading, fontSize: metrics.titleFontSize }}>Interesses esportivos</Text>
    <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>Escolha outros esportes de que gosta ou que pratica.</Text>
    {saved ? <>
      <View style={row}>{options.filter(option => !priority.includes(option.value)).map(option => {
        const checked = selected.includes(option.value);
        return <Pressable key={option.value} accessibilityRole="checkbox" aria-checked={checked} accessibilityState={{ checked, disabled: saving }}
          disabled={saving} suppressWebHoverFeedback disableWebPressScale
          onPress={() => {
            setMessage("");
            setSelected(values => checked ? values.filter(value => value !== option.value) : [...values, option.value]);
          }}
          style={{ minHeight: metrics.touchTarget, justifyContent: "center" }}>
          <View style={{ minHeight: metrics.controlHeight, flexDirection: "row", gap: metrics.smallGap, alignItems: "center",
            borderRadius: 999, borderWidth: 1, borderColor: checked ? colors.primaryBg : colors.border,
            backgroundColor: checked ? colors.primaryBg : colors.secondaryBg, paddingHorizontal: 12 }}>
            {checked ? <GoAtletaIcon name="checkmark" size={metrics.secondaryIconSize} color={colors.primaryText} /> : null}
            <Text style={{ color: checked ? colors.primaryText : colors.text, fontSize: metrics.bodyFontSize }}>{option.label}</Text>
          </View>
        </Pressable>;
      })}</View>
      {dirty || saving ? <View style={{ alignSelf: "flex-start" }}>
        <Button label="Salvar interesses" disabled={!dirty || saving} loading={saving} onPress={() => void save()} />
      </View> : null}
    </> : !message ? <Text style={{ color: colors.muted }}>Carregando interesses…</Text> : (
      <Button label="Tentar novamente" variant="ghost" onPress={() => { setMessage(""); setRetry(value => value + 1); }} />
    )}
    {message ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>{message}</Text> : null}
  </View>;
}
