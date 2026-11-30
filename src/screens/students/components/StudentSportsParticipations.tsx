import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import { TextInput } from "../../../ui/KeyboardAwareFields";
import { getStudentParticipations, removeStudentRedePlan, setStudentParticipation, type SportParticipationKey, type StudentParticipation, type StudentParticipations } from "../../../api/student-participations";
import { CLASS_MODALITY_OPTIONS, getClassModalityLabel } from "../../../core/class-modality";
import type { ClassGroup, Student } from "../../../core/models";
import { getSessionIdentity } from "../../../auth/session";
import { getReadCacheGeneration } from "../../../db/client";
import { getProfileStudentEnrollments } from "../../../db/students";
import { AnchoredDropdown } from "../../../ui/AnchoredDropdown";
import { AnchoredDropdownOption } from "../../../ui/AnchoredDropdownOption";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { getClassAssignmentScheduleLabels } from "../../coordination/application/class-assignment-meta";
import { compactUiMetrics as metrics } from "../../../theme/tokens";
import { Button } from "../../../ui/Button";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { useAppTheme } from "../../../ui/app-theme";
import { useConfirmDialog } from "../../../ui/confirm-dialog";
import { useConfirmUndo } from "../../../ui/confirm-undo";
import { SportInterestChips } from "./SportInterestChips";

type Props = {
  organizationId: string;
  studentId: string;
  editable?: boolean;
  classes?: ClassGroup[];
  classId?: string;
  membershipStatus?: Student["membershipStatus"];
  onManageClasses?: () => void;
  showInterestEditor?: boolean;
};

export function StudentSportsParticipations(props: Props) {
  const { userId, generation } = getSessionIdentity();
  const cacheGeneration = getReadCacheGeneration();
  if (!userId || !props.organizationId || !props.studentId) return null;
  return <ScopedParticipations key={JSON.stringify([props.organizationId, props.studentId, userId, generation, cacheGeneration, props.editable])}
    {...props} userId={userId} generation={generation} cacheGeneration={cacheGeneration} />;
}

const titleFor = ({ modality, category }: SportParticipationKey) => [getClassModalityLabel(modality), category].filter(Boolean).join(" · ");
const sameText = (a: string, b: string) => a.localeCompare(b.trim(), "pt-BR", { sensitivity: "base" }) === 0;

type MenuAction = { label: string; onSelect: () => void };

function ParticipationMenu({ label, actions, disabled }: {
  label: string; actions: MenuAction[]; disabled: boolean;
}) {
  const { colors } = useAppTheme();
  const anchor = useRef<View>(null);
  const [layout, setLayout] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  return <>
    <View ref={anchor} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: !!layout }}
        disabled={disabled} onPress={() => {
          if (layout) setLayout(null);
          else anchor.current?.measureInWindow((x, y, width, height) => setLayout({ x, y, width, height }));
        }}
        style={{ width: metrics.touchTarget, minHeight: metrics.touchTarget, alignItems: "center", justifyContent: "center" }}>
        <GoAtletaIcon name="ellipsisHorizontal" size={metrics.iconSize} color={colors.muted} />
      </Pressable>
    </View>
    <AnchoredDropdown visible={!!layout} layout={layout} container={null} animationStyle={{ opacity: 1 }}
      zIndex={9800} maxHeight={160} nestedScrollEnabled density="menu" align="end" preferredWidth={190}
      interactiveRefs={[anchor]} onRequestClose={() => setLayout(null)}>
      {actions.map(action => (
        <AnchoredDropdownOption key={action.label} active={false} accessibilityLabel={action.label} disabled={disabled} density="compact"
          onPress={() => { setLayout(null); action.onSelect(); }}>
          <Text style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>{action.label}</Text>
        </AnchoredDropdownOption>
      ))}
    </AnchoredDropdown>
  </>;
}

function ParticipationAction({ label, onPress, accessibilityLabel = label, disabled }: {
  label: string; onPress: () => void; accessibilityLabel?: string; disabled: boolean;
}) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} onPress={onPress}
    suppressWebHoverFeedback disableWebPressScale style={{ minHeight: metrics.touchTarget, justifyContent: "center" }}>
    {(state) => <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600",
      textDecorationLine: "hovered" in state && state.hovered ? "underline" : "none" }}>{label}</Text>}
  </Pressable>;
}

function ScopedParticipations({ organizationId, studentId, editable, classes, classId, membershipStatus, onManageClasses, showInterestEditor, userId, generation, cacheGeneration }: Props & {
  userId: string; generation: number; cacheGeneration: number;
}) {
  const { colors } = useAppTheme();
  const [data, setData] = useState<StudentParticipations>();
  const [enrollments, setEnrollments] = useState<Awaited<ReturnType<typeof getProfileStudentEnrollments>>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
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
    setError("");
    try {
      const result = await getStudentParticipations(organizationId, studentId);
      if (current()) { setError(""); setData(result); }
    } catch {
      if (current()) { setData(undefined); setError("Não foi possível carregar as participações."); }
    }
  }, [current, organizationId, studentId]);
  useEffect(() => { void Promise.resolve().then(read); }, [read]);
  useEffect(() => {
    if (!classes?.length || membershipStatus === "inactive") return;
    let active = true;
    void getProfileStudentEnrollments(studentId, organizationId).then(rows => {
      if (active && current()) setEnrollments(rows);
    }, () => { if (active && current()) setEnrollments(undefined); });
    return () => { active = false; };
  }, [classes?.length, current, membershipStatus, organizationId, studentId]);
  const saveChange = async (write: () => Promise<unknown>) => {
    if (!editable || writing.current || !current()) return;
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      await write();
      if (!current()) return;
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
  const { confirm } = useConfirmDialog();
  const { confirm: confirmUndo } = useConfirmUndo();
  const field = (label: string, value: string, change: (text: string) => void, placeholder: string) => <View style={{ gap: metrics.smallGap }}>
    <Text style={caption}>{label}</Text>
    <View style={{ backgroundColor: colors.inputBg, minHeight: 50, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center" }}>
      <TextInput accessibilityLabel={label} value={value} onChangeText={change} editable={!busy} placeholder={placeholder}
        placeholderTextColor={colors.muted} maxLength={80} style={{ color: colors.text, borderRadius: 0 }} />
    </View>
  </View>;
  const alreadyActive = data?.participations.some(item => sameText(item.modality, modality) && sameText(item.category, category));
  const activeClasses = membershipStatus === "inactive" ? [] : (classes ?? []).filter(group =>
    group.organizationId === organizationId && enrollments && (
      enrollments.some(row => row.class_id === group.id && row.status === "active") ||
      (group.id === classId && !enrollments.some(row => row.class_id === group.id))
    ));
  const categoryKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "");
  const card = { borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: metrics.smallGap };
  const unlinkPlan = (plan: string) => confirmUndo({
      title: "Desvincular plano?",
      message: `Desvincular ${plan} também retira as participações que dependem apenas desse plano.`,
      confirmLabel: "Desvincular",
      cancelLabel: "Cancelar",
      undoMessage: "Desvinculando plano…",
      onOptimistic: () => { if (current()) setBusy(true); },
      onUndo: () => { if (current()) setBusy(false); },
      onConfirm: () => saveChange(() => removeStudentRedePlan(organizationId, studentId, plan)),
  });
  const teamsFor = (item: StudentParticipation) => activeClasses.filter(group => sameText(group.modality, item.modality) &&
    (item.category ? [group.name, group.ageBand].some(label => categoryKey(label) === categoryKey(item.category)) :
      data?.participations.filter(candidate => sameText(candidate.modality, item.modality)).length === 1));
  const unmatchedClasses = activeClasses.filter(group =>
    !data?.participations.some(item => teamsFor(item).includes(group)));
  const scheduleFor = (group: ClassGroup) => {
    const { daysLabel, timeLabel } = getClassAssignmentScheduleLabels(group);
    return [group.name, group.unit, daysLabel, timeLabel === "Horário não informado" ? "Horário a definir" : timeLabel]
      .filter(Boolean).join(" · ");
  };
  const renderParticipation = (item: StudentParticipation, plan?: string) => {
    const teams = teamsFor(item);
    return <View key={JSON.stringify([item.modality, item.category])} style={{ paddingVertical: metrics.smallGap }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap }}>
        <View style={{ flex: 1, minWidth: 0, gap: metrics.smallGap }}>
          <Text style={heading}>{titleFor(item)}</Text>
          {teams.length ? teams.map(group => <Text key={group.id} style={caption}>{scheduleFor(group)}</Text>) :
            <Text style={caption}>Horário a definir</Text>}
        </View>
        {editable ? <ParticipationMenu label={`Ações da participação ${titleFor(item)}`} disabled={busy}
          actions={plan ? [{ label: "Desvincular plano", onSelect: () => unlinkPlan(plan) }] : [{ label: "Retirar participação", onSelect: () => void confirm({
            title: "Retirar participação?",
            message: item.plans.length
              ? `Você vai retirar apenas ${titleFor(item)}. O plano da Rede continua vinculado.`
              : `Você vai retirar ${titleFor(item)} da ficha do atleta.`,
            confirmLabel: "Retirar participação",
            cancelLabel: "Cancelar",
            tone: "danger",
            onConfirm: async () => { await apply(item, item.source === "manual" && !item.plans.length ? "automatic" : "exclude"); },
          }) }]} /> : null}
      </View>
      {editable && item.source === "manual" && item.plans.length > 0 && <ParticipationAction label="Voltar a seguir o plano" disabled={busy} onPress={() => void apply(item, "automatic")} />}
    </View>;
  };

  const standalone = data?.participations.filter(item => !item.plans.some(plan => data.plans.includes(plan))) ?? [];
  return <View style={{ backgroundColor: editable ? "transparent" : colors.card, borderRadius: 14, borderWidth: editable ? 0 : 1,
    borderColor: colors.border, padding: editable ? 0 : 12, gap: metrics.gap }}>
    {showInterestEditor ? <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 12 }}>
      <SportInterestChips organizationId={organizationId} studentId={studentId}
        priorityModalities={activeClasses.map(group => group.modality)} />
    </View> : null}
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: metrics.smallGap }}>
      <Text accessibilityRole="header" style={{ ...heading, fontSize: metrics.titleFontSize }}>
        {onManageClasses ? "Modalidades e turmas" : "Modalidades e equipes"}
      </Text>
      {onManageClasses ? <ParticipationAction label="Gerenciar turma" accessibilityLabel="Gerenciar turma do atleta" disabled={busy} onPress={onManageClasses} /> : null}
    </View>
    {error ? <Text accessibilityRole="alert" style={{ ...caption, color: colors.dangerText }}>{error}</Text> : null}
    {!data ? error ? <ParticipationAction label="Tentar novamente" disabled={busy} onPress={() => void read()} /> : <Text style={caption}>Carregando participações...</Text> : <>
      {data.plans.map(plan => {
        const items = data.participations.filter(item => item.plans.includes(plan));
        return <View key={plan} style={card}>
          {items.length === 1 ? renderParticipation(items[0], plan) : <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap }}>
              <Text style={{ ...heading, flex: 1, minWidth: 0 }}>{plan}</Text>
              {editable ? <ParticipationMenu label={`Ações do plano ${plan}`} actions={[{ label: "Desvincular plano", onSelect: () => unlinkPlan(plan) }]} disabled={busy} /> : null}
            </View>
            {items.length ? items.map(item => renderParticipation(item)) : <Text style={caption}>Nenhuma participação ativa neste plano.</Text>}
          </>}
          <Text style={caption}>Plano da Rede</Text>
        </View>;
      })}
      {standalone.length ? <View style={card}>
        <Text style={heading}>Participações avulsas</Text>
        {standalone.map(item => renderParticipation(item))}
      </View> : null}
      {!data.plans.length && !standalone.length && !unmatchedClasses.length && <Text style={caption}>Nenhuma participação registrada.</Text>}
      {editable && data.excluded.map(item => <View key={JSON.stringify(item)} style={{ gap: metrics.smallGap }}>
        <Text style={caption}>{titleFor(item)} · Retirada pela coordenação</Text>
        {<ParticipationAction label="Voltar a seguir o plano" disabled={busy} accessibilityLabel={"Voltar a seguir o plano para " + titleFor(item)} onPress={() => void apply(item, "automatic")} />}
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
        {<ParticipationAction label="Cancelar inclusão" disabled={busy} onPress={() => setAdding(false)} />}
      </View> : <View style={{ alignItems: "center" }}>
        {<ParticipationAction label="Adicionar participação" disabled={busy} onPress={() => setAdding(true)} />}
      </View>)}
    </>}
    {onManageClasses && unmatchedClasses.length ? <View style={card}>
      <Text style={heading}>Outras turmas atuais</Text>
      {unmatchedClasses.map(group => <View key={group.id} style={{ gap: metrics.smallGap }}>
        <Text style={heading}>{getClassModalityLabel(group.modality)}</Text>
        <Text style={caption}>{scheduleFor(group)}</Text>
      </View>)}
    </View> : null}
  </View>;
}
