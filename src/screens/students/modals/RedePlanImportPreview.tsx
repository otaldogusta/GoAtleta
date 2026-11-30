import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { ScrollView } from "../../../ui/KeyboardAwareFields";
import { reconcileRedePlans, type RedePlanDecision, type RedePlanRow } from "../../../api/rede-plan-import";
import { getClassModalityLabel } from "../../../core/class-modality";
import { Button } from "../../../ui/Button";
import { CompactSelect } from "../../../ui/CompactSelect";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { useAppTheme } from "../../../ui/app-theme";
import { SportPlanRuleEditor } from "../components/SportPlanRuleEditor";
import { formatClassAssignmentMeta } from "../../coordination/application/class-assignment-meta";

const reason: Record<RedePlanDecision["status"], string> = {
  ready: "Vincular plano", existing: "Plano já vinculado", identity: "Nenhuma ficha com este nome e nascimento.",
  incomplete: "Confira o nome e a data de nascimento da planilha.",
  ambiguous: "Mais de uma ficha tem este nome e nascimento.",
  inactive: "A ficha está inativa.", unmapped: "Defina as atividades deste plano.", missing_plan: "Linha sem plano escolhido.",
  duplicate: "O mesmo plano aparece mais de uma vez para este atleta.", plan_change: "Confira os planos na ficha do atleta antes de importar.",
};
type Filter = "ready" | "review" | "existing" | "classReview";
const classReviewMessages = {
  multiple_classes: "Mais de uma turma possível. A coordenação precisa conferir.",
  incompatible_class: "A turma configurada precisa de conferência.",
  missing_schedule: "A turma configurada está sem dias ou horário.",
  ended_enrollment: "A matrícula anterior foi encerrada. A coordenação precisa conferir.",
  manual_review: "Plano já vinculado. Confira a turma sugerida antes de matricular.",
};
function group(status: RedePlanDecision["status"]): Exclude<Filter, "classReview"> {
  return status === "ready" || status === "existing" ? status : "review";
}
const needsClassReview = (row: RedePlanDecision) => row.classAssignment?.status === "review" ||
  (row.status === "existing" && row.classAssignment?.status === "ready");

export function RedePlanImportPreview({ organizationId, rows, onApplied, setApplying }: {
  organizationId: string; rows: RedePlanRow[]; onApplied?: () => void; setApplying: (value: boolean) => void;
}) {
  const { colors } = useAppTheme();
  const [result, setResult] = useState<RedePlanDecision[] | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState<Filter>("ready");
  const [limit, setLimit] = useState(12);
  const [editPlan, setEditPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState<number | null>(null);
  const applying = useRef(false);
  const alive = useRef(true);
  const source = useMemo(() => new Map(rows.map(row => [row.row, row])), [rows]);
  const plans = useMemo(() => [...new Set(rows.map(r => r.plan).filter(Boolean))].sort((a,b) => a.localeCompare(b,"pt-BR")), [rows]);
  useEffect(() => {
    let current = true;
    alive.current = true;
    reconcileRedePlans(organizationId, rows).then(value => {
      if (!current) return;
      setResult(value);
      setFilter(value.some(r => r.status === "ready") ? "ready" : value.some(needsClassReview) ? "classReview"
        : value.some(r => group(r.status) === "review") ? "review" : "existing");
      setLimit(12);
    }).catch(() => { if (current) setError("Não foi possível conferir os planos desta instituição."); });
    return () => { current = false; alive.current = false; };
  }, [organizationId, rows, revision]);

  const refresh = () => {
    setResult(null);
    setError("");
    setRevision(value => value + 1);
  };
  const ready = result?.filter(d => d.status === "ready").length ?? 0;
  const enrollmentsReady = result?.filter(d => d.status === "ready" && d.classAssignment?.status === "ready").length ?? 0;
  const classesToReview = result?.filter(needsClassReview).length ?? 0;
  const review = result?.filter(d => group(d.status) === "review").length ?? 0;
  const visible = result?.filter(d => filter === "classReview" ? needsClassReview(d) : group(d.status) === filter) ?? [];
  const apply = async () => {
    if (applying.current || !result || !ready) return;
    applying.current = true;
    setBusy(true);
    setApplying(true);
    try {
      await reconcileRedePlans(organizationId, rows, result);
      if (!alive.current) return;
      setApplied(ready);
      refresh();
      onApplied?.();
    } catch (err) {
      if (!alive.current) return;
      setResult(null);
      setError(String(err).includes("PLAN_PREVIEW_CHANGED") ? "Os dados mudaram. Confira a prévia novamente." : "Não foi possível confirmar. Atualize a conferência para consultar os vínculos.");
    } finally {
      applying.current = false;
      if (alive.current) { setBusy(false); setApplying(false); }
    }
  };
  return <View style={{ flexShrink: 1, gap: 8 }}>
    <ScrollView nestedScrollEnabled contentContainerStyle={{ gap: 10, paddingVertical: 6 }}>
      {applied !== null && <Text accessibilityLiveRegion="polite" style={{ color: colors.successText }}>
        {applied === 1 ? "1 vínculo de plano confirmado." : `${applied} vínculos de plano confirmados.`}
      </Text>}
      {plans.length > 0 && <CompactSelect label="Configurar regra" value={editPlan} disabled={busy}
        options={[{ value: "", label: "Escolher plano" }, ...plans.map(plan => ({ value: plan, label: plan }))]}
        onChange={setEditPlan} />}
      {!!editPlan && <SportPlanRuleEditor organizationId={organizationId} plan={editPlan}
        onSaved={() => { setEditPlan(""); refresh(); }} />}
      {!!error && <><Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text>
        <Button variant="outline" label="Atualizar conferência" onPress={refresh} /></>}
      {!result && !error && <Text style={{ color: colors.muted }}>Conferindo atletas e planos…</Text>}
      {result && <>
        {ready > 0 && enrollmentsReady > 0 ? (
          <Text style={{ color: colors.text }}>{enrollmentsReady === 1 ? "1 vínculo também inclui matrícula na turma indicada." : `${enrollmentsReady} vínculos também incluem matrícula nas turmas indicadas.`}</Text>
        ) : null}
        {classesToReview > 0 ? (
          <Text style={{ color: colors.muted }}>{classesToReview === 1 ? "1 matrícula precisa de conferência." : `${classesToReview} matrículas precisam de conferência.`}</Text>
        ) : null}
        <CompactSelect label="Exibir" value={filter} options={[
          { value: "ready", label: `Prontos para vincular (${ready})` },
          { value: "review", label: `Precisam de revisão (${review})` },
          { value: "classReview", label: `Turmas a conferir (${classesToReview})` },
          { value: "existing", label: `Já vinculados (${result.length - review - ready})` },
        ]} onChange={value => { setFilter(value as Filter); setLimit(12); }} />
        {visible.slice(0,limit).map(row => {
          const athlete = source.get(row.row);
          const assignment = row.classAssignment;
          const schedule = assignment?.classId ? formatClassAssignmentMeta({
            unit: assignment.unit ?? "", daysOfWeek: assignment.days,
            startTime: assignment.startTime, endTime: assignment.endTime,
          }) : "";
          return <View key={row.row} style={{ gap: 2, paddingVertical: 5, borderBottomWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>{athlete?.name || `Registro ${row.row}`}</Text>
            <Text style={{ color: colors.muted }}>{[athlete?.plan, reason[row.status]].filter(Boolean).join(" · ")}</Text>
            {row.activities.length > 0 && <Text style={{ color: colors.text }}>Regra do plano · {row.activities.map(a =>
              [getClassModalityLabel(a.modality), a.category].filter(Boolean).join(" / ")).join(" · ")}</Text>}
            {assignment ? <Text style={{ color: colors.muted }}>
              {assignment.status === "ready" ? (row.status === "existing"
                ? `Turma sugerida para conferência: ${assignment.className ?? "turma configurada"}`
                : `Matricular em ${assignment.className ?? "turma configurada"}`)
                : assignment.status === "existing" ? `Matrícula ativa em ${assignment.className ?? "turma configurada"}`
                : assignment.status === "review" ? [assignment.className, assignment.reason ? classReviewMessages[assignment.reason] : "Turma a conferir pela coordenação."].filter(Boolean).join(" · ")
                : "Turma ainda sem configuração."}
            </Text> : null}
            {schedule ? <Text style={{ color: colors.muted }}>{schedule}</Text> : null}
          </View>;
        })}
        {visible.length > limit && <Button variant="outline" label="Mostrar mais" onPress={() => setLimit(value => value + 20)} />}
      </>}
    </ScrollView>
    {ready > 0 && !editPlan && <Button label={enrollmentsReady ? "Confirmar planos e matrículas indicadas" : ready === 1 ? "Confirmar 1 vínculo de plano" : `Confirmar ${ready} vínculos de plano`} onPress={() => void apply()} loading={busy} disabled={busy} />}
  </View>;
}
