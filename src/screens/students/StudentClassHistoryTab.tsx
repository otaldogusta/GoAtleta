import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { getSessionIdentity } from "../../auth/session";
import { getReadCacheGeneration } from "../../db/client";
import type { OrgClass } from "../../api/members";
import type { ClassGroup, Student } from "../../core/models";
import { canonicalizeUnitLabel } from "../../core/unit-label";
import { getOwnStudentClassHistory, getProfileStudentEnrollments } from "../../db/students";
import { compactUiMetrics as metrics } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { formatClassAssignmentMeta } from "../coordination/application/class-assignment-meta";

type Props = {
  student: Pick<Student, "id" | "classId" | "membershipStatus">;
  organizationId: string;
  classes: ClassGroup[];
  ownProfile?: boolean;
  currentOnly?: boolean;
  onManage?: () => void;
};

type Section = { current: OrgClass[]; previous: OrgClass[] };

async function loadHistory({ student, organizationId, classes, ownProfile }: Props): Promise<Section> {
  const visible = new Map(classes.filter(c => c.organizationId === organizationId).map(c => [c.id, c]));
  const sections: Section = { current: [], previous: [] };
  if (ownProfile) {
    const rows = await getOwnStudentClassHistory(student.id, organizationId);
    for (const row of rows) {
      const section = row.status === "active" ? sections.current : row.status === "inactive" ? sections.previous : null;
      section?.push(visible.get(row.class_id) ?? { id: row.class_id, name: row.class_name, unit: canonicalizeUnitLabel(row.unit) });
    }
  } else {
    const rows = await getProfileStudentEnrollments(student.id, organizationId);
    const statusByClass = new Map(rows.map(row => [row.class_id, row.status]));
    if (student.classId && !statusByClass.has(student.classId) && student.membershipStatus !== "inactive") {
      statusByClass.set(student.classId, "active");
    }
    for (const [id, status] of statusByClass) {
      const group = visible.get(id);
      if (!group) continue;
      if (status === "inactive") sections.previous.push(group);
      if (status === "active" && student.membershipStatus !== "inactive") sections.current.push(group);
    }
  }
  const byName = (left: OrgClass, right: OrgClass) => left.name.localeCompare(right.name, "pt-BR", { numeric: true });
  sections.current.sort(byName);
  sections.previous.sort(byName);
  return sections;
}

export function StudentClassHistoryTab({ student, organizationId, classes, ownProfile, currentOnly, onManage }: Props) {
  const { colors } = useAppTheme();
  const { id, classId, membershipStatus } = student;
  const [attempt, setAttempt] = useState(0);
  const { userId, generation } = getSessionIdentity();
  const cacheGeneration = getReadCacheGeneration();
  const scope = useMemo(() => ({
    userId, generation, cacheGeneration, organizationId, id, classId, membershipStatus, classes, ownProfile, attempt,
  }), [userId, generation, cacheGeneration, organizationId, id, classId, membershipStatus, classes, ownProfile, attempt]);
  const [read, setRead] = useState<{ scope: typeof scope; sections: Section | null }>();
  useEffect(() => {
    if (!scope.userId) return;
    let active = true;
    const publish = (sections: Section | null) => {
      const identity = getSessionIdentity();
      if (active && identity.userId === scope.userId && identity.generation === scope.generation &&
        getReadCacheGeneration() === scope.cacheGeneration) setRead({ scope, sections });
    };
    loadHistory({ student: { id: scope.id, classId: scope.classId, membershipStatus: scope.membershipStatus },
      organizationId: scope.organizationId, classes: scope.classes, ownProfile: scope.ownProfile })
      .then(publish, () => publish(null));
    return () => { active = false; };
  }, [scope]);

  const card = { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: metrics.gap };
  const caption = { color: colors.muted, fontSize: metrics.metadataFontSize };
  if (read?.scope !== scope) return <View style={card}><Text style={caption}>Carregando turmas...</Text></View>;
  if (!read.sections) return <View style={card}>
    <Text style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>Não foi possível carregar as turmas.</Text>
    <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={{ minHeight: metrics.touchTarget, justifyContent: "center" }}>
      <Text style={{ color: colors.text }}>Tentar novamente</Text>
    </Pressable>
  </View>;
  const section = (period: keyof Section, groups: OrgClass[]) => {
    const previous = period === "previous";
    const title = previous ? "Turmas anteriores" : "Turmas atuais";
    const empty = previous ? "Nenhuma turma anterior." : "Sem turma";
    return <View style={card}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: metrics.gap }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: ownProfile ? metrics.bodyFontSize : metrics.titleFontSize, fontWeight: "700" }}>{title}</Text>
        {!previous && onManage ? <Pressable accessibilityRole="button" accessibilityLabel="Gerenciar turma do atleta" onPress={onManage} suppressWebHoverFeedback style={{ minHeight: metrics.touchTarget, justifyContent: "center", paddingHorizontal: metrics.gap }}>
          <Text style={{ color: colors.text, fontSize: metrics.metadataFontSize }}>Gerenciar turma</Text>
        </Pressable> : null}
      </View>
      {groups.length ? groups.map(group => {
        const meta = previous ? group.unit : formatClassAssignmentMeta(group);
        return <View key={group.id} style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap, paddingVertical: metrics.smallGap }}>
          <View style={{ width: metrics.controlHeight, height: metrics.controlHeight, borderRadius: 10, backgroundColor: colors.secondaryBg, alignItems: "center", justifyContent: "center" }}>
            <GoAtletaIcon name="classes" size={metrics.iconSize} color={colors.muted} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: metrics.smallGap }}>
            <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600" }}>{group.name}</Text>
            {meta ? <Text style={caption}>{meta}</Text> : null}
          </View>
        </View>;
      }) : <Text style={caption}>{empty}</Text>}
    </View>;
  };
  return <View style={{ gap: metrics.gap }}>
    {section("current", read.sections.current)}
    {!currentOnly && section("previous", read.sections.previous)}
  </View>;
}
