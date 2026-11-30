import { compactUiMetrics } from "../../theme/tokens";
import * as DocumentPicker from "expo-document-picker";
import { EncodingType, readAsStringAsync } from "expo-file-system/legacy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { ScrollView } from "../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../ui/OperationalText";

import type { ClassGroup } from "../../core/models";
import { markRender } from "../../observability/perf";
import {
    applyStudentsSync,
    listStudentsSyncRunLogs,
    listStudentsSyncRuns,
    previewStudentsSync,
    type ImportPolicy,
    type StudentImportFunctionResult,
    type StudentImportLog,
    type StudentImportRow,
    type StudentImportRun,
} from "../../services/students-sync-service";
import { useAppTheme } from "../../ui/app-theme";
import { Button } from "../../ui/Button";
import { Pressable } from "../../ui/Pressable";
import { useConfirmDialog } from "../../ui/confirm-dialog";
import {
  assertImportAssetWithinLimits,
  normalizeSpreadsheetMatrixForImport,
} from "../../utils/import-file-guards";
import { parseCsvRows, parseStudentImportMatrix, type ImportFileMode } from "./application/student-import-file";
import { loadXlsx } from "../../utils/load-xlsx";

type Props = {
  organizationId: string | null;
  classes: ClassGroup[];
  onImportApplied?: () => void;
};

const POLICY_OPTIONS: { id: ImportPolicy; label: string; disabled?: boolean }[] = [
  {
    id: "conservador",
    label: "Sincronização segura",
  },
  {
    id: "misto",
    label: "Sincronização inteligente",
  },
  { id: "agressivo", label: "Agressivo (em breve)", disabled: true },
];

const parseSpreadsheetRows = (value: unknown[][]): string[][] =>
  value.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? "").trim()) : []
  );

const formatDateTime = (value: string) => {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return "-";
  return new Date(ms).toLocaleString("pt-BR");
};

const summarizeRun = (run: StudentImportRun) => {
  const summary = run.summary;
  if (!summary) return "Sem resumo.";
  return `C:${summary.create} U:${summary.update} X:${summary.conflict} S:${summary.skip} E:${summary.error}`;
};

export function StudentsImportTab(props: Props) {
  return <OrganizationImportTab key={props.organizationId} {...props} />;
}

function OrganizationImportTab({ organizationId, classes, onImportApplied }: Props) {
  const { colors } = useAppTheme();
  const { confirm: confirmDialog } = useConfirmDialog();
  markRender("screen.studentsImport.render.root", {
    hasOrganization: Boolean(organizationId),
    classes: classes.length,
  });

  const [selectedFileName, setSelectedFileName] = useState("");
  const [importRows, setImportRows] = useState<StudentImportRow[]>([]);
  const [importMode, setImportMode] = useState<ImportFileMode>("standard");
  const [includeNew, setIncludeNew] = useState(false);
  const documentsOnly = importMode === "documents" || (importMode === "choice" && !includeNew);
  const [fileLoading, setFileLoading] = useState(false);
  const [policy, setPolicy] = useState<ImportPolicy>("misto");
  const [previewResult, setPreviewResult] = useState<StudentImportFunctionResult | null>(null);
  const [applyResult, setApplyResult] = useState<StudentImportFunctionResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [applyLoading, setApplyLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [runs, setRuns] = useState<StudentImportRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<StudentImportRun | null>(null);
  const [selectedRunLogs, setSelectedRunLogs] = useState<StudentImportLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [selectedFlagFilter, setSelectedFlagFilter] = useState("Todas");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const effectiveSourceFilename = useMemo(() => {
    const selected = selectedFileName.trim();
    if (selected) return selected;
    return "students-import.xlsx";
  }, [selectedFileName]);

  const conflictRows = useMemo(() => {
    const rows = previewResult?.rows ?? [];
    return rows.filter((row) => row.action === "conflict" || row.action === "error");
  }, [previewResult]);

  const availableFlags = useMemo(() => {
    const set = new Set<string>();
    for (const row of conflictRows) {
      for (const flag of row.flags ?? []) set.add(flag);
    }
    return ["Todas", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [conflictRows]);

  const filteredConflictRows = useMemo(() => {
    if (selectedFlagFilter === "Todas") return conflictRows;
    return conflictRows.filter((row) => row.flags?.includes(selectedFlagFilter));
  }, [conflictRows, selectedFlagFilter]);

  const latestRun = runs[0] ?? null;

  const loadRuns = useCallback(async () => {
    if (!organizationId) return;
    setHistoryLoading(true);
    try {
      const list = await listStudentsSyncRuns(organizationId, 20);
      setRuns(list);
      if (!selectedRun && list.length) setSelectedRun(list[0]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao carregar histórico.";
      Alert.alert("Importação", message);
    } finally {
      setHistoryLoading(false);
    }
  }, [organizationId, selectedRun]);

  const loadRunLogs = useCallback(async (runId: string) => {
    setLogsLoading(true);
    try {
      const logs = await listStudentsSyncRunLogs(runId, 150, 0);
      setSelectedRunLogs(logs);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao carregar logs.";
      Alert.alert("Importação", message);
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      void loadRuns();
    });
  }, [loadRuns]);

  useEffect(() => {
    Promise.resolve().then(() => {
      setPreviewResult(null);
    });
    Promise.resolve().then(() => {
      setApplyResult(null);
    });
    Promise.resolve().then(() => {
      setSelectedFlagFilter("Todas");
    });
  }, [importRows, policy, selectedFileName, organizationId, documentsOnly]);

  const pickImportFile = useCallback(async () => {
    setFileLoading(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: [
          "text/csv",
          "application/vnd.ms-excel",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ],
      });
      if (result.canceled) return;

      const asset = result.assets?.[0];
      if (!asset?.uri) {
        throw new Error("Arquivo inválido.");
      }
      assertImportAssetWithinLimits(asset);

      const fileName = String(asset.name ?? "").trim() || "students-import.xlsx";
      const lowerName = fileName.toLowerCase();
      const isSpreadsheet =
        lowerName.endsWith(".xlsx") ||
        lowerName.endsWith(".xls") ||
        (!lowerName.endsWith(".csv") && (asset.mimeType?.includes("spreadsheet") ||
        asset.mimeType?.includes("excel")));

      let rowsMatrix: string[][] = [];
      if (isSpreadsheet) {
        const base64 = await readAsStringAsync(asset.uri, { encoding: EncodingType.Base64 });
        const XLSX = await loadXlsx();
        const workbook = XLSX.read(base64, { type: "base64" });
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          throw new Error("Planilha vazia.");
        }
        const worksheet = workbook.Sheets[firstSheetName];
        if (!worksheet) {
          throw new Error("Não foi possível ler a primeira aba da planilha.");
        }
        const rows = XLSX.utils.sheet_to_json(worksheet, {
          header: 1,
          raw: false,
          defval: "",
        }) as unknown[][];
        rowsMatrix = parseSpreadsheetRows(normalizeSpreadsheetMatrixForImport(rows));
      } else {
        const text = await readAsStringAsync(asset.uri, { encoding: EncodingType.UTF8 });
        rowsMatrix = parseCsvRows(text);
      }

      const { rows: mappedRows, mode } = parseStudentImportMatrix(rowsMatrix);
      if (!mappedRows.length) {
        throw new Error("Nenhuma linha válida encontrada no arquivo.");
      }

      setSelectedFileName(fileName);
      setImportRows(mappedRows);
      setImportMode(mode);
      setIncludeNew(false);
      Alert.alert("Importação", `Arquivo carregado: ${fileName} (${mappedRows.length} linhas).`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao ler arquivo.";
      Alert.alert("Importação", message);
    } finally {
      setFileLoading(false);
    }
  }, []);

  const runPreview = useCallback(async () => {
    if (!organizationId) {
      Alert.alert("Importação", "Selecione uma organização ativa.");
      return;
    }
    if (!importRows.length) {
      Alert.alert("Importação", "Selecione um arquivo .csv, .xls ou .xlsx com pelo menos 1 linha.");
      return;
    }
    setPreviewLoading(true);
    try {
      const result = await previewStudentsSync({
        organizationId,
        documentsOnly,
        policy,
        sourceFilename: effectiveSourceFilename,
        rows: importRows,
      });
      setPreviewResult(result);
      setApplyResult(null);
      await loadRuns();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao gerar prévia.";
      Alert.alert("Importação", message);
    } finally {
      setPreviewLoading(false);
    }
  }, [documentsOnly, effectiveSourceFilename, importRows, loadRuns, organizationId, policy]);

  const runApply = useCallback(async () => {
    if (!organizationId) return;
    if (!previewResult || Boolean(previewResult.documentsOnly) !== documentsOnly) {
      Alert.alert("Importação", "Gere a prévia antes de aplicar.");
      return;
    }
    const payloadRows = importRows;
    if (!payloadRows.length) {
      Alert.alert("Importação", "Selecione um arquivo antes de aplicar.");
      return;
    }
    const shouldApply = await confirmDialog({
      title: "Aplicar importação?",
      message: "Confirmar aplicação das alterações?",
      confirmLabel: "Aplicar",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: async () => {
        if (!active.current) return;
        setApplyLoading(true);
        try {
          const result = await applyStudentsSync({
            organizationId,
            policy,
            sourceFilename: effectiveSourceFilename,
            documentsOnly,
            rows: documentsOnly ? payloadRows : undefined,
            runId: previewResult.runId,
          });
          setApplyResult(result);
          await loadRuns();
          if ((result.summary.create ?? 0) + (result.summary.update ?? 0) > 0) {
            onImportApplied?.();
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "Falha ao aplicar importação.";
          Alert.alert("Importação", message);
        } finally {
          setApplyLoading(false);
        }
      },
    });
    if (!shouldApply) return;
  }, [confirmDialog, documentsOnly, effectiveSourceFilename, importRows, loadRuns, onImportApplied, organizationId, policy, previewResult]);

  const currentSummary = applyResult?.summary ?? previewResult?.summary ?? null;

  return (
    <View
      style={{
        gap: 12,
        padding: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
      }}
    >
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.text, fontWeight: "800", fontSize: compactUiMetrics.titleFontSize }}>Importar alunos</Text>
        <Text style={{ color: colors.muted }}>
          Prévia obrigatória antes da aplicação. O merge é auditável por execução.
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>Turmas na organização: {classes.length}</Text>
      </View>

      <View
        style={{
          gap: 10,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 14,
          backgroundColor: colors.background,
          padding: 12,
        }}
      >
        <Button
          label={fileLoading ? "Carregando arquivo..." : "Selecionar arquivo (.csv/.xls/.xlsx)"}
          variant="outline"
          onPress={() => void pickImportFile()}
          loading={fileLoading}
        />
        <Text style={{ color: colors.muted, fontSize: 12 }}>
          Arquivo: {selectedFileName || "Nenhum arquivo selecionado"}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>
          Linhas válidas para importação: {importRows.length}
        </Text>
        {documentsOnly ? <Text style={{ color: colors.muted }}>Atualizar documentos de cadastros existentes</Text> : null}
        {importMode === "choice" ? <Button
          label={includeNew ? "Atualizar apenas documentos" : "Usar importação de alunos e turmas"}
          variant="outline"
          onPress={() => { setPreviewResult(null); setIncludeNew(!includeNew); }}
        /> : null}
      </View>

      <View style={{ gap: 8 }}>
        <Text style={{ color: colors.text, fontWeight: "700" }}>Política</Text>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {POLICY_OPTIONS.map((item) => {
            const selected = policy === item.id;
            return (
              <Pressable
                key={item.id}
                disabled={item.disabled}
                onPress={() => setPolicy(item.id)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: selected ? colors.primaryBg : colors.border,
                  backgroundColor: selected ? colors.primaryBg : colors.background,
                  opacity: item.disabled ? 0.5 : 1,
                }}
              >
                <Text style={{ color: selected ? colors.primaryText : colors.text, fontWeight: "700" }}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <View style={{ minWidth: 160, flex: 1 }}>
            <Button label="Gerar prévia" onPress={() => void runPreview()} loading={previewLoading} />
        </View>
        <View style={{ minWidth: 160, flex: 1 }}>
          <Button
            label="Aplicar importação"
            variant="success"
            onPress={() => void runApply()}
            disabled={!previewResult || Boolean(previewResult.documentsOnly) !== documentsOnly ||
              (documentsOnly && !previewResult.summary.update)}
            loading={applyLoading}
          />
        </View>
      </View>

      {currentSummary ? (
        <View
          style={{
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 14,
            backgroundColor: colors.background,
            padding: 10,
            gap: 8,
          }}
        >
          <Text style={{ color: colors.text, fontWeight: "700" }}>
            Resumo {applyResult ? "(aplicação)" : "(prévia)"} - run {applyResult?.runId ?? previewResult?.runId}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {[
              ["Criar", currentSummary.create],
              ["Atualizar", currentSummary.update],
              ["Conflitos", currentSummary.conflict],
              ["Ignorados", currentSummary.skip],
              ["Erros", currentSummary.error],
            ].map(([label, value]) => (
              <View
                key={String(label)}
                style={{
                  minWidth: 96,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  backgroundColor: colors.card,
                }}
              >
                <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
                <Text style={{ color: colors.text, fontWeight: "800", fontSize: compactUiMetrics.titleFontSize }}>{value}</Text>
              </View>
            ))}
          </View>
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            Confiança high/medium/low: {currentSummary.confidenceHigh}/{currentSummary.confidenceMedium}/
            {currentSummary.confidenceLow}
          </Text>
        </View>
      ) : null}

      {conflictRows.length ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.text, fontWeight: "700" }}>Conflitos da prévia</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {availableFlags.map((flag) => {
                const selected = selectedFlagFilter === flag;
                return (
                  <Pressable
                    key={flag}
                    onPress={() => setSelectedFlagFilter(flag)}
                    style={{
                      paddingVertical: 6,
                      paddingHorizontal: 10,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: selected ? colors.primaryBg : colors.border,
                      backgroundColor: selected ? colors.primaryBg : colors.background,
                    }}
                  >
                    <Text style={{ color: selected ? colors.primaryText : colors.text, fontWeight: "700" }}>
                      {flag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          <View style={{ gap: 8 }}>
            {filteredConflictRows.slice(0, 30).map((row) => (
              <View
                key={`conflict_${row.rowNumber}`}
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  backgroundColor: colors.background,
                  padding: 10,
                  gap: 4,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: "700" }}>
                  Linha {row.rowNumber} - {row.action}
                </Text>
                <Text style={{ color: colors.muted }}>
                  Vínculo: {row.matchedBy ?? "-"} | Sinais disponíveis: {row.confidence}
                </Text>
                {row.flags?.length ? (
                  <Text style={{ color: colors.muted }}>Flags: {row.flags.join(", ")}</Text>
                ) : null}
                {row.errorMessage ? <Text style={{ color: colors.dangerText }}>{row.errorMessage}</Text> : null}
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View
        style={{
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 14,
          backgroundColor: colors.background,
          padding: 10,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: colors.text, fontWeight: "700" }}>Histórico</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Atualizar" variant="outline" onPress={() => void loadRuns()} loading={historyLoading} />
            <Button
              label="Ver último resultado"
              variant="secondary"
              onPress={() => {
                if (!latestRun) return;
                setSelectedRun(latestRun);
                void loadRunLogs(latestRun.id);
              }}
              disabled={!latestRun}
            />
          </View>
        </View>
        {latestRun ? (
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            Último run: {latestRun.id} | {latestRun.status} | {formatDateTime(latestRun.createdAt)}
          </Text>
        ) : (
          <Text style={{ color: colors.muted }}>Sem execuções ainda.</Text>
        )}
        {runs.slice(0, 5).map((run) => (
          <Pressable
            key={run.id}
            onPress={() => {
              setSelectedRun(run);
              void loadRunLogs(run.id);
            }}
            style={{
              borderWidth: 1,
              borderColor: selectedRun?.id === run.id ? colors.primaryBg : colors.border,
              borderRadius: 10,
              backgroundColor: selectedRun?.id === run.id ? colors.secondaryBg : colors.card,
              paddingHorizontal: 10,
              paddingVertical: 8,
            }}
          >
            <Text style={{ color: colors.text, fontWeight: "700" }}>
              {run.mode} | {run.policy} | {run.status}
            </Text>
            <Text style={{ color: colors.muted }}>{summarizeRun(run)}</Text>
          </Pressable>
        ))}
        {selectedRun ? (
          <View style={{ gap: 6 }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>
              Logs run {selectedRun.id} {logsLoading ? "(carregando...)" : ""}
            </Text>
            {selectedRunLogs.slice(0, 15).map((log) => (
              <View
                key={log.id}
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  backgroundColor: colors.card,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  gap: 2,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: "700" }}>
                  Linha {log.rowNumber} - {log.action}
                </Text>
                <Text style={{ color: colors.muted }}>
                  {log.matchedBy ?? "-"} | {log.confidence}
                </Text>
                {log.flags.length ? <Text style={{ color: colors.muted }}>{log.flags.join(", ")}</Text> : null}
                {log.errorMessage ? <Text style={{ color: colors.dangerText }}>{log.errorMessage}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}
