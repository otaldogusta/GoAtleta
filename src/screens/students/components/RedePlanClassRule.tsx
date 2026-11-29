import { useEffect, useState } from "react";
import { View } from "react-native";
import { getRedePlanClassIds, setRedePlanClassIds, type SportParticipationKey } from "../../../api/student-participations";
import type { ClassGroup } from "../../../core/models";
import { getClasses } from "../../../db/classes";
import { Button } from "../../../ui/Button";
import { CompactSelect } from "../../../ui/CompactSelect";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { useAppTheme } from "../../../ui/app-theme";
import { formatClassAssignmentMeta } from "../../coordination/application/class-assignment-meta";

export function RedePlanClassRule({ organizationId, plan, activities, onSaved }: {
  organizationId: string;
  plan: string;
  activities: SportParticipationKey[];
  onSaved: () => void;
}) {
  const { colors } = useAppTheme();
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [original, setOriginal] = useState<string[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setOriginal(undefined);
    setError("");
    void Promise.all([getClasses({ organizationId }), getRedePlanClassIds(organizationId, plan)]).then(([groups, ids]) => {
      if (!active) return;
      setClasses(groups.filter(group => group.organizationId === organizationId));
      setOriginal([...ids].sort());
      setSelected([...ids].sort());
    }, () => { if (active) setError("Não foi possível carregar as turmas do plano."); });
    return () => { active = false; };
  }, [organizationId, plan, attempt]);

  const eligible = classes.filter(group => activities.some(activity => activity.modality === group.modality) &&
    group.daysOfWeek?.length && group.startTime && group.endTime && !selected.includes(group.id));
  const describe = (group: ClassGroup) => [group.name, formatClassAssignmentMeta(group)].filter(Boolean).join(" · ");
  async function save() {
    if (!original || busy) return;
    setBusy(true);
    setError("");
    try {
      await setRedePlanClassIds(organizationId, plan, selected, original);
      onSaved();
    } catch {
      setError("Não foi possível salvar. Recarregue as turmas para conferir a regra atual.");
    } finally {
      setBusy(false);
    }
  }
  return <View style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: "700" }}>Turmas do plano</Text>
    {error ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text> : null}
    {error && <Button label="Recarregar turmas" variant="outline" disabled={busy} onPress={() => setAttempt(value => value + 1)} />}
    {!original && !error ? <Text style={{ color: colors.muted }}>Carregando turmas…</Text> : null}
    {original && <>
      {selected.map(id => {
        const group = classes.find(candidate => candidate.id === id);
        return <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text }}>{group ? describe(group) : "Turma indisponível"}</Text>
          <Button label="Remover turma" variant="ghost" disabled={busy} onPress={() => setSelected(current => current.filter(value => value !== id))} />
        </View>;
      })}
      <CompactSelect label="Adicionar turma" value="" disabled={busy || !eligible.length}
        options={[{ value: "", label: eligible.length ? "Escolher turma e horário" : "Nenhuma turma compatível disponível" },
          ...eligible.map(group => ({ value: group.id, label: describe(group) }))]}
        onChange={id => { if (id) setSelected(current => [...current, id].sort()); }} />
      <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>
        {selected.length > 1 ? "Mais de uma turma possível. A coordenação confere a matrícula."
          : selected.length === 1 ? "A turma pode ser vinculada automaticamente nas próximas importações."
          : "Sem turma configurada. A importação vincula somente o plano."}
      </Text>
      <Button label="Salvar turmas do plano" disabled={selected.join("|") === original.join("|")} loading={busy} onPress={() => void save()} />
    </>}
  </View>;
}
