import { View } from "react-native";
import { OperationalText as Text } from "../../ui/OperationalText";

import { useRole } from "../../auth/role";
import { markRender } from "../../observability/perf";
import { compactUiMetrics as metrics, spacing } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";
import { FamilyAgendaCalendar } from "./FamilyAgendaCalendar";
import { FamilyScreenShell } from "./FamilyScreenShell";
import { FamilyStudentSwitcher } from "./FamilyStudentSwitcher";
import { FamilyButton, FamilyEmptyState, FamilySurface } from "./FamilyUi";
import { useFamilyOverview } from "./useFamilyOverview";

export function FamilyAgendaScreen() {
  markRender("screen.familyAgenda.render.root");
  const { colors } = useAppTheme();
  const layout = useResponsiveLayout("dashboard");
  const padding = layout.density.cardPadding;
  const { selectedFamilyStudent } = useRole();
  const { overview, loading, failed, refresh } = useFamilyOverview();
  const agendaRestricted = !selectedFamilyStudent?.canViewAgenda || overview?.canViewSchedule === false;
  const attendance = overview?.attendance;

  return (
    <FamilyScreenShell
      title="Agenda"
      variant="content"
      headerContext={selectedFamilyStudent ? <FamilyStudentSwitcher compact /> : null}
      refreshing={loading}
      onRefresh={selectedFamilyStudent?.canViewAgenda ? refresh : undefined}
    >
      <View style={{ width: "100%", maxWidth: 440, alignSelf: "center", gap: spacing.md }}>
        {!selectedFamilyStudent ? (
          <FamilyEmptyState
            padding={padding}
            icon="agenda"
            title="Sem atleta selecionado"
            description="Selecione um vínculo familiar para consultar a agenda."
          />
        ) : agendaRestricted ? (
          <FamilyEmptyState
            padding={padding}
            icon="lock"
            title="Agenda restrita"
            description="A instituição ainda não liberou a agenda para este vínculo."
          />
        ) : failed && !overview ? (
          <FamilyEmptyState
            padding={padding}
            icon="warningCircle"
            title="Agenda indisponível"
            description="Não foi possível carregar a programação agora."
            action={<FamilyButton label="Tentar novamente" loading={loading} loadingLabel="Atualizando agenda…" onPress={() => void refresh()} />}
          />
        ) : loading && !overview ? (
          <FamilyEmptyState
            padding={padding}
            icon="calendar"
            title="Carregando agenda"
            description="Aguarde um instante."
          />
        ) : (
          <>
            {failed ? (
              <FamilyEmptyState
                padding={padding}
                icon="warningCircle"
                title="Agenda desatualizada"
                description="A atualização falhou. Você está vendo a última agenda carregada para este vínculo."
                action={<FamilyButton label="Tentar novamente" loading={loading} loadingLabel="Atualizando agenda…" onPress={() => void refresh()} />}
              />
            ) : null}
            {overview?.canViewSchedule ? (
              <FamilyAgendaCalendar key={selectedFamilyStudent.relationshipId} items={overview.nextSchedule}
                organizationName={overview.organizationName} />
            ) : null}
            {selectedFamilyStudent.canViewAttendance && overview?.canViewAttendance ? (
              <FamilySurface title="Frequência" padding={padding}>
                <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>
                  {!attendance?.available
                    ? "Frequência indisponível para este vínculo."
                    : attendance.total > 0
                      ? `${attendance.present} presença(s) em ${attendance.total} registro(s).`
                      : "Nenhuma presença registrada até agora."}
                </Text>
              </FamilySurface>
            ) : null}
          </>
        )}
      </View>
    </FamilyScreenShell>
  );
}
