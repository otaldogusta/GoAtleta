import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { ScrollView, TextInput } from "../../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../src/ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    deleteEvent,
    EventSport,
    EventType,
    getEventById,
    setEventClasses,
    updateEvent,
} from "../../src/api/events";
import { useAuth } from "../../src/auth/auth";
import { useCopilotContext } from "../../src/copilot/CopilotProvider";
import { getClasses } from "../../src/db/seed";
import { navigateBackOrReplace } from "../../src/navigation/safe-router";
import { registerPendingEditsNavigation } from "../../src/navigation/pending-edits-navigation";
import { useTrainerRouteScope } from "../../src/navigation/use-trainer-route-scope";
import { markRender, measureAsync } from "../../src/observability/perf";
import { useOptionalOrganization } from "../../src/providers/organization-context";
import { validateTournamentRules } from "../../src/regulation/tournament-rule-check";
import { AnchoredDropdown } from "../../src/ui/AnchoredDropdown";
import { AnchoredDropdownOption } from "../../src/ui/AnchoredDropdownOption";
import { ModalSheet } from "../../src/ui/ModalSheet";
import { ScreenLoadingState } from "../../src/components/ui/ScreenLoadingState";
import { useAppTheme, type ThemeColors } from "../../src/ui/app-theme";
import { GoAtletaIcon } from "../../src/ui/icon-registry";
import type { ConfirmDialogOptions } from "../../src/ui/confirm-dialog";
import { useConfirmDialog } from "../../src/ui/confirm-dialog";
import { useConfirmUndo } from "../../src/ui/confirm-undo";
import { useModalCardStyle } from "../../src/ui/use-modal-card-style";
import { formatDateTimeInputPtBr, parseDateTimeInput } from "../../src/utils/date-time";
import { compactUiMetrics } from "../../src/theme/tokens";

const eventTypes: EventType[] = ["torneio", "amistoso", "treino", "reuniao", "outro"];
const sportTypes: EventSport[] = ["geral", "volei_quadra", "volei_praia", "futebol"];
const eventTypeLabel: Record<EventType, string> = {
  torneio: "Torneio",
  amistoso: "Amistoso",
  treino: "Treino",
  reuniao: "Reunião",
  outro: "Outro",
};
const sportTypeLabel: Record<EventSport, string> = {
  geral: "Geral",
  volei_quadra: "Vôlei de quadra",
  volei_praia: "Vôlei de praia",
  futebol: "Futebol",
};
type DropdownLayout = { x: number; y: number; width: number; height: number };
type DropdownPoint = { x: number; y: number };
type EventFormSnapshot = {
  title: string;
  description: string;
  eventType: EventType;
  sport: EventSport;
  startDateInput: string;
  startTimeInput: string;
  endDateInput: string;
  endTimeInput: string;
  locationLabel: string;
  classIds: string[];
};

const splitDateTimeInput = (value: string) => {
  const [datePart = "", timePart = ""] = value.trim().split(" ");
  return { datePart, timePart };
};

const toInputDate = (iso: string) => {
  const date = new Date(iso);
  return formatDateTimeInputPtBr(date);
};

const parseInputDate = (value: string) => {
  return parseDateTimeInput(value);
};

const formatRuleIssues = (messages: string[]) =>
  messages.map((message, index) => `${index + 1}. ${message}`).join("\n");

const confirmRuleWarnings = (
  confirmDialog: (options: ConfirmDialogOptions) => Promise<boolean>,
  messages: string[]
) =>
  confirmDialog({
    title: "Conferência de regulamento",
    message: `Há recomendações para este torneio:\n\n${formatRuleIssues(messages)}`,
    confirmLabel: "Continuar",
    cancelLabel: "Cancelar",
    tone: "default",
    onConfirm: async () => {},
  });

const buildSnapshot = (values: EventFormSnapshot) => {
  return JSON.stringify({
    ...values,
    title: values.title.trim(),
    description: values.description.trim(),
    locationLabel: values.locationLabel.trim(),
    classIds: [...values.classIds].sort(),
  });
};

const createEventDetailOptionStyles = (colors: ThemeColors) => StyleSheet.create({
  optionText: {
    color: colors.text,
    fontSize: compactUiMetrics.bodyFontSize,
    fontWeight: "700",
  },
  activeOptionText: {
    color: colors.primaryText,
    fontSize: compactUiMetrics.bodyFontSize,
    fontWeight: "700",
  },
});

export default function EventDetailsScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const scopedRoutes = useTrainerRouteScope();
  const params = useLocalSearchParams<{ id?: string }>();
  const eventId = params.id ?? "";
  markRender("screen.eventsDetail.render.root", { hasEventId: eventId ? 1 : 0 });
  const { width } = useWindowDimensions();
  const { colors } = useAppTheme();
  const optionStyles = useMemo(() => createEventDetailOptionStyles(colors), [colors]);
  const { confirm: confirmDialog } = useConfirmDialog();
  const { confirm: confirmUndo } = useConfirmUndo();
  const organization = useOptionalOrganization();
  const activeOrganization = organization?.activeOrganization ?? null;
  const organizationLoading = organization?.isLoading ?? false;
  const { session } = useAuth();
  const isAdmin = (activeOrganization?.role_level ?? 0) >= 50;
  const isRowLayout = width >= 560;
  const sheetCardStyle = useModalCardStyle({
    maxHeight: "90%",
    maxWidth: 840,
    gap: 12,
    padding: 14,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string; unitId: string }[]>([]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState<EventType>("treino");
  const [sport, setSport] = useState<EventSport>("geral");
  const [startDateInput, setStartDateInput] = useState("");
  const [startTimeInput, setStartTimeInput] = useState("");
  const [endDateInput, setEndDateInput] = useState("");
  const [endTimeInput, setEndTimeInput] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [classIds, setClassIds] = useState<string[]>([]);
  const [ruleSetId, setRuleSetId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showEventTypeDropdown, setShowEventTypeDropdown] = useState(false);
  const [showSportDropdown, setShowSportDropdown] = useState(false);
  const [eventTypeTriggerLayout, setEventTypeTriggerLayout] = useState<DropdownLayout | null>(null);
  const [sportTriggerLayout, setSportTriggerLayout] = useState<DropdownLayout | null>(null);
  const [dropdownContainer, setDropdownContainer] = useState<DropdownPoint | null>(null);
  const [initialSnapshot, setInitialSnapshot] = useState("");

  const modalBodyRef = useRef<View | null>(null);
  const eventTypeTriggerRef = useRef<View | null>(null);
  const sportTriggerRef = useRef<View | null>(null);

  const startLabel = useMemo(() => {
    const parsed = parseInputDate(`${startDateInput} ${startTimeInput}`);
    return parsed ? parsed.toLocaleString("pt-BR") : "-";
  }, [startDateInput, startTimeInput]);

  const currentSnapshot = useMemo(
    () =>
      buildSnapshot({
        title,
        description,
        eventType,
        sport,
        startDateInput,
        startTimeInput,
        endDateInput,
        endTimeInput,
        locationLabel,
        classIds,
      }),
    [
      classIds,
      description,
      endDateInput,
      endTimeInput,
      eventType,
      locationLabel,
      sport,
      startDateInput,
      startTimeInput,
      title,
    ]
  );
  const hasChanges = currentSnapshot !== initialSnapshot;
  const leaveScope = JSON.stringify([session?.user?.id, activeOrganization?.id, eventId]);
  const leaveEpochRef = useRef(0);
  const leavePendingRef = useRef(false);
  const leaveContextRef = useRef({
    isFocused,
    saving,
    isAdmin,
    hasChanges,
    currentSnapshot,
    initialSnapshot,
    scope: leaveScope,
  });
  useLayoutEffect(() => {
    leaveContextRef.current = {
      isFocused,
      saving,
      isAdmin,
      hasChanges,
      currentSnapshot,
      initialSnapshot,
      scope: leaveScope,
    };
  }, [currentSnapshot, hasChanges, initialSnapshot, isAdmin, isFocused, leaveScope, saving]);

  const requestLeave = useCallback(async (navigate: () => void) => {
    const context = leaveContextRef.current;
    const epoch = leaveEpochRef.current;
    if (!context.isFocused || context.saving || leavePendingRef.current) return;
    if (context.isAdmin && context.initialSnapshot && context.hasChanges) {
      leavePendingRef.current = true;
      try {
        const discard = await confirmDialog({
          title: "Sair sem salvar?",
          message: "Você tem alterações não salvas.",
          confirmLabel: "Descartar",
          cancelLabel: "Continuar editando",
          onConfirm: () => {},
        });
        const current = leaveContextRef.current;
        if (!discard || !current.isFocused || current.saving ||
          leaveEpochRef.current !== epoch || current.isAdmin !== context.isAdmin ||
          current.scope !== context.scope || current.currentSnapshot !== context.currentSnapshot ||
          current.initialSnapshot !== context.initialSnapshot) return;
        const original = JSON.parse(context.initialSnapshot) as EventFormSnapshot;
        setTitle(original.title);
        setDescription(original.description);
        setEventType(original.eventType);
        setSport(original.sport);
        setStartDateInput(original.startDateInput);
        setStartTimeInput(original.startTimeInput);
        setEndDateInput(original.endDateInput);
        setEndTimeInput(original.endTimeInput);
        setLocationLabel(original.locationLabel);
        setClassIds(original.classIds);
      } finally {
        leavePendingRef.current = false;
      }
    }
    setShowEventTypeDropdown(false);
    setShowSportDropdown(false);
    navigate();
  }, [confirmDialog]);

  useEffect(() => {
    leaveEpochRef.current += 1;
    if (Platform.OS !== "web" || !isFocused) return;
    const unregister = registerPendingEditsNavigation((navigate) => { void requestLeave(navigate); });
    return () => {
      leaveEpochRef.current += 1;
      unregister();
    };
  }, [isFocused, leaveScope, requestLeave]);

  useCopilotContext(
    useMemo(
      () => ({
        screen: "events_detail",
        title: title.trim() || "Detalhes do evento",
        subtitle: eventTypeLabel[eventType] ?? "Evento",
      }),
      [eventType, title]
    )
  );

  const loadData = useCallback(async () => {
    if (!activeOrganization?.id || !eventId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [event, classRows] = await measureAsync(
        "screen.eventsDetail.load.initial",
        () =>
          Promise.all([
            getEventById({ id: eventId, organizationId: activeOrganization.id, userId: session?.user?.id }),
            getClasses({ organizationId: activeOrganization.id }),
          ]),
        { screen: "eventsDetail", organizationId: activeOrganization.id, eventId }
      );
      if (!event) {
        setError("Evento não encontrado.");
        router.replace(scopedRoutes.events);
        return;
      }
      setClasses(classRows.map((item) => ({ id: item.id, name: item.name, unitId: item.unitId })));
      setTitle(event.title);
      setDescription(event.description);
      setEventType(event.eventType);
      setSport(event.sport);
      const startValue = splitDateTimeInput(toInputDate(event.startsAt));
      const endValue = splitDateTimeInput(toInputDate(event.endsAt));
      setStartDateInput(startValue.datePart);
      setStartTimeInput(startValue.timePart);
      setEndDateInput(endValue.datePart);
      setEndTimeInput(endValue.timePart);
      setLocationLabel(event.locationLabel || "");
      setClassIds(event.classIds);
      setRuleSetId(event.ruleSetId ?? null);
      setInitialSnapshot(
        buildSnapshot({
          title: event.title,
          description: event.description,
          eventType: event.eventType,
          sport: event.sport,
          startDateInput: startValue.datePart,
          startTimeInput: startValue.timePart,
          endDateInput: endValue.datePart,
          endTimeInput: endValue.timePart,
          locationLabel: event.locationLabel || "",
          classIds: event.classIds,
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar evento.");
    } finally {
      setLoading(false);
    }
  }, [activeOrganization, eventId, router, scopedRoutes.events, session]);

  useEffect(() => {
    if (!session) {
      router.replace("/login");
      return;
    }
  }, [router, session]);

  useEffect(() => {
    if (!eventId) {
      router.replace(scopedRoutes.events);
      return;
    }
  }, [eventId, router, scopedRoutes.events]);

  useEffect(() => {
    if (organizationLoading) return;
    if (activeOrganization?.id) return;
    router.replace(scopedRoutes.events);
  }, [activeOrganization?.id, organizationLoading, router, scopedRoutes.events]);

  useEffect(() => {
    Promise.resolve().then(() => {
      loadData();
    });
  }, [loadData]);

  const submitUpdate = async () => {
    if (!activeOrganization?.id || !isAdmin) return;
    if (!hasChanges) return;
    const startsAt = parseInputDate(`${startDateInput} ${startTimeInput}`);
    const endsAt = parseInputDate(`${endDateInput} ${endTimeInput}`);
    if (!startsAt || !endsAt || endsAt <= startsAt) {
      Alert.alert("Validação", "Datas inválidas. Use Data (DD/MM/AAAA) e Horário (HH:mm).");
      return;
    }
    setSaving(true);
    try {
      const linkedUnitId =
        classIds
          .map((classId) => classes.find((cls) => cls.id === classId)?.unitId ?? "")
          .find((value) => Boolean(value)) ?? null;
      const ruleCheck = await validateTournamentRules({
        organizationId: activeOrganization.id,
        eventType,
        eventSport: sport,
        startsAt,
        endsAt,
        locationLabel: locationLabel.trim(),
        linkedClassCount: classIds.length,
        unitId: linkedUnitId,
        existingRuleSetId: ruleSetId,
      });
      const errorIssues = ruleCheck.issues.filter((issue) => issue.severity === "error");
      if (errorIssues.length) {
        Alert.alert(
          "Regulamento",
          formatRuleIssues(errorIssues.map((issue) => issue.message))
        );
        return;
      }
      const warningIssues = ruleCheck.issues.filter((issue) => issue.severity === "warning");
      if (warningIssues.length) {
        const shouldContinue = await confirmRuleWarnings(
          confirmDialog,
          warningIssues.map((issue) => issue.message)
        );
        if (!shouldContinue) return;
      }
      const resolvedRuleSetId = eventType === "torneio" ? ruleCheck.ruleSetId : null;
      await updateEvent(eventId, {
        organizationId: activeOrganization.id,
        title: title.trim(),
        description: description.trim(),
        eventType,
        sport,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        unitId: linkedUnitId,
        ruleSetId: resolvedRuleSetId,
        locationLabel: locationLabel.trim(),
      });
      await setEventClasses(eventId, activeOrganization.id, classIds);
      setRuleSetId(resolvedRuleSetId);
      const nav = router as unknown as { replace: (path: string) => void };
      nav.replace(scopedRoutes.events);
    } catch (err) {
      Alert.alert("Erro", err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!activeOrganization?.id || !isAdmin) return;
    const organizationId = activeOrganization.id;
    confirmUndo({
      title: "Excluir evento?",
      message: "Deseja realmente excluir este evento?",
      confirmLabel: "Excluir",
      cancelLabel: "Cancelar",
      undoLabel: "Desfazer",
      undoMessage: "Evento será excluído em {seconds}...",
      onOptimistic: () => {
        // Keep detail state until deletion is committed.
      },
      onConfirm: async () => {
        try {
          await deleteEvent(eventId, organizationId);
          router.replace(scopedRoutes.events);
        } catch (err) {
          Alert.alert("Erro", err instanceof Error ? err.message : "Falha ao excluir.");
        }
      },
      onUndo: async () => {
        // Nothing to restore locally on the detail screen.
      },
    });
  };

  const closeDetailDropdowns = () => {
    setShowEventTypeDropdown(false);
    setShowSportDropdown(false);
  };

  const openEventTypeDropdown = () => {
    if (!isAdmin) return;
    const next = !showEventTypeDropdown;
    closeDetailDropdowns();
    if (!next) return;
    requestAnimationFrame(() => {
      if (!eventTypeTriggerRef.current || !modalBodyRef.current) return;
      modalBodyRef.current.measureInWindow((containerX, containerY) => {
        setDropdownContainer({ x: containerX, y: containerY });
        eventTypeTriggerRef.current?.measureInWindow((x, y, widthValue, height) => {
          setEventTypeTriggerLayout({ x, y, width: widthValue, height });
          setShowEventTypeDropdown(true);
        });
      });
    });
  };

  const openSportDropdown = () => {
    if (!isAdmin) return;
    const next = !showSportDropdown;
    closeDetailDropdowns();
    if (!next) return;
    requestAnimationFrame(() => {
      if (!sportTriggerRef.current || !modalBodyRef.current) return;
      modalBodyRef.current.measureInWindow((containerX, containerY) => {
        setDropdownContainer({ x: containerX, y: containerY });
        sportTriggerRef.current?.measureInWindow((x, y, widthValue, height) => {
          setSportTriggerLayout({ x, y, width: widthValue, height });
          setShowSportDropdown(true);
        });
      });
    });
  };

  const closeDetails = () => {
    const navigate = () => {
      closeDetailDropdowns();
      navigateBackOrReplace({ router, fallback: scopedRoutes.events });
    };
    if (Platform.OS === "web") void requestLeave(navigate);
    else navigate();
  };

  useEffect(() => {
    Promise.resolve().then(() => {
      closeDetailDropdowns();
    });
  }, [width]);

  if (!session || !eventId || (organizationLoading && !activeOrganization?.id)) {
    return <SafeAreaView style={{ flex: 1, backgroundColor: "transparent" }} />;
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "transparent" }}>
      <ModalSheet
        visible={isFocused}
        onClose={closeDetails}
        cardStyle={[sheetCardStyle, { overflow: "hidden" }]}
        position="center"
      >
        <View ref={modalBodyRef} style={{ width: "100%", gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ gap: 2, flex: 1 }}>
            <Pressable
              onPress={closeDetails}
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <GoAtletaIcon name="chevronBack" size={compactUiMetrics.iconSize} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: "700" }}>Detalhes do evento</Text>
            </Pressable>
            <Text style={{ color: colors.muted, fontSize: 12, marginLeft: 26 }}>Início: {startLabel}</Text>
          </View>
        </View>

        <ScrollView style={{ width: "100%" }} contentContainerStyle={{ gap: 10 }} showsVerticalScrollIndicator={false}>
          {error ? <Text style={{ color: colors.dangerText }}>{error}</Text> : null}
          {loading ? (
            <ScreenLoadingState />
          ) : (
            <>
              <View style={{ flexDirection: isRowLayout ? "row" : "column", gap: 8 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Título</Text>
                  <TextInput value={title} onChangeText={setTitle} editable={isAdmin} placeholder="Título" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, color: colors.text, backgroundColor: colors.secondaryBg, paddingHorizontal: 10, paddingVertical: 9 }} />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Local</Text>
                  <TextInput value={locationLabel} onChangeText={setLocationLabel} editable={isAdmin} placeholder="Local" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, color: colors.text, backgroundColor: colors.secondaryBg, paddingHorizontal: 10, paddingVertical: 9 }} />
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Descrição</Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  editable={isAdmin}
                  placeholder="Descrição"
                  placeholderTextColor={colors.muted}
                  multiline
                  style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, color: colors.text, backgroundColor: colors.secondaryBg, paddingHorizontal: 10, paddingVertical: 9, minHeight: 72, textAlignVertical: "top" }}
                />
              </View>

              <View style={{ flexDirection: isRowLayout ? "row" : "column", gap: 8 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Data início</Text>
                  <TextInput value={startDateInput} onChangeText={setStartDateInput} editable={isAdmin} placeholder="DD/MM/AAAA" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, color: colors.text, backgroundColor: colors.secondaryBg, paddingHorizontal: 10, paddingVertical: 9 }} />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Horário início</Text>
                  <TextInput value={startTimeInput} onChangeText={setStartTimeInput} editable={isAdmin} placeholder="HH:mm" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, color: colors.text, backgroundColor: colors.secondaryBg, paddingHorizontal: 10, paddingVertical: 9 }} />
                </View>
              </View>

              <View style={{ flexDirection: isRowLayout ? "row" : "column", gap: 8 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Data fim</Text>
                  <TextInput value={endDateInput} onChangeText={setEndDateInput} editable={isAdmin} placeholder="DD/MM/AAAA" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, color: colors.text, backgroundColor: colors.secondaryBg, paddingHorizontal: 10, paddingVertical: 9 }} />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Horário fim</Text>
                  <TextInput value={endTimeInput} onChangeText={setEndTimeInput} editable={isAdmin} placeholder="HH:mm" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, color: colors.text, backgroundColor: colors.secondaryBg, paddingHorizontal: 10, paddingVertical: 9 }} />
                </View>
              </View>

              <View style={{ flexDirection: isRowLayout ? "row" : "column", gap: 8 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Categoria</Text>
                  <View ref={eventTypeTriggerRef}>
                    <Pressable
                      onPress={openEventTypeDropdown}
                      disabled={!isAdmin}
                      style={{
                        borderWidth: 1,
                        borderColor: colors.border,
                        borderRadius: 10,
                        backgroundColor: colors.secondaryBg,
                        paddingHorizontal: 10,
                        paddingVertical: 10,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        opacity: isAdmin ? 1 : 0.7,
                      }}
                    >
                      <Text style={{ color: colors.text, fontWeight: "700" }}>{eventTypeLabel[eventType]}</Text>
                      <GoAtletaIcon
                        name={showEventTypeDropdown ? "chevronUp" : "chevronDown"}
                        size={16}
                        color={colors.muted}
                      />
                    </Pressable>
                  </View>
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Esporte</Text>
                  <View ref={sportTriggerRef}>
                    <Pressable
                      onPress={openSportDropdown}
                      disabled={!isAdmin}
                      style={{
                        borderWidth: 1,
                        borderColor: colors.border,
                        borderRadius: 10,
                        backgroundColor: colors.secondaryBg,
                        paddingHorizontal: 10,
                        paddingVertical: 10,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        opacity: isAdmin ? 1 : 0.7,
                      }}
                    >
                      <Text style={{ color: colors.text, fontWeight: "700" }}>{sportTypeLabel[sport]}</Text>
                      <GoAtletaIcon
                        name={showSportDropdown ? "chevronUp" : "chevronDown"}
                        size={16}
                        color={colors.muted}
                      />
                    </Pressable>
                  </View>
                </View>
              </View>

              <Text style={{ color: colors.text, fontWeight: "700" }}>Turmas vinculadas</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {classes.map((cls) => {
                  const active = classIds.includes(cls.id);
                  return (
                    <Pressable
                      key={cls.id}
                      disabled={!isAdmin}
                      onPress={() =>
                        setClassIds((prev) =>
                          prev.includes(cls.id) ? prev.filter((id) => id !== cls.id) : [...prev, cls.id]
                        )
                      }
                      style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: active ? colors.primaryBg : colors.secondaryBg, opacity: isAdmin ? 1 : 0.7 }}
                    >
                      <Text style={{ color: active ? colors.primaryText : colors.text, fontWeight: "700" }}>{cls.name}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {isAdmin ? (
                <Pressable
                  onPress={submitUpdate}
                  disabled={saving || !hasChanges}
                  style={{
                    borderRadius: 10,
                    paddingVertical: 11,
                    alignItems: "center",
                    backgroundColor: saving || !hasChanges ? colors.primaryDisabledBg : colors.primaryBg,
                  }}
                >
                  <Text style={{ color: colors.primaryText, fontWeight: "800" }}>
                    {saving ? "Salvando..." : "Salvar alterações"}
                  </Text>
                </Pressable>
              ) : null}
              {isAdmin ? (
                <Pressable
                  onPress={handleDelete}
                  style={{
                    borderRadius: 12,
                    paddingVertical: 10,
                    alignItems: "center",
                    backgroundColor: colors.dangerSolidBg,
                  }}
                >
                  <Text style={{ color: colors.dangerSolidText, fontWeight: "700" }}>Excluir evento</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </ScrollView>

        <AnchoredDropdown
          visible={isFocused && showEventTypeDropdown}
          layout={eventTypeTriggerLayout}
          container={dropdownContainer}
          animationStyle={{ opacity: 1 }}
          zIndex={420}
          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeDetailDropdowns}
          scrollContentStyle={{ padding: 8, gap: 6 }}
      >
        {eventTypes.map((option) => {
          const active = eventType === option;
          return (
            <AnchoredDropdownOption
              key={option}
              active={active}
              onPress={() => {
                setEventType(option);
                setShowEventTypeDropdown(false);
              }}
            >
              <Text style={active ? optionStyles.activeOptionText : optionStyles.optionText}>
                {eventTypeLabel[option]}
              </Text>
            </AnchoredDropdownOption>
          );
        })}
      </AnchoredDropdown>

        <AnchoredDropdown
          visible={isFocused && showSportDropdown}
          layout={sportTriggerLayout}
          container={dropdownContainer}
          animationStyle={{ opacity: 1 }}
          zIndex={420}
          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeDetailDropdowns}
          scrollContentStyle={{ padding: 8, gap: 6 }}
      >
        {sportTypes.map((option) => {
          const active = sport === option;
          return (
            <AnchoredDropdownOption
              key={option}
              active={active}
              onPress={() => {
                setSport(option);
                setShowSportDropdown(false);
              }}
            >
              <Text style={active ? optionStyles.activeOptionText : optionStyles.optionText}>
                {sportTypeLabel[option]}
              </Text>
            </AnchoredDropdownOption>
          );
        })}
      </AnchoredDropdown>
        </View>
      </ModalSheet>
    </SafeAreaView>
  );
}
