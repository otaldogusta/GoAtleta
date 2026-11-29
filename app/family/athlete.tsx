// perf-check: ignore-render -- route only; the athlete profile owns rendering.
// perf-check: ignore-measure -- route uses hydrated session and relationship.
import { useIsFocused, useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../src/auth/auth";
import { useRole } from "../../src/auth/role";
import { PageBreadcrumbHeader } from "../../src/components/ui/PageBreadcrumbHeader";
import { ResponsivePage } from "../../src/components/ui/ResponsivePage";
import { FamilyAthleteEditor } from "../../src/screens/family/FamilyAthleteEditor";
import { FamilyEmptyState } from "../../src/screens/family/FamilyUi";
import { useAppTheme } from "../../src/ui/app-theme";

export default function FamilyAthleteRoute() {
  const router = useRouter();
  const focused = useIsFocused();
  const { colors } = useAppTheme();
  const { session, loading: authLoading } = useAuth();
  const { role, selectedFamilyStudent, loading, refresh } = useRole();
  const onClose = () => router.navigate("/family/profile");

  if (!focused) return null;
  const relationship = selectedFamilyStudent?.relationshipType === "guardian" && selectedFamilyStudent.canViewProfile
    ? selectedFamilyStudent : null;
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.background }}>
      {session && role === "family" && relationship ? (
        <FamilyAthleteEditor key={`${session.user.id}:${relationship.organizationId}:${relationship.relationshipId}:${relationship.studentId}`}
          relationship={relationship} onClose={onClose} onSaved={() => { void refresh({ silent: true }); }} />
      ) : (
        <ResponsivePage>
          <PageBreadcrumbHeader title="Perfil do atleta" breadcrumbs={[]} onBack={onClose} backLabel="Voltar" />
          <View style={{ marginTop: 12 }}>
            {authLoading || loading ? <ActivityIndicator accessibilityLabel="Carregando perfil" color={colors.successText} /> :
              <FamilyEmptyState icon="profile" title="Perfil indisponível" description="Selecione um vínculo de responsável com acesso ao perfil do atleta." />}
          </View>
        </ResponsivePage>
      )}
    </SafeAreaView>
  );
}
