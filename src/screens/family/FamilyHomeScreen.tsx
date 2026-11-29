import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { OperationalText as Text } from "../../ui/OperationalText";

import { useAuth } from "../../auth/auth";
import { useRole } from "../../auth/role";
import { markRender } from "../../observability/perf";
import { compactUiMetrics as metrics, radius, spacing } from "../../theme/tokens";
import { ListEmptyState } from "../../ui/ListEmptyState";
import { Pressable } from "../../ui/Pressable";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";
import { HomeShortcutSearch, type HomeSearchShortcut } from "../home/components/HomeShortcutSearch";
import { formatAthleteHomeDate } from "../student/AthleteHomeScheduleUi";
import { studentHighlighted } from "../student/StudentUi";
import { FamilyHomeSchedule, FamilyHomeShortcut } from "./FamilyHomeSchedule";
import { FamilyScreenShell } from "./FamilyScreenShell";
import { FamilyStudentSwitcher } from "./FamilyStudentSwitcher";
import { FamilyButton } from "./FamilyUi";
import { useFamilyOverview } from "./useFamilyOverview";

const familySearchShortcuts: readonly HomeSearchShortcut[] = [
  { id: "agenda", section: "Áreas do app", title: "Agenda", keywords: "treinos aulas atividades", href: "/family/agenda" },
  { id: "payments", section: "Áreas do app", title: "Pagamentos", keywords: "financeiro mensalidades cobranças", href: "/family/payments" },
  { id: "profile", section: "Áreas do app", title: "Perfil", keywords: "conta configurações vínculos", href: "/family/profile" },
];

export function FamilyHomeScreen() {
  markRender("screen.familyHome.render.root");
  const router = useRouter();
  const { colors } = useAppTheme();
  const layout = useResponsiveLayout("dashboard");
  const { session } = useAuth();
  const { role, selectedFamilyStudent } = useRole();
  const { overview, loading, failed, refresh } = useFamilyOverview();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const canShowAgenda = selectedFamilyStudent?.canViewAgenda && overview?.canViewSchedule;
  const attendance = selectedFamilyStudent?.canViewAttendance && overview?.canViewAttendance ? overview.attendance : undefined;
  const displayName = session?.user.user_metadata?.full_name;
  const firstName = typeof displayName === "string" ? displayName.trim().split(/\s+/)[0] : "";
  const openProfile = () => router.push("/family/profile");
  const shortcuts = (
    <>
      {selectedFamilyStudent?.canViewFinance ? (
        <FamilyHomeShortcut label="Pagamentos" icon="payments" onPress={() => router.push("/family/payments")} />
      ) : null}
      <FamilyHomeShortcut label="Vínculos familiares" icon="organization" onPress={openProfile} />
    </>
  );
  const searchShortcuts = familySearchShortcuts.filter(({ id }) => (
    id === "profile" ||
    (id === "agenda" && selectedFamilyStudent?.canViewAgenda && overview?.canViewSchedule !== false) ||
    (id === "payments" && selectedFamilyStudent?.canViewFinance)
  ));

  return (
    <FamilyScreenShell
      variant="content"
      title={firstName ? `Olá, ${firstName}` : "Olá"}
      subtitle={formatAthleteHomeDate(now)}
      headerContext={selectedFamilyStudent ? <FamilyStudentSwitcher compact /> : null}
      headerAction={role === "family" && session?.user.id ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.smallGap }}>
          <HomeShortcutSearch
            key={JSON.stringify([session.user.id, selectedFamilyStudent?.relationshipId])}
            triggerId="family-home-search-trigger"
            entries={searchShortcuts}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Abrir perfil" onPress={openProfile}
            suppressWebHoverFeedback disableWebPressScale style={state => ({
              width: metrics.touchTarget, height: metrics.touchTarget, alignItems: "center", justifyContent: "center",
              borderRadius: radius.full, backgroundColor: studentHighlighted(state) ? colors.secondaryBg : "transparent",
            })}
          >
            <View style={{ width: metrics.controlHeight, height: metrics.controlHeight, borderRadius: radius.full,
              borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
              <GoAtletaIcon name="personSolid" size={metrics.iconSize} color={colors.text} />
            </View>
          </Pressable>
        </View>
      ) : null}
      refreshing={loading}
      onRefresh={selectedFamilyStudent ? refresh : undefined}
    >
      {!selectedFamilyStudent ? (
        <ListEmptyState
          title="Nenhum atleta vinculado"
          description="Peça à instituição um convite para acompanhar o atleta."
        />
      ) : (
        <View style={{ gap: layout.density.pageGap }}>
          {failed ? (
            <View style={{ alignItems: overview ? "flex-start" : "center", gap: metrics.gap, paddingVertical: overview ? spacing.sm : spacing.xxl, paddingHorizontal: overview ? 0 : spacing.md }}>
              <GoAtletaIcon name="warningCircle" size={metrics.iconSize} color={colors.muted} />
              <Text accessibilityRole="alert" style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600", textAlign: overview ? "left" : "center" }}>
                {overview ? "Não foi possível atualizar" : "Não foi possível carregar o resumo"}
              </Text>
              <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize, lineHeight: metrics.metadataLineHeight, textAlign: overview ? "left" : "center", maxWidth: 280 }}>
                {overview ? "Os últimos dados deste atleta continuam visíveis." : "Tente novamente para ver as atividades e a frequência."}
              </Text>
              <View style={{ alignItems: "center" }}>
                <FamilyButton label="Tentar novamente" loading={loading} loadingLabel="Atualizando…" onPress={() => void refresh()} />
              </View>
            </View>
          ) : null}
          {loading && !overview && !failed ? (
            <View style={{ alignItems: "center", gap: metrics.gap, paddingVertical: spacing.xxl }}>
              <ActivityIndicator size="small" color={colors.muted} />
              <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Carregando resumo…</Text>
            </View>
          ) : null}
          {canShowAgenda && overview ? (
            <FamilyHomeSchedule key={selectedFamilyStudent.relationshipId}
              items={overview.nextSchedule} organizationName={selectedFamilyStudent.organizationName}
              now={now} onOpenAgenda={() => router.push("/family/agenda")}
            >
              {shortcuts}
            </FamilyHomeSchedule>
          ) : null}
          {attendance && attendance.available ? (
            <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.lg, gap: spacing.sm }}>
              <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600" }}>Frequência</Text>
              {attendance.total > 0 ? (
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: spacing.md }}>
                  <Text style={{ color: colors.text, fontSize: layout.density.pageTitleFontSize, lineHeight: layout.density.pageTitleLineHeight, fontWeight: "600" }}>
                    {attendance.attendanceRatePercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize, lineHeight: metrics.bodyLineHeight }}>
                    {attendance.present} {attendance.present === 1 ? "presença" : "presenças"} em {attendance.total} {attendance.total === 1 ? "registro" : "registros"}
                  </Text>
                </View>
              ) : (
                <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>A primeira chamada aparecerá aqui.</Text>
              )}
            </View>
          ) : null}
          {overview && !canShowAgenda && !(attendance && attendance.available) ? (
            <ListEmptyState title="Sem atividades para acompanhar" description="A instituição define as informações disponíveis para este vínculo." />
          ) : null}
          {overview && !canShowAgenda ? <View>{shortcuts}</View> : null}
        </View>
      )}
    </FamilyScreenShell>
  );
}
