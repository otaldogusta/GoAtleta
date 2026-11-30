import { compactUiMetrics } from "../../../theme/tokens";
import { buildAttendanceExportDetailSheets } from "../application/attendance-export-groups";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { ScrollView, TextInput } from "../../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../../ui/OperationalText";

import { listHolidayMakeups } from "../../../api/holiday-makeups";
import { getMyMemberPermissions } from "../../../api/members";
import type { ClassStaffAssignment } from "../../../api/class-responsibles";
import type { ClassGroup } from "../../../core/models";
import {
  formatOrganizationDateTime,
  getOrganizationMonthToDatePeriod,
  resolveOrganizationTimeZone,
} from "../../../core/organization-timezone";
import {
  getAttendanceExportRecords,
  getAttendancePdfScheduleInputs,
  getAttendanceExportStudents,
  type AttendanceExportStudent,
} from "../../../db/students";
import { exportPdf } from "../../../pdf/export-pdf";
import {
  applyAttendancePdfNames,
  attendanceSummaryHtml,
  type AttendanceSummaryPdfData,
} from "../../../pdf/templates/attendance-summary";
import { CompactSelect } from "../../../ui/CompactSelect";
import { DateInput } from "../../../ui/DateInput";
import { ModalSheet } from "../../../ui/ModalSheet";
import { Pressable } from "../../../ui/Pressable";
import { UnderlineTabs } from "../../../ui/UnderlineTabs";
import { useAppTheme } from "../../../ui/app-theme";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { useSaveToast } from "../../../ui/save-toast";
import { exportWorkbookXlsx } from "../../../utils/export-xlsx";
import {
  buildAttendanceExportData,
  buildAttendanceExportFileParts,
  type AttendanceExportMembershipFilter,
  type AttendanceExportStatusFilter,
} from "../application/attendance-export";

type Props = {
  visible: boolean;
  onClose: () => void;
  classes: ClassGroup[];
  classStaffAssignments: ClassStaffAssignment[];
  organizationId: string | null;
  organizationName: string;
  organizationTimeZone?: string | null;
  allowed: boolean;
  isOrgAdmin: boolean;
};

type SelectorOption = { value: string; label: string };

const EXPORT_TABS = [
  { value: "filtros", label: "Filtros", id: "attendance-export-tab-filtros", panelId: "attendance-export-panel-filtros" },
  { value: "configuracoes", label: "Configurações", id: "attendance-export-tab-configuracoes", panelId: "attendance-export-panel-configuracoes" },
] as const;

const NO_ATTENDANCE_MESSAGE = "Nenhuma chamada encontrada para o período e filtros selecionados.";
const NO_REPORTS_PERMISSION_MESSAGE = "Seu acesso a relatórios não permite exportar chamadas.";

const addOneDay = (isoDate: string) => {
  const [year, month, day] = isoDate.split("-").map(Number);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
  return nextDate.toISOString().slice(0, 10);
};

const formatDate = (isoDate: string) => isoDate.split("-").reverse().join("/");

function ExportSelect(props: {
  label: string;
  value: string;
  options: readonly SelectorOption[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 180, minWidth: 0, gap: compactUiMetrics.smallGap }}>
      <CompactSelect {...props} variant="field" />
    </View>
  );
}

function PdfNameField({ label, value, fallback, onChange }: {
  label: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
}) {
  const { colors, mode } = useAppTheme();
  return (
    <View style={{ gap: compactUiMetrics.smallGap }}>
      <Text style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, fontWeight: "700" }}>{label}</Text>
      <View style={{ justifyContent: "center", minHeight: compactUiMetrics.modalFieldHeight, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: mode === "dark" ? "#121c30" : colors.inputBg }}>
        <TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
          placeholder={fallback} placeholderTextColor={colors.placeholder}
          style={{ color: colors.inputText, borderRadius: 0, fontSize: compactUiMetrics.bodyFontSize, padding: 0, minHeight: compactUiMetrics.modalFieldHeight - 2 }} />
      </View>
    </View>
  );
}

export function AttendanceExportModal({
  visible,
  onClose,
  classes,
  classStaffAssignments,
  organizationId,
  organizationName,
  organizationTimeZone,
  allowed,
  isOrgAdmin,
}: Props) {
  const { colors } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const resolvedTimeZone = useMemo(
    () => resolveOrganizationTimeZone(organizationTimeZone),
    [organizationTimeZone],
  );
  const initialPeriod = useMemo(
    () => getOrganizationMonthToDatePeriod(new Date(), resolvedTimeZone),
    [resolvedTimeZone],
  );
  const [startDate, setStartDate] = useState(initialPeriod.start);
  const [endDate, setEndDate] = useState(initialPeriod.end);
  const [professorId, setProfessorId] = useState("all");
  const [unit, setUnit] = useState("all");
  const [classId, setClassId] = useState("all");
  const [studentId, setStudentId] = useState("all");
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceExportStatusFilter>("all");
  const [membershipStatus, setMembershipStatus] = useState<AttendanceExportMembershipFilter>("all");
  const [availableStudents, setAvailableStudents] = useState<AttendanceExportStudent[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [workingFormat, setWorkingFormat] = useState<"pdf" | "xlsx" | null>(null);
  const [tab, setTab] = useState<"filtros" | "configuracoes">("filtros");
  const [institutionName, setInstitutionName] = useState(organizationName);
  const [classNamesById, setClassNamesById] = useState<Record<string, string>>({});
  const [unitNamesByClassId, setUnitNamesByClassId] = useState<Record<string, string>>({});
  const [editingClassId, setEditingClassId] = useState("");
  const current = useRef(false);
  useLayoutEffect(() => {
    current.current = visible && allowed;
    return () => { current.current = false; };
  }, [allowed, visible]);

  const professorAssignments = useMemo(
    () => classStaffAssignments.filter((assignment) => assignment.staffRole !== "intern"),
    [classStaffAssignments],
  );
  const professorOptions = useMemo<SelectorOption[]>(() => {
    const namesByUserId = new Map<string, string>();
    professorAssignments.forEach((assignment) => {
      if (!namesByUserId.has(assignment.userId)) {
        namesByUserId.set(
          assignment.userId,
          assignment.displayName?.trim() || "Professor sem nome",
        );
      }
    });
    return [
      { value: "all", label: "Todos os professores" },
      ...Array.from(namesByUserId, ([value, label]) => ({ value, label }))
        .sort((left, right) => left.label.localeCompare(right.label, "pt-BR")),
    ];
  }, [professorAssignments]);
  const effectiveProfessorId = professorOptions.some((option) => option.value === professorId)
    ? professorId
    : "all";
  const professorScopedClassIds = useMemo(() => {
    if (effectiveProfessorId === "all") return null;
    return new Set(
      professorAssignments
        .filter((assignment) => assignment.userId === effectiveProfessorId)
        .map((assignment) => assignment.classId),
    );
  }, [effectiveProfessorId, professorAssignments]);
  const professorScopedClasses = useMemo(
    () => classes.filter((item) => !professorScopedClassIds || professorScopedClassIds.has(item.id)),
    [classes, professorScopedClassIds],
  );
  const unitOptions = useMemo<SelectorOption[]>(
    () => [
      { value: "all", label: "Todas as unidades" },
      ...Array.from(new Set(professorScopedClasses.map((item) => item.unit).filter(Boolean)))
        .sort((left, right) => left.localeCompare(right, "pt-BR"))
        .map((value) => ({ value, label: value })),
    ],
    [professorScopedClasses]
  );
  const scopedClasses = useMemo(
    () => professorScopedClasses.filter((item) => unit === "all" || item.unit === unit),
    [professorScopedClasses, unit]
  );
  const classOptions = useMemo<SelectorOption[]>(
    () => [
      { value: "all", label: "Todas as turmas" },
      ...scopedClasses
        .slice()
        .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"))
        .map((item) => ({ value: item.id, label: item.name })),
    ],
    [scopedClasses]
  );
  const studentOptions = useMemo<SelectorOption[]>(
    () => [
      { value: "all", label: "Todos os atletas" },
      ...availableStudents
        .slice()
        .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"))
        .map((student) => ({
          value: student.id,
          label: `${student.name}${student.membershipStatus === "inactive" ? " · Inativo" : ""}`,
        })),
    ],
    [availableStudents]
  );
  const pdfClassOptions = useMemo(() => scopedClasses
    .filter(item => classId === "all" || item.id === classId)
    .map(item => ({ value: item.id, label: [item.name, item.unit].filter(Boolean).join(" · ") }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")), [scopedClasses, classId]);
  const pdfClassId = pdfClassOptions.find(option => option.value === editingClassId)?.value ?? pdfClassOptions[0]?.value;
  const pdfClass = scopedClasses.find(item => item.id === pdfClassId);
  const attendanceOptions = useMemo<SelectorOption[]>(
    () => [
      { value: "all", label: "Presenças e faltas" },
      { value: "presente", label: "Somente presenças" },
      { value: "faltou", label: "Somente faltas" },
    ],
    []
  );
  const membershipOptions = useMemo<SelectorOption[]>(
    () => [
      { value: "all", label: "Ativos e inativos" },
      { value: "active", label: "Somente ativos" },
      { value: "inactive", label: "Somente inativos" },
    ],
    []
  );

  useEffect(() => {
    let active = true;
    if (!visible || !allowed || !organizationId) return () => { active = false; };
    void Promise.resolve().then(async () => {
      if (!active) return;
      setAvailableStudents([]);
      setIsLoadingStudents(true);
      try {
        if (!isOrgAdmin) {
          const currentPermissions = await getMyMemberPermissions(organizationId);
          const reportsAllowed = currentPermissions.some((permission) =>
            permission.permissionKey === "reports" && permission.isAllowed
          );
          if (!reportsAllowed) {
            if (active) setAvailableStudents([]);
            return;
          }
        }
        const students = await getAttendanceExportStudents({ organizationId });
        if (!active) return;
        setAvailableStudents(students);
        setStudentId((current) =>
          current === "all" || students.some((student) => student.id === current)
            ? current
            : "all"
        );
      } catch {
        if (active) setAvailableStudents([]);
      } finally {
        if (active) setIsLoadingStudents(false);
      }
    });
    return () => {
      active = false;
    };
  }, [allowed, isOrgAdmin, organizationId, visible]);

  useEffect(() => {
    if (classId === "all" || scopedClasses.some((item) => item.id === classId)) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setClassId("all");
    });
    return () => {
      active = false;
    };
  }, [classId, scopedClasses]);

  const getScopeLabel = (usePdfNames = false) => {
    const selectedClass = classes.find((item) => item.id === classId);
    const selectedStudent = availableStudents.find((item) => item.id === studentId);
    const selectedProfessor = professorOptions.find((item) => item.value === effectiveProfessorId);
    const displayUnit = (item: ClassGroup) => (usePdfNames && unitNamesByClassId[item.id]?.trim()) || item.unit;
    let classScope = "Todas as unidades e turmas";
    if (selectedClass) {
      const name = (usePdfNames && classNamesById[selectedClass.id]?.trim()) || selectedClass.name;
      classScope = [displayUnit(selectedClass), name].filter(Boolean).join(" · ");
    } else if (unit !== "all") {
      const units = new Set(scopedClasses.map(displayUnit));
      const [unitName = unit] = units;
      classScope = units.size > 1 ? "Todas as turmas da unidade selecionada" : `${unitName} · Todas as turmas`;
    }
    const labels = [
      classScope,
      effectiveProfessorId === "all" ? null : selectedProfessor?.label,
      selectedStudent?.name,
      attendanceStatus === "presente" ? "Somente presenças" : attendanceStatus === "faltou" ? "Somente faltas" : null,
      membershipStatus === "active" ? "Somente ativos" : membershipStatus === "inactive" ? "Somente inativos" : null,
    ].filter(Boolean);
    return labels.join(" · ");
  };

  const runExport = async (format: "pdf" | "xlsx") => {
    if (!allowed || !organizationId || workingFormat) return;
    if (!startDate || !endDate || startDate > endDate) {
      showSaveToast({ message: "Informe um período válido.", variant: "error" });
      return;
    }
    setWorkingFormat(format);
    try {
      if (!isOrgAdmin) {
        const currentPermissions = await getMyMemberPermissions(organizationId);
        if (!current.current) return;
        if (!currentPermissions.some((permission) =>
          permission.permissionKey === "reports" && permission.isAllowed
        )) {
          throw new Error(NO_REPORTS_PERMISSION_MESSAGE);
        }
      }
      const exportClassIds = classId !== "all"
        ? [classId]
        : unit !== "all" || effectiveProfessorId !== "all"
          ? scopedClasses.map((item) => item.id)
          : undefined;
      const pdfClassIds = scopedClasses.filter(item => classId === "all" || item.id === classId).map(item => item.id);
      const schedule = format === "pdf" ? Promise.all([
        getAttendancePdfScheduleInputs(organizationId, pdfClassIds, startDate, endDate),
        listHolidayMakeups(organizationId, classId === "all" ? undefined : classId),
      ]).then(([inputs, makeups]) => ({ ...inputs, makeups })) : undefined;
      const [records, students, pdfSchedule] = await Promise.all([
        getAttendanceExportRecords({
          organizationId,
          startIso: startDate,
          endIso: addOneDay(endDate),
          classIds: exportClassIds,
          studentId: studentId === "all" ? null : studentId,
        }),
        getAttendanceExportStudents({ organizationId }),
        schedule,
      ]);
      if (!current.current) return;
      setAvailableStudents(students);
      const data = buildAttendanceExportData({
        classes,
        students,
        records,
        classStaffAssignments,
        pdfSchedule,
        startDate,
        endDate,
        unit: unit === "all" ? null : unit,
        classId: classId === "all" ? null : classId,
        professorId: effectiveProfessorId === "all" ? null : effectiveProfessorId,
        studentId: studentId === "all" ? null : studentId,
        attendanceStatus,
        membershipStatus,
      });
      if (!data.totalRecords && !(format === "pdf" && data.summary.some(row => row.sessions === 0))) {
        throw new Error(NO_ATTENDANCE_MESSAGE);
      }
      const reportInstitution = (format === "pdf" && institutionName.trim()) || organizationName.trim() || "Todas as turmas";
      const fileScope = classId !== "all" ? classes.find((item) => item.id === classId)?.name ?? "Turma" : unit !== "all" ? unit : reportInstitution;
      const selectedStudentName = studentId === "all"
        ? null
        : students.find((student) => student.id === studentId)?.name ??
          availableStudents.find((student) => student.id === studentId)?.name ??
          studentId;
      const selectedProfessorName = effectiveProfessorId === "all"
        ? null
        : professorOptions.find((option) => option.value === effectiveProfessorId)?.label ??
          effectiveProfessorId;
      const fileBase = buildAttendanceExportFileParts({
        scope: fileScope,
        professorName: selectedProfessorName,
        studentName: selectedStudentName,
        attendanceStatus,
        membershipStatus,
        startDate,
        endDate,
      }).join(" - ");
      const exportedAt = formatOrganizationDateTime(new Date(), resolvedTimeZone);
      if (format === "xlsx") {
        await exportWorkbookXlsx({
          fileName: `${fileBase}.xlsx`,
          dialogTitle: "Exportar chamadas",
          sheets: [
            {
              name: "Contexto",
              rows: [
                ["Organização", organizationName],
                ["Período", `${formatDate(startDate)} a ${formatDate(endDate)}`],
                ["Filtros", getScopeLabel()],
                ["Fuso IANA", resolvedTimeZone],
                ["Exportado em", exportedAt],
              ],
              options: { autoSizeColumns: true },
            },
            {
              name: "Resumo",
              rows: [
                ["Unidade", "Turma", "Professor", "Datas com chamada", "Presenças", "Faltas", "Frequência", "Horário", "Dias", "Faixa etária", "Nível"],
                ...data.summary.map((row) => [row.unit, row.className, row.professorNames, row.sessions, row.present, row.absent, `${row.attendanceRate}%`, row.classInfo?.scheduleLabel ?? "", row.classInfo?.daysLabel ?? "", row.classInfo?.ageBandLabel ?? "", row.classInfo?.levelLabel ?? ""]),
              ],
              options: { freezeHeaderRow: true, autoFilterHeaderRow: true, autoSizeColumns: true },
            },
            ...buildAttendanceExportDetailSheets(data.details),
          ],
        });
      } else {
        const pdfData: AttendanceSummaryPdfData = applyAttendancePdfNames({
          organizationName,
          periodLabel: `${formatDate(startDate)} a ${formatDate(endDate)}`,
          scopeLabel: getScopeLabel(true),
          timeZone: resolvedTimeZone,
          exportedAt,
          ...data,
          rows: data.summary,
        }, { institutionName, classNamesById, unitNamesByClassId });
        const webDocument = Platform.OS === "web"
          ? await import("../../../pdf/pdf-runtime").then(({ AttendanceSummaryDocument }) => <AttendanceSummaryDocument data={pdfData} />)
          : undefined;
        if (!current.current) return;
        await exportPdf({
          html: attendanceSummaryHtml(pdfData),
          fileName: `${fileBase}.pdf`,
          webDocument,
        });
      }
      if (!current.current) return;
      showSaveToast({
        message: `${data.totalRecords} registro(s) exportado(s) em ${format.toUpperCase()}.`,
        variant: "success",
      });
      if (format === "xlsx") onClose();
    } catch (error) {
      if (!current.current) return;
      const knownMessage = error instanceof Error && (
        error.message === NO_ATTENDANCE_MESSAGE ||
        error.message === NO_REPORTS_PERMISSION_MESSAGE ||
        error.message.includes("limite seguro de exportação") ||
        error.message.includes("retornou registros repetidos")
      )
        ? error.message
        : null;
      const message = knownMessage ?? "Não foi possível exportar as chamadas.";
      showSaveToast({ message, error, variant: "error" });
    } finally {
      if (current.current) setWorkingFormat(null);
    }
  };

  return (
    <ModalSheet
      visible={visible && allowed}
      onClose={onClose}
      position="center"
      dialogLabel="Exportar chamadas"
      cardStyle={{ width: "100%", maxWidth: 560, maxHeight: "88%", padding: 0, overflow: "hidden" }}
    >
      <View style={{ paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: compactUiMetrics.titleFontSize, fontWeight: "900" }}>Exportar chamadas</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border }}>
          <GoAtletaIcon name="close" size={compactUiMetrics.iconSize} color={colors.text} />
        </Pressable>
      </View>
      <UnderlineTabs accessibilityLabel="Seções da exportação" value={tab} items={EXPORT_TABS}
        style={{ marginHorizontal: 12 }}
        onChange={value => {
          setTab(value === "configuracoes" ? "configuracoes" : "filtros");
        }} />
      <ScrollView key={tab} nativeID={`attendance-export-panel-${tab}`} role="tabpanel"
        aria-labelledby={`attendance-export-tab-${tab}`}
        style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{ padding: 12, gap: compactUiMetrics.gap }} keyboardShouldPersistTaps="handled">
        {tab === "filtros" ? <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: compactUiMetrics.gap }}>
            <View style={{ flex: 1, minWidth: 180, gap: compactUiMetrics.smallGap }}><Text style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, fontWeight: "700" }}>De</Text><DateInput compact value={startDate} onChange={setStartDate} placeholder="Data inicial" /></View>
            <View style={{ flex: 1, minWidth: 180, gap: compactUiMetrics.smallGap }}><Text style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, fontWeight: "700" }}>Até</Text><DateInput compact value={endDate} onChange={setEndDate} placeholder="Data final" /></View>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: compactUiMetrics.gap, alignItems: "flex-start" }}>
            <ExportSelect label="Professor da turma" value={effectiveProfessorId} options={professorOptions} onChange={(value) => { setProfessorId(value); setUnit("all"); setClassId("all"); }} />
            <ExportSelect label="Unidade" value={unit} options={unitOptions} onChange={(value) => { setUnit(value); setClassId("all"); }} />
            <ExportSelect label="Turma" value={classId} options={classOptions} onChange={setClassId} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: compactUiMetrics.gap, alignItems: "flex-start" }}>
            <ExportSelect label="Atleta" value={studentId} options={studentOptions} disabled={isLoadingStudents} onChange={setStudentId} />
            <ExportSelect label="Presença" value={attendanceStatus} options={attendanceOptions} onChange={value => setAttendanceStatus(value as AttendanceExportStatusFilter)} />
            <ExportSelect label="Vínculo atual" value={membershipStatus} options={membershipOptions} onChange={value => setMembershipStatus(value as AttendanceExportMembershipFilter)} />
          </View>
        </> : <>
          <PdfNameField label="Instituição no PDF" fallback={organizationName}
            value={institutionName} onChange={setInstitutionName} />
          {pdfClassOptions.length > 1 && (
            <View style={{ gap: compactUiMetrics.smallGap }}>
              <CompactSelect variant="field" label="Turma a personalizar" value={pdfClassId ?? ""}
                options={pdfClassOptions} onChange={setEditingClassId} />
            </View>
          )}
          {pdfClass && <>
            <PdfNameField label="Nome da turma no PDF" fallback={pdfClass.name}
              value={classNamesById[pdfClass.id] ?? pdfClass.name}
              onChange={name => setClassNamesById(names => ({ ...names, [pdfClass.id]: name }))} />
            <PdfNameField label="Unidade no PDF" fallback={pdfClass.unit}
              value={unitNamesByClassId[pdfClass.id] ?? pdfClass.unit}
              onChange={name => setUnitNamesByClassId(names => ({ ...names, [pdfClass.id]: name }))} />
          </>}
        </>}
      </ScrollView>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Pressable accessibilityRole="button" disabled={workingFormat !== null} onPress={() => void runExport("pdf")} style={{ flex: 1, minWidth: 180, minHeight: compactUiMetrics.touchTarget, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.secondaryBg, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, opacity: workingFormat ? 0.55 : 1 }}>
          <GoAtletaIcon name="document" size={compactUiMetrics.iconSize} color={colors.text} /><Text style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "800" }}>{workingFormat === "pdf" ? "Gerando PDF..." : "PDF"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={workingFormat !== null} onPress={() => void runExport("xlsx")} style={{ flex: 1, minWidth: 180, minHeight: compactUiMetrics.touchTarget, borderRadius: 12, backgroundColor: colors.primaryBg, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, opacity: workingFormat ? 0.55 : 1 }}>
          <GoAtletaIcon name="download" size={compactUiMetrics.iconSize} color={colors.primaryText} /><Text style={{ color: colors.primaryText, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "800" }}>{workingFormat === "xlsx" ? "Gerando XLSX..." : "XLSX"}</Text>
        </Pressable>
      </View>
    </ModalSheet>
  );
}
