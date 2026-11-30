import { useLocalSearchParams } from "expo-router";
// perf-check: ignore-inline-row-style - lista curta de exercicios do piloto; componente dedicado fica para consolidacao apos teste real.
import { useCallback, useEffect,  useState } from "react";
import { Alert, Linking, View } from "react-native";
import { ScrollView, TextInput } from "../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../src/ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";

import { useRole } from "../src/auth/role";
import type { Student } from "../src/core/models";
import {
  buildConsultationProgressSummary,
  createWorkoutExecutionLog,
  findNextStudentWorkout,
  getWorkoutAttentionSignal,
} from "../src/core/consultation";
import {
  assertConsultationContext,
  saveWorkoutExecutionLog,
  type ConsultationPersistenceStatus,
  type ConsultationLocalState,
} from "../src/db/consultation";
import { useConsultationScreenContext, useConsultationScreenIdentity, type ConsultationStudentScope } from "../src/hooks/use-consultation-screen-context";
import { notifyConsultationEvent } from "../src/notifications/consultationNotifications";
import { markRender, measureAsync } from "../src/observability/perf";
import { compactUiMetrics, radius } from "../src/theme/tokens";
import { useAppTheme } from "../src/ui/app-theme";
import { Pressable } from "../src/ui/Pressable";
import { SyncStatusBadge } from "../src/ui/SyncStatusBadge";
import { GoAtletaIcon } from "../src/ui/icon-registry";
import { useResponsiveLayout } from "../src/ui/use-responsive-layout";
import { StudentAction, studentHighlighted } from "../src/screens/student/StudentUi";

const scaleValues = Array.from({ length: 11 }, (_, index) => index);

const exerciseCell = (value: string | number | undefined) =>
  value === undefined || value === "" ? "-" : String(value);

const normalizeMediaUrl = (url: string) => {
  const trimmed = url.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const createWorkoutExecutionLogId = (workoutId: string) =>
  `log_${workoutId}_${Date.now()}`;

function ScalePicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const { colors } = useAppTheme();

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.text, fontWeight: "900" }}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: compactUiMetrics.smallGap }}>
        {scaleValues.map((item) => {
          const active = item === value;
          return (
            <Pressable
              key={`${label}-${item}`}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${item}`}
              accessibilityState={{ selected: active }}
              aria-pressed={active}
              onPress={() => onChange(item)}
              suppressWebHoverFeedback disableWebPressScale
              style={{ width: compactUiMetrics.touchTarget, height: compactUiMetrics.touchTarget, alignItems: "center", justifyContent: "center" }}>
              {state => <View pointerEvents="none" style={{ width: compactUiMetrics.controlHeight, height: compactUiMetrics.controlHeight, borderRadius: radius.full, alignItems: "center", justifyContent: "center",
                backgroundColor: active ? colors.successBg : studentHighlighted(state) ? colors.secondaryBg : "transparent",
                borderWidth: 1, borderColor: active ? colors.successBorder : studentHighlighted(state) ? colors.borderStrong : colors.border, opacity: state.pressed ? 0.9 : 1 }}>
                <Text style={{ color: active ? colors.successText : colors.text, fontWeight: "700", fontSize: compactUiMetrics.bodyFontSize, lineHeight: compactUiMetrics.bodyLineHeight }}>{item}</Text>
              </View>}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export default function StudentConsultationScreen() {
  const { key, organizationId } = useConsultationScreenIdentity();
  const { student } = useRole();
  const params = useLocalSearchParams<{ devStudentEmail?: string; devStudentId?: string }>();
  const devPreview = __DEV__ && Boolean(params.devStudentId || params.devStudentEmail);
  const studentScope = !devPreview && student?.id && student.organizationId
    ? { studentId: student.id, organizationId: student.organizationId }
    : undefined;
  return <ScopedStudentConsultationScreen
    key={`${key}:${student?.id ?? ""}:${student?.organizationId ?? ""}:${params.devStudentId ?? ""}:${params.devStudentEmail ?? ""}`}
    organizationId={studentScope?.organizationId ?? organizationId}
    studentScope={studentScope}
  />;
}

function ScopedStudentConsultationScreen({ organizationId, studentScope }: { organizationId: string; studentScope?: ConsultationStudentScope }) {
  markRender("screen.studentConsultation.render.root");
  const responsiveLayout = useResponsiveLayout();
  const { load, getContext, isCurrent, isActive } = useConsultationScreenContext(organizationId, studentScope);
  const { colors } = useAppTheme();
  const { student } = useRole();
  const params = useLocalSearchParams<{
    devStudentEmail?: string | string[];
    devStudentId?: string | string[];
  }>();
  const [state, setState] = useState<ConsultationLocalState>({
    profiles: [],
    workouts: [],
    executionLogs: [],
  });
  const [devStudent, setDevStudent] = useState<Student | null>(null);
  const [loading, setLoading] = useState(true);
  const [started, setStarted] = useState(false);
  const [pse, setPse] = useState(5);
  const [pain, setPain] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [doneWorkoutId, setDoneWorkoutId] = useState("");
  const [errorNotice, setErrorNotice] = useState("");
  const [persistenceStatus, setPersistenceStatus] = useState<ConsultationPersistenceStatus>(
    { mode: "unavailable", reason: "missing_organization", message: "Carregando consultoria." }
  );

  const devStudentId = Array.isArray(params.devStudentId)
    ? params.devStudentId[0]
    : params.devStudentId;
  const devStudentEmail = Array.isArray(params.devStudentEmail)
    ? params.devStudentEmail[0]
    : params.devStudentEmail;
  const requestedStudent = __DEV__ && devStudent ? devStudent : student;
  const activeStudent = requestedStudent?.organizationId === organizationId ? requestedStudent : null;
  const shouldLoadDevStudent = __DEV__ && Boolean(devStudentId || devStudentEmail);

  const reload = useCallback(async () => {
    if (!isActive()) return;
    setLoading(true);
    try {
      const result = await measureAsync(
        "screen.studentConsultation.load.localState",
        () => load(shouldLoadDevStudent)
      );
      if (!result) return;
      const { snapshot, students: studentItems } = result;
      if (shouldLoadDevStudent) {
        const normalizedEmail = devStudentEmail?.trim().toLocaleLowerCase("pt-BR") ?? "";
        const matchedStudent =
          studentItems.find((item) => item.id === devStudentId) ??
          studentItems.find(
            (item) => item.loginEmail?.trim().toLocaleLowerCase("pt-BR") === normalizedEmail
          ) ??
          null;
        setDevStudent(matchedStudent);
      } else {
        setDevStudent(null);
      }
      setState(snapshot);
      setPersistenceStatus(snapshot.persistenceStatus);
      setErrorNotice("");
      setLoading(false);
    } catch {
      if (!isActive()) return;
      setState({ profiles: [], workouts: [], executionLogs: [] });
      setDevStudent(null);
      setPersistenceStatus({ mode: "unavailable", reason: "auth", message: "Consultoria indisponível." });
      setErrorNotice("Não foi possível carregar a consultoria. Confira seu acesso e tente novamente.");
      setLoading(false);
    }
  }, [devStudentEmail, devStudentId, isActive, load, shouldLoadDevStudent]);

  useEffect(() => {
    Promise.resolve().then(() => {
      void reload();
    });
  }, [devStudentEmail, devStudentId, reload]);

  const workout = (() => {
    if (!activeStudent?.id) return null;
    return findNextStudentWorkout(state.workouts, activeStudent.id);
  })();

  const profile = state.profiles.find((item) => item.studentId === activeStudent?.id);
  const latestLog = state.executionLogs.find((item) => item.workoutId === doneWorkoutId);
  const attention = latestLog ? getWorkoutAttentionSignal(latestLog) : null;
  const progressSummary = (() =>
      activeStudent?.id
        ? buildConsultationProgressSummary({
            studentId: activeStudent.id,
            workouts: state.workouts,
            executionLogs: state.executionLogs,
          })
        : null)();
  const currentAttention =
    pain >= 7
      ? { tone: "danger" as const, label: "Dor alta", description: "Interrompa se a dor estiver forte e avise o profissional." }
      : pain >= 4 || pse >= 8
        ? { tone: "warning" as const, label: "Pede atenção", description: "Informe como foi para o profissional ajustar o próximo treino." }
        : null;

  const submit = async () => {
    if (!workout) return;
    const context = getContext();
    if (!context) {
      if (isActive()) setErrorNotice("Carregue a consultoria novamente antes de enviar.");
      return;
    }
    const notificationGuard = async () => {
      if (!isCurrent(context)) throw new Error("Contexto da consultoria alterado.");
      await assertConsultationContext(context);
      if (!isCurrent(context)) throw new Error("Contexto da consultoria alterado.");
    };
    const log = createWorkoutExecutionLog({
      id: createWorkoutExecutionLogId(workout.id),
      workout,
      completedAt: new Date().toISOString(),
      perceivedExertion: pse,
      painLevel: pain,
      studentFeedback: feedback,
    });
    try {
      const status = await saveWorkoutExecutionLog(log, context);
      if (!isCurrent(context)) return;
      if (status.mode === "unavailable") throw new Error("Consultoria indisponível.");
      if (status.mode === "supabase") await notifyConsultationEvent({
        event: "consultation_workout_completed",
        studentId: log.studentId,
        studentName: activeStudent?.name,
        workoutId: log.workoutId,
        executionLogId: log.id,
        organizationId: context.organizationId,
        classId: activeStudent?.classId,
      }, notificationGuard);
      if (!isCurrent(context)) return;
      if (status.mode === "supabase" && (log.painLevel ?? 0) >= 7) {
        await notifyConsultationEvent({
          event: "consultation_high_pain_reported",
          studentId: log.studentId,
          studentName: activeStudent?.name,
          workoutId: log.workoutId,
          executionLogId: log.id,
          organizationId: context.organizationId,
          classId: activeStudent?.classId,
        }, notificationGuard);
      }
      if (!isCurrent(context)) return;
      setErrorNotice("");
      setPersistenceStatus(status);
      setDoneWorkoutId(workout.id);
      setStarted(false);
      setFeedback("");
      await reload();
    } catch {
      if (!isActive()) return;
      setDoneWorkoutId("");
      setPersistenceStatus({ mode: "unavailable", reason: "auth", message: "Consultoria indisponível." });
      setErrorNotice("Não foi possível enviar o feedback. Confira seu acesso e tente novamente.");
    }
  };

  const openExerciseMedia = async (url: string) => {
    const normalized = normalizeMediaUrl(url);
    if (!normalized) return;
    try {
      const canOpen = await Linking.canOpenURL(normalized);
      if (!canOpen) {
        Alert.alert("Link indisponível", "Não foi possível abrir a demonstração deste exercício.");
        return;
      }
      await Linking.openURL(normalized);
    } catch {
      Alert.alert("Link indisponível", "Não foi possível abrir a demonstração deste exercício.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ width: "100%", maxWidth: Math.min(responsiveLayout.maxContentWidth, 960) + responsiveLayout.gutter * 2, alignSelf: "center", padding: responsiveLayout.gutter, gap: responsiveLayout.density.pageGap, paddingBottom: 32 }}>
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.text, fontSize: responsiveLayout.density.pageTitleFontSize, lineHeight: responsiveLayout.density.pageTitleLineHeight, fontWeight: "900" }}>
            Treino de hoje
          </Text>
          <Text style={{ color: colors.muted }}>
            Siga o treino publicado e envie como foi para o professor.
          </Text>
          <SyncStatusBadge
            status={persistenceStatus.mode === "supabase" ? "synced" : persistenceStatus.mode === "local" ? "saved_local" : errorNotice ? "error" : "pending"}
            message={
              __DEV__ && devStudent
                ? `Modo teste: ${devStudent.name}`
                : persistenceStatus.mode === "supabase"
                  ? "Servidor sincronizado"
                  : persistenceStatus.mode === "local" ? "Salvo localmente" : persistenceStatus.message
            }
            size="sm"
          />
        </View>

        {errorNotice ? (
          <View style={{ padding: 12, borderRadius: radius.card, backgroundColor: colors.dangerBg }}>
            <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontWeight: "800" }}>{errorNotice}</Text>
            <StudentAction label="Tentar novamente" onPress={() => { void reload(); }} />
          </View>
        ) : null}

        <View style={{ padding: 12, borderRadius: radius.card, backgroundColor: colors.warningBg, borderWidth: 1, borderColor: colors.warningBorder }}>
          <Text style={{ color: colors.warningText, fontWeight: "800", lineHeight: 18 }}>
            Interrompa o exercício se sentir dor forte, tontura ou mal-estar e avise o profissional.
          </Text>
        </View>

        {loading ? (
          <Text style={{ color: colors.muted }}>Carregando...</Text>
        ) : errorNotice && !workout ? null : !workout ? (
          <View style={{ gap: 8, padding: responsiveLayout.density.cardPadding, borderRadius: radius.card, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
            <GoAtletaIcon name="success" size={compactUiMetrics.iconSize} color={colors.successText} />
            <Text style={{ color: colors.text, fontWeight: "900" }}>Nenhum treino publicado para hoje.</Text>
            <Text style={{ color: colors.muted }}>
              Quando o profissional publicar seu treino, ele aparecerá aqui.
            </Text>
          </View>
        ) : (
          <>
            <View style={{ gap: 8, padding: responsiveLayout.density.cardPadding, borderRadius: radius.card, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ color: colors.text, fontSize: compactUiMetrics.titleFontSize, lineHeight: compactUiMetrics.titleLineHeight, fontWeight: "900" }}>
                {workout.title}
              </Text>
              <Text style={{ color: colors.muted }}>
                {workout.dayLabel} · {workout.estimatedDurationMin} min
              </Text>
              <Text style={{ color: colors.text, lineHeight: 20 }}>{workout.objective}</Text>
              {profile ? (
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  Ambiente: {profile.environment} · {profile.trainingDaysPerWeek}x por semana
                </Text>
              ) : null}
            </View>

            <View style={{ gap: 8, padding: responsiveLayout.density.cardPadding, borderRadius: radius.card, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ color: colors.text, fontWeight: "900" }}>Exercícios</Text>
              <View
                style={{
                  flexDirection: "row",
                  gap: 8,
                  paddingBottom: 6,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}
              >
                <Text style={{ color: colors.muted, flex: 1.6, fontSize: 11, fontWeight: "900" }}>Atividade</Text>
                <Text style={{ color: colors.muted, flex: 0.7, fontSize: 11, fontWeight: "900", textAlign: "center" }}>Séries</Text>
                <Text style={{ color: colors.muted, flex: 0.9, fontSize: 11, fontWeight: "900", textAlign: "center" }}>Repet.</Text>
                <Text style={{ color: colors.muted, flex: 0.8, fontSize: 11, fontWeight: "900", textAlign: "center" }}>Interv.</Text>
              </View>
              {workout.exercises.map((exercise) => (
                <View key={exercise.id} style={{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                    <Text style={{ color: colors.text, flex: 1.6, minWidth: 0, flexShrink: 1, fontSize: compactUiMetrics.bodyFontSize, lineHeight: compactUiMetrics.bodyLineHeight, fontWeight: "900" }}>{exercise.name}</Text>
                    <Text style={{ color: colors.text, flex: 0.7, fontSize: 12, fontWeight: "800", textAlign: "center" }}>
                      {exerciseCell(exercise.sets)}
                    </Text>
                    <Text style={{ color: colors.text, flex: 0.9, fontSize: 12, fontWeight: "800", textAlign: "center" }}>
                      {exerciseCell(exercise.reps ?? (exercise.durationSec ? `${exercise.durationSec}s` : undefined))}
                    </Text>
                    <Text style={{ color: colors.text, flex: 0.8, fontSize: 12, fontWeight: "800", textAlign: "center" }}>
                      {exerciseCell(exercise.restSec ? `${exercise.restSec}s` : undefined)}
                    </Text>
                  </View>
                  {started && exercise.instructions ? (
                    <Text style={{ color: colors.text, fontSize: 12, marginTop: 4 }}>
                      Obs.: {exercise.instructions}
                    </Text>
                  ) : null}
                  {exercise.mediaUrl ? (
                    <StudentAction label="Ver demonstração" onPress={() => { void openExerciseMedia(exercise.mediaUrl ?? ""); }} />
                  ) : null}
                </View>
              ))}
              <StudentAction label={started ? "Ocultar instruções" : "Iniciar treino"} primary onPress={() => setStarted((current) => !current)} />
            </View>

            <View style={{ gap: compactUiMetrics.gap, padding: responsiveLayout.density.cardPadding, borderRadius: radius.card, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ color: colors.text, fontSize: compactUiMetrics.titleFontSize, lineHeight: compactUiMetrics.titleLineHeight, fontWeight: "900" }}>
                Como foi o treino?
              </Text>
              <ScalePicker label="Esforço percebido" value={pse} onChange={setPse} />
              <ScalePicker label="Sentiu dor?" value={pain} onChange={setPain} />
              {currentAttention ? (
                <View
                  style={{
                    padding: 10,
                    borderRadius: radius.internal,
                    backgroundColor: currentAttention.tone === "danger" ? colors.dangerBg : colors.warningBg,
                    borderWidth: 1,
                    borderColor: currentAttention.tone === "danger" ? colors.dangerBorder : colors.warningBorder,
                  }}
                >
                  <Text
                    style={{
                      color: currentAttention.tone === "danger" ? colors.dangerText : colors.warningText,
                      fontWeight: "900",
                    }}
                  >
                    {currentAttention.label}
                  </Text>
                  <Text style={{ color: colors.text, fontSize: 12, marginTop: 3 }}>
                    {currentAttention.description}
                  </Text>
                </View>
              ) : null}
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.text, fontWeight: "900" }}>
                  Alguma observação para o professor?
                </Text>
                <TextInput
                  value={feedback}
                  onChangeText={setFeedback}
                  multiline
                  placeholder="Ex.: senti dificuldade no último exercício."
                  placeholderTextColor={colors.placeholder}
                  style={{
                    minHeight: 86,
                    borderRadius: radius.internal,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.inputBg,
                    color: colors.inputText,
                    padding: 12,
                    textAlignVertical: "top",
                  }}
                />
              </View>
              <StudentAction label="Concluir treino e enviar feedback" primary disabled={!started} onPress={submit} />
              {!started ? (
                <Text style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, lineHeight: compactUiMetrics.metadataLineHeight }}>
                  Toque em “Iniciar treino” antes de concluir.
                </Text>
              ) : null}
            </View>
          </>
        )}

        {attention ? (
          <View style={{ padding: 12, borderRadius: radius.card, backgroundColor: attention.tone === "danger" ? colors.dangerBg : attention.tone === "warning" ? colors.warningBg : colors.successBg }}>
            <Text style={{ color: attention.tone === "danger" ? colors.dangerText : attention.tone === "warning" ? colors.warningText : colors.successText, fontWeight: "900" }}>
              {persistenceStatus.mode === "supabase" ? "Feedback enviado" : "Feedback salvo neste dispositivo"} · {attention.label}
            </Text>
            <Text style={{ color: colors.text, marginTop: 4 }}>{attention.description}</Text>
            {persistenceStatus.mode === "local" ? (
              <Text style={{ color: colors.muted, marginTop: 4, fontSize: 12 }}>
                {persistenceStatus.message}
              </Text>
            ) : null}
          </View>
        ) : null}

        {progressSummary ? (
          <View style={{ gap: 8, padding: responsiveLayout.density.cardPadding, borderRadius: radius.card, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.text, fontSize: compactUiMetrics.titleFontSize, lineHeight: compactUiMetrics.titleLineHeight, fontWeight: "900" }}>Seu histórico</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              {progressSummary.workoutsCompleted} treino(s) concluído(s) · adesão {progressSummary.adherencePercent}%
            </Text>
            {progressSummary.attentionFlags.includes("initial_history") ? (
              <Text style={{ color: colors.muted, lineHeight: 20 }}>
                Ainda há poucos treinos para apontar tendência. Continue enviando seu feedback.
              </Text>
            ) : (
              <Text style={{ color: colors.text, lineHeight: 20 }}>
                PSE médio {progressSummary.averageRpe ?? "-"} · Dor média {progressSummary.averagePain ?? "-"}
              </Text>
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
