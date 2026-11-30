import { markRender } from "../src/observability/perf";
// perf-check: ignore-measure -- form initialized from the role provider; submission is an explicit user action.
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, View } from "react-native";
import { ScrollView, TextInput } from "../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../src/ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";

import { useRole } from "../src/auth/role";
import { ScreenPageHeader } from "../src/components/ui/ScreenPageHeader";
import { createAbsenceNotice } from "../src/db/seed";
import { navigateBackOrReplace } from "../src/navigation/safe-router";
import { DateInput } from "../src/ui/DateInput";
import { AppShell } from "../src/ui/AppShell";
import { Pressable } from "../src/ui/Pressable";
import { useAppTheme } from "../src/ui/app-theme";
import { useResponsiveLayout } from "../src/ui/use-responsive-layout";

const reasons = ["Doença", "Compromisso", "Lesão", "Outro"];

const formatIsoDate = (value: Date) => {
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

function AbsenceReportScreenContent() {
  markRender("screen.absenceReport.render.root");
  const { colors } = useAppTheme();
  const responsiveLayout = useResponsiveLayout("dashboard");
  const { student } = useRole();
  const router = useRouter();
  const [date, setDate] = useState(formatIsoDate(new Date()));
  const [reason, setReason] = useState(reasons[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const canSubmit = useMemo(() => {
    return Boolean(student?.id && student?.classId && date && reason && !busy);
  }, [busy, date, reason, student?.classId, student?.id]);

  const submit = async () => {
    if (!student?.id || !student?.classId) return;
    if (!date) {
      Alert.alert("Informe a data do treino.");
      return;
    }
    setBusy(true);
    try {
      await createAbsenceNotice({
        studentId: student.id,
        classId: student.classId,
        date,
        reason,
        note: note.trim() || undefined,
        status: "pending",
      });
      Alert.alert("Aviso enviado", "O treinador recebeu seu aviso.");
      navigateBackOrReplace({ router, fallback: "/student/home" });
    } catch {
      Alert.alert("Não foi possível enviar o aviso.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenPageHeader
        title="Avisar ausência"
        onBack={() => navigateBackOrReplace({ router, fallback: "/student/home" })}
        contentStyle={{ width: "100%", maxWidth: responsiveLayout.maxContentWidth + responsiveLayout.gutter * 2, alignSelf: "center", paddingHorizontal: responsiveLayout.gutter }}
      />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ width: "100%", maxWidth: responsiveLayout.maxContentWidth + responsiveLayout.gutter * 2, alignSelf: "center", paddingHorizontal: responsiveLayout.gutter, paddingBottom: 16, paddingTop: 2, gap: 12 }}
      >
        <View
          style={{
            padding: 16,
            borderRadius: 16,
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.border,
            gap: 12,
          }}
        >
          <Text style={{ color: colors.muted, fontSize: 12 }}>Data do treino</Text>
          <DateInput value={date} onChange={setDate} />

          <Text style={{ color: colors.muted, fontSize: 12 }}>Motivo</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {reasons.map((item) => {
              const active = item === reason;
              return (
                <Pressable
                  key={item}
                  onPress={() => setReason(item)}
                  style={{
                    paddingVertical: 6,
                    paddingHorizontal: 10,
                    borderRadius: 999,
                    backgroundColor: active ? colors.primaryBg : colors.secondaryBg,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Text
                    style={{
                      color: active ? colors.primaryText : colors.text,
                      fontWeight: "700",
                      fontSize: 12,
                    }}
                  >
                    {item}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={{ color: colors.muted, fontSize: 12 }}>Mensagem (opcional)</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Explique rapidamente o motivo"
            placeholderTextColor={colors.placeholder}
            multiline
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              padding: 10,
              borderRadius: 12,
              backgroundColor: colors.inputBg,
              color: colors.inputText,
              minHeight: 90,
              textAlignVertical: "top",
            }}
          />

          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            style={{
              paddingVertical: 12,
              borderRadius: 12,
              backgroundColor: canSubmit ? colors.primaryBg : colors.primaryDisabledBg,
              alignItems: "center",
            }}
          >
            <Text style={{ color: colors.primaryText, fontWeight: "700" }}>
              Enviar aviso
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function AbsenceReportScreen() {
  return <AppShell role="student"><AbsenceReportScreenContent /></AppShell>;
}
