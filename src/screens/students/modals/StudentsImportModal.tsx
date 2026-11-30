import { compactUiMetrics } from "../../../theme/tokens";
import * as DocumentPicker from "expo-document-picker";
import { EncodingType, readAsStringAsync } from "expo-file-system/legacy";
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, useWindowDimensions, View } from "react-native";
import { ScrollView } from "../../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../../ui/OperationalText";

import type { ClassGroup } from "../../../core/models";
import {
    applyStudentsSync,
    previewStudentsSync,
    type ImportPolicy,
    type StudentImportFunctionResult,
    type StudentImportRow,
} from "../../../services/students-sync-service";
import { useAppTheme } from "../../../ui/app-theme";
import { Button } from "../../../ui/Button";
import { ModalSheet } from "../../../ui/ModalSheet";
import { Pressable } from "../../../ui/Pressable";
import { useConfirmDialog } from "../../../ui/confirm-dialog";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { useModalCardStyle } from "../../../ui/use-modal-card-style";
import {
  assertImportAssetWithinLimits,
  normalizeSpreadsheetMatrixForImport,
} from "../../../utils/import-file-guards";
import { parseCsvRows, parseStudentImportMatrix, type ParsedStudentImport } from "../application/student-import-file";
import { loadXlsx } from "../../../utils/load-xlsx";
import { ImportHistorySummary, DocumentImportReceipt } from "./StudentImportOutcome";
import { StudentDocumentPreview } from "./StudentDocumentPreview";

import { RedePlanImportPreview } from "./RedePlanImportPreview";

type StudentsImportModalProps = {
  visible: boolean;
  organizationId: string | null;
  classes: ClassGroup[];
  onClose: () => void;
  onImportApplied?: () => void;
};

type LoadedImportFile = ParsedStudentImport & { sourceFilename: string };

const FLAG_DETAILS: Record<string, { title: string; hint: string }> = {
  BIRTHDATE_CONFLICT: {
    title: "Data de nascimento diferente",
    hint: "Ja existe aluno com data diferente da planilha.",
  },
  RG_CONFLICT: {
    title: "RG diferente",
    hint: "RG informado nao bate com o cadastro atual.",
  },
  CLASS_NOT_FOUND: {
    title: "Turma nao encontrada",
    hint: "Turma da planilha nao existe na organizacao ativa.",
  },
  DUPLICATE_INPUT_ROW: {
    title: "Linha duplicada na planilha",
    hint: "A mesma pessoa aparece mais de uma vez no arquivo.",
  },
  LOW_CONFIDENCE_MATCH: {
    title: "Correspondencia fraca",
    hint: "O sistema nao teve seguranca para atualizar automaticamente.",
  },
  ROW_ERROR: {
    title: "Erro de linha",
    hint: "A linha nao pode ser processada automaticamente.",
  },
  AMBIGUOUS_MATCH: {
    title: "Mais de um cadastro possível",
    hint: "Confira qual aluno deve receber os dados da planilha.",
  },
  NAME_REQUIRED: {
    title: "Nome inválido",
    hint: "Nome vazio impede a atualização do aluno existente.",
  },
  EXTERNAL_ID_CONFLICT: {
    title: "Id externo com conflito",
    hint: "Registro existente tem id externo diferente do importado.",
  },
  RA_CONFLICT: {
    title: "RA em conflito",
    hint: "RA diverge do cadastro existente.",
  },
  GUARDIAN_CPF_CONFLICT: {
    title: "CPF do responsável em conflito",
    hint: "CPF do responsável diverge do cadastro atual.",
  },
  DOCUMENT_INVALID: { title: "Documento a conferir", hint: "Confira o tipo e os dígitos na ficha original." },
  DOCUMENT_ROLE_CONFLICT: { title: "Titular do documento incerto", hint: "Confira qual documento pertence ao atleta e qual pertence ao responsável." },
  DOCUMENT_IDENTITY_REVIEW: { title: "Identidade a conferir", hint: "Confira a correspondência com uma única ficha do Go Atleta." },
  DOCUMENT_HOLDER_REVIEW: { title: "Responsável a conferir", hint: "Confira o responsável da planilha e da ficha." },
  DOCUMENT_VALUE_CONFLICT: { title: "Documento divergente", hint: "Confira o documento já registrado na ficha." },
  DUPLICATE_INPUT: { title: "Mais de uma linha para a ficha", hint: "Confira as linhas que podem identificar o mesmo atleta." },
  NO_DOCUMENT: { title: "Linha sem documento", hint: "Confira o documento na planilha." },
  GUARDIAN_NAME_CONFLICT: {
    title: "Nome do responsável em conflito",
    hint: "Nome do responsável diverge do cadastro atual.",
  },
  PHONE_CONFLICT: {
    title: "Telefone em conflito",
    hint: "Telefone diverge do cadastro atual.",
  },
  LOGIN_EMAIL_CONFLICT: {
    title: "Email em conflito",
    hint: "Email diverge do cadastro atual.",
  },
  NAME_CONFLICT: {
    title: "Nome em conflito",
    hint: "Nome divergente impede atualização automática.",
  },
  CLASS_CONFLICT: {
    title: "Turma em conflito",
    hint: "Turma atual permanece para não sobrescrever registro existente.",
  },
  BIRTHDATE_SUSPECT: {
    title: "Data em padrão improvável",
    hint: "Data fora do intervalo esperado para esse perfil.",
  },
};

const getFlagDetail = (flag: string) =>
  FLAG_DETAILS[flag] ?? {
    title: flag.replace(/_/g, " ").toLowerCase(),
    hint: "Revisao manual recomendada.",
  };

type ConflictResolutionMode = "KEEP_EXISTING" | "OVERWRITE" | "SKIP";

const RESOLUTION_OPTIONS: {
  id: ConflictResolutionMode;
  label: string;
  description: string;
  tone: "neutral" | "warning" | "danger";
}[] = [
  {
    id: "KEEP_EXISTING",
    label: "Manter atual",
    description: "Não altera o aluno existente.",
    tone: "neutral",
  },
  {
    id: "OVERWRITE",
    label: "Sobrescrever",
    description: "Usa os dados da planilha nos campos divergentes.",
    tone: "warning",
  },
  {
    id: "SKIP",
    label: "Pular",
    description: "Ignora essa linha por enquanto.",
    tone: "danger",
  },
];

const INTERNAL_IMPORT_POLICY: ImportPolicy = "misto";

type ImportRowForPreview = {
  rowNumber: number;
  studentLabel: string;
  className: string;
};

type ClassImpact = {
  className: string;
  create: number;
  update: number;
  conflict: number;
  skip: number;
  error: number;
};

const parseSpreadsheetRows = (value: unknown[][]): string[][] =>
  value.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? "").trim()) : []
  );

const dataUriBase64ToArrayBuffer = (value: string): ArrayBuffer => {
  const data = value.includes(",") ? value.split(",")[1] ?? "" : value;
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
};

type ImportSourceReader = {
  sourceFilename: string;
  sourceMimeType?: string | null;
  sourceSize?: number | null;
  readArrayBuffer: () => Promise<ArrayBuffer>;
  readText: () => Promise<string>;
};

const readWebAssetArrayBuffer = async (
  asset: DocumentPicker.DocumentPickerAsset
): Promise<ArrayBuffer> => {
  if (asset.file && typeof asset.file.arrayBuffer === "function") {
    return asset.file.arrayBuffer();
  }
  if (asset.base64) {
    return dataUriBase64ToArrayBuffer(asset.base64);
  }
  if (asset.uri.startsWith("data:")) {
    return dataUriBase64ToArrayBuffer(asset.uri);
  }
  const response = await fetch(asset.uri);
  if (!response.ok) {
    throw new Error("Nao foi possivel ler o arquivo selecionado no navegador.");
  }
  return response.arrayBuffer();
};

const readWebAssetText = async (asset: DocumentPicker.DocumentPickerAsset): Promise<string> => {
  if (asset.file && typeof asset.file.text === "function") {
    return asset.file.text();
  }
  if (asset.base64) {
    return new TextDecoder("utf-8").decode(dataUriBase64ToArrayBuffer(asset.base64));
  }
  if (asset.uri.startsWith("data:")) {
    const buffer = dataUriBase64ToArrayBuffer(asset.uri);
    return new TextDecoder("utf-8").decode(new Uint8Array(buffer));
  }
  const response = await fetch(asset.uri);
  if (!response.ok) {
    throw new Error("Nao foi possivel ler o arquivo selecionado no navegador.");
  }
  return response.text();
};

const readNativeArrayBuffer = async (uri: string) => {
  const base64 = await readAsStringAsync(uri, { encoding: EncodingType.Base64 });
  return dataUriBase64ToArrayBuffer(`data:application/octet-stream;base64,${base64}`);
};

const parseImportedFileSource = async (source: ImportSourceReader): Promise<LoadedImportFile> => {
  assertImportAssetWithinLimits({ name: source.sourceFilename, size: source.sourceSize });

  const sourceFilename = String(source.sourceFilename ?? "").trim() || "students-import.xlsx";
  const lowerName = sourceFilename.toLowerCase();
  const isSpreadsheet =
    lowerName.endsWith(".xlsx") ||
    lowerName.endsWith(".xls") ||
    (!lowerName.endsWith(".csv") && (source.sourceMimeType?.includes("spreadsheet") ||
    source.sourceMimeType?.includes("excel")));

  let rowsMatrix: string[][] = [];
  if (isSpreadsheet) {
    const XLSX = await loadXlsx();
    const workbook = XLSX.read(await source.readArrayBuffer(), { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) throw new Error("Planilha vazia.");
    const worksheet = workbook.Sheets[firstSheetName];
    if (!worksheet) throw new Error("Nao foi possivel ler a primeira aba da planilha.");
    const rows = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: false,
      defval: "",
    }) as unknown[][];
    rowsMatrix = parseSpreadsheetRows(normalizeSpreadsheetMatrixForImport(rows));
  } else {
    rowsMatrix = parseCsvRows(await source.readText());
  }

  const parsed = parseStudentImportMatrix(rowsMatrix);
  if (!parsed.rows.length) throw new Error("Nenhuma linha valida encontrada no arquivo.");

  return { sourceFilename, ...parsed };
};

const createImportedSourceReaderFromPickerAsset = (
  asset: DocumentPicker.DocumentPickerAsset
): ImportSourceReader => {
  const sourceFilename = String(asset.name ?? "").trim() || "students-import.xlsx";
  return {
    sourceFilename,
    sourceMimeType: asset.mimeType,
    sourceSize: asset.size,
    readArrayBuffer: () =>
      Platform.OS === "web" ? readWebAssetArrayBuffer(asset) : readNativeArrayBuffer(asset.uri),
    readText: () =>
      Platform.OS === "web" ? readWebAssetText(asset) : readAsStringAsync(asset.uri, { encoding: EncodingType.UTF8 }),
  };
};

const createImportedSourceReaderFromBrowserFile = (file: File): ImportSourceReader => ({
  sourceFilename: file.name || "students-import.xlsx",
  sourceMimeType: file.type,
  sourceSize: file.size,
  readArrayBuffer: () => file.arrayBuffer(),
  readText: () => file.text(),
});

const pickImportFileRows = async (): Promise<LoadedImportFile | null> => {
  const result = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
    type: [
      "text/csv",
      "text/comma-separated-values",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/octet-stream",
    ],
  });

  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (!asset?.uri) throw new Error("Arquivo invalido.");
  return parseImportedFileSource(createImportedSourceReaderFromPickerAsset(asset));
};

export function StudentsImportModal(props: StudentsImportModalProps) {
  return props.visible ? <OrganizationImportModal key={props.organizationId} {...props} /> : null;
}

function OrganizationImportModal({
  visible,
  organizationId,
  onClose,
  onImportApplied,
}: StudentsImportModalProps) {
  const { colors } = useAppTheme();
  const { confirm: confirmDialog } = useConfirmDialog();
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  const [fileInfo, setFileInfo] = useState<LoadedImportFile | null>(null);
  const [fileRevision, setFileRevision] = useState(0);
  const [includeNew, setIncludeNew] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
  const [visibleConflicts, setVisibleConflicts] = useState(10);
  const documentsOnly = fileInfo?.mode === "documents" || (fileInfo?.mode === "choice" && !includeNew);
  const [previewResult, setPreviewResult] = useState<StudentImportFunctionResult | null>(null);
  const documentPreview = documentsOnly && previewResult?.documentsOnly === true;
  const { height: viewportHeight, width: viewportWidth } = useWindowDimensions();
  const [receipt, setReceipt] = useState<StudentImportFunctionResult | null>(null);
  const showWorkspace = documentPreview && !receipt && !showPlans;
  const cardStyle = useModalCardStyle({
    maxWidth: showWorkspace ? 1100 : showPlans ? 760 : 560,
    maxHeight: showWorkspace || showPlans ? "96%" : "85%",
    padding: 16,
    radius: 20,
  });
  const [applyLoading, setApplyLoading] = useState(false);
  const applying = useRef(false);
  const reading = useRef(false);
  const [flowError, setFlowError] = useState<string | null>(null);
  const [conflictResolutions, setConflictResolutions] = useState<Record<number, ConflictResolutionMode>>({});
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragZoneRef = useRef<HTMLDivElement | null>(null);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const handleImportError = useCallback(
    async (error: unknown) => {
      const message = error instanceof Error ? error.message : "Falha ao processar planilha.";
      const normalized = message.toLowerCase();
      const isAuthError =
        normalized.includes("sessao expirada") ||
        normalized.includes("invalid jwt") ||
        normalized.includes("unauthorized");

      if (isAuthError) {
        setFlowError("Sessao expirada. Faca login novamente.");
        Alert.alert("Sessao expirada", "Faça login novamente para importar planilhas.");
        return;
      }

      setFlowError(message);
      Alert.alert("Importacao", message);
    },
    []
  );

  const generatePreview = useCallback(
    async (selected: LoadedImportFile, isCurrent: () => boolean) => {
      if (!organizationId) return;
      try {
        setLoadingMessage("Lendo os alunos da planilha...");
        const preview = await previewStudentsSync({
          organizationId,
          documentsOnly,
          policy: INTERNAL_IMPORT_POLICY,
          sourceFilename: selected.sourceFilename,
          rows: selected.rows,
        });
        if (!isCurrent()) return;
        setPreviewResult(preview);
        const defaults: Record<number, ConflictResolutionMode> = {};
        for (const row of preview.rows) {
          if (row.action === "conflict") {
            defaults[row.rowNumber] = "KEEP_EXISTING";
          }
        }
        setConflictResolutions(defaults);
        setLoadingMessage(null);
      } catch (error) {
        if (!isCurrent()) return;
        await handleImportError(error);
        setLoadingMessage(null);
      }
    },
    [documentsOnly, handleImportError, organizationId]
  );

  const loadParsedImport = useCallback(
    async (parsed: LoadedImportFile | null) => {
      if (!organizationId) return;
      if (!parsed) {
        setLoadingMessage(null);
        setFlowError("Nenhum arquivo selecionado.");
        return;
      }
      setFileInfo(parsed);
      setFileRevision(value => value + 1);
      setShowPlans(Boolean(parsed.planRows?.length));
      setIncludeNew(false);
      setVisibleConflicts(10);
      setPreviewResult(null);
      setLoadingMessage(null);
    },
    [organizationId]
  );

  const startFlow = useCallback(async () => {
    if (applying.current || reading.current) return;
    if (!organizationId) {
      Alert.alert("Importacao", "Selecione uma organizacao ativa.");
      return;
    }

    setFlowError(null);
    reading.current = true;
    setLoadingMessage("Selecionando planilha...");
    try {
      const selected = await pickImportFileRows();
      await loadParsedImport(selected);
    } catch (error) {
      await handleImportError(error);
      setLoadingMessage(null);
    } finally {
      reading.current = false;
    }
  }, [handleImportError, loadParsedImport, organizationId]);

  const openFileInput = useCallback(() => {
    if (applying.current || reading.current) return;
    if (Platform.OS !== "web" || !fileInputRef.current) {
      void startFlow();
      return;
    }
    fileInputRef.current.click();
  }, [startFlow]);

  const handleImportDropFile = useCallback(
    async (file: File | null) => {
      if (!file || applying.current || reading.current) return;
      if (!organizationId) {
        Alert.alert("Importacao", "Selecione uma organizacao ativa.");
        return;
      }
      reading.current = true;
      try {
        setFlowError(null);
        setLoadingMessage("Selecionando planilha...");
        const parsed = await parseImportedFileSource(createImportedSourceReaderFromBrowserFile(file));
        await loadParsedImport(parsed);
      } catch (error) {
        await handleImportError(error);
        setLoadingMessage(null);
      } finally {
        reading.current = false;
      }
    },
    [handleImportError, loadParsedImport, organizationId]
  );

  const handleImportFileInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const target = event.currentTarget;
      const selected = target.files?.[0] ?? null;
      target.value = "";
      if (selected) {
        void handleImportDropFile(selected);
      }
    },
    [handleImportDropFile]
  );

  useEffect(() => {
    if (Platform.OS !== "web" || !visible) return;

    const dropZone = dragZoneRef.current;
    if (!dropZone) return;

    const onDragOver = (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setIsDragActive(true);
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "copy";
      }
    };

    const onDragLeave = (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const related = event.relatedTarget as Node | null;
      if (!related || !dropZone.contains(related)) {
        setIsDragActive(false);
      }
    };

    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setIsDragActive(false);
      const dropped = event.dataTransfer?.files?.[0] ?? null;
      if (!dropped) return;
      void handleImportDropFile(dropped);
    };

    dropZone.addEventListener("dragover", onDragOver);
    dropZone.addEventListener("dragleave", onDragLeave);
    dropZone.addEventListener("drop", onDrop);

    return () => {
      dropZone.removeEventListener("dragover", onDragOver);
      dropZone.removeEventListener("dragleave", onDragLeave);
      dropZone.removeEventListener("drop", onDrop);
    };
  }, [handleImportDropFile, visible]);

  useEffect(() => {
    if (!visible || !fileInfo || !organizationId || showPlans) return;
    let current = true;
    setPreviewResult(null);
    setFlowError(null);
    void generatePreview(fileInfo, () => current);
    return () => { current = false; };
  }, [generatePreview, fileInfo, organizationId, visible, showPlans]);

  const summary = previewResult?.summary ?? null;
  const conflictRows = useMemo(
    () => previewResult?.rows?.filter((row) => row.action === "conflict") ?? [],
    [previewResult?.rows]
  );
  const sourceRowsByNumber = useMemo(() => {
    const map = new Map<number, StudentImportRow>();
    if (!fileInfo?.rows?.length) return map;
    for (const item of fileInfo.rows) {
      if (typeof item.sourceRowNumber === "number" && Number.isFinite(item.sourceRowNumber)) {
        map.set(item.sourceRowNumber, item);
      }
    }
    return map;
  }, [fileInfo?.rows]);
  const previewImpactSamples = useMemo(() => {
    const byAction: Record<string, ImportRowForPreview[]> = {
      create: [],
      update: [],
      conflict: [],
      skip: [],
      error: [],
    };
    if (!previewResult?.rows) return byAction;
    for (const row of previewResult.rows) {
      const sourceRow = sourceRowsByNumber.get(row.rowNumber);
      byAction[row.action] = byAction[row.action] ?? [];
      const className = String(row.className ?? sourceRow?.className ?? "Sem turma");
      byAction[row.action].push({
        rowNumber: row.rowNumber,
        studentLabel: sourceRow?.name || `Linha ${row.rowNumber}`,
        className,
      });
    }
    return byAction;
  }, [previewResult?.rows, sourceRowsByNumber]);
  const classImpact = useMemo(() => {
    const map = new Map<string, ClassImpact>();
    if (!previewResult?.rows?.length) return [];
    for (const row of previewResult.rows) {
      const sourceRow = sourceRowsByNumber.get(row.rowNumber);
      const className = String(row.className ?? sourceRow?.className ?? "Sem turma");
      const snapshot = map.get(className) ?? {
        className,
        create: 0,
        update: 0,
        conflict: 0,
        skip: 0,
        error: 0,
      };
      if (row.action in snapshot) {
        (snapshot[row.action as keyof Omit<ClassImpact, "className">] as number) += 1;
      }
      map.set(className, snapshot);
    }
    return Array.from(map.values())
      .sort((a, b) => b.create + b.update + b.conflict - (a.create + a.update + a.conflict))
      .slice(0, 4);
  }, [previewResult?.rows, sourceRowsByNumber]);
  const unresolvedConflictRows = useMemo(
    () => conflictRows.filter((row) => !conflictResolutions[row.rowNumber]),
    [conflictResolutions, conflictRows]
  );
  const estimatedApplyCount = useMemo(() => {
    if (!summary) return 0;
    const overwriteCount = conflictRows.filter(
      (row) => conflictResolutions[row.rowNumber] === "OVERWRITE"
    ).length;
    return summary.create + summary.update + overwriteCount;
  }, [conflictRows, conflictResolutions, summary]);

  const actionSummaryRows = useMemo(
    () =>
      [
        { label: "Novos alunos", value: summary?.create ?? 0 },
        { label: "Cadastros a completar", value: summary?.update ?? 0 },
        { label: "Precisam de revisão", value: summary?.conflict ?? 0 },
        { label: "Sem alterações", value: summary?.skip ?? 0 },
        { label: "Não reconhecidos", value: summary?.error ?? 0 },
      ]
        .filter((item) => Number(item.value) > 0)
        .map((item) => item),
    [summary]
  );

  const hasUnresolvedConflicts = unresolvedConflictRows.length > 0;
  const applyPreviewCards = actionSummaryRows;
  const computedFlagTotals = (() => {
    const totals: Record<string, number> = {};
    if (summary?.flags) {
      for (const [flag, total] of Object.entries(summary.flags)) {
        const numeric = Number(total ?? 0);
        if (numeric > 0) totals[flag] = numeric;
      }
    }
    if (!Object.keys(totals).length && previewResult?.rows?.length) {
      for (const row of previewResult.rows) {
        const flags = Array.isArray(row.flags) ? row.flags : [];
        for (const flag of flags) {
          totals[flag] = (totals[flag] ?? 0) + 1;
        }
      }
    }
    if (!Object.keys(totals).length && (summary?.conflict ?? 0) > 0) {
      totals.LOW_CONFIDENCE_MATCH = Number(summary?.conflict ?? 0);
    }
    return totals;
  })();
  const topConflictFlags = useMemo(() => {
    if (!summary) return [];
    return Object.entries(computedFlagTotals)
      .filter(([, total]) => Number(total) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 2);
  }, [computedFlagTotals, summary]);
  const canApply = Boolean(!loadingMessage && summary && estimatedApplyCount > 0 && !hasUnresolvedConflicts &&
    Boolean(previewResult?.documentsOnly) === documentsOnly);
  const confirmApply = useCallback(async () => {
    if (!organizationId || !fileInfo || !previewResult || !canApply || applying.current || reading.current || receipt) return;
    if (hasUnresolvedConflicts) {
      Alert.alert(
        "Importacao",
        "Resolva os conflitos pendentes antes de aplicar. Selecione 'Manter atual' ou 'Pular' ou 'Sobrescrever'."
      );
      return;
    }

    applying.current = true;
    setApplyLoading(true);
    try {
      const shouldApply = await confirmDialog({
        title: documentsOnly ? "Atualizar documentos" : "Importar lista de alunos",
        message: documentsOnly
          ? `Atualizar os documentos de ${summary?.update ?? 0} cadastros existentes? Os casos em revisão ficam pendentes.`
          : `A lista adicionará ${summary?.create ?? 0} alunos e completará ${summary?.update ?? 0} cadastros. Deseja aplicar essas alterações?`,
        confirmLabel: documentsOnly ? "Atualizar cadastros" : "Importar lista",
        cancelLabel: "Cancelar",
        tone: "default",
        onConfirm: async () => {},
      });
      if (!shouldApply || !active.current) return;
      const result = await applyStudentsSync({
        organizationId,
        policy: INTERNAL_IMPORT_POLICY,
        documentsOnly,
        rows: documentsOnly ? fileInfo.rows : undefined,
        sourceFilename: fileInfo.sourceFilename,
        runId: previewResult.runId,
        resolutions: documentsOnly ? undefined : conflictRows.reduce<Record<string, ConflictResolutionMode>>((acc, row) => {
          acc[String(row.rowNumber)] = conflictResolutions[row.rowNumber] ?? "KEEP_EXISTING";
          return acc;
        }, {}),
      });

      if (!active.current) return;
      if (documentsOnly && (result.status !== "applied" || result.runId !== previewResult.runId)) {
        throw new Error("O servidor não confirmou a conclusão desta atualização. Confira o histórico.");
      }
      onImportApplied?.();
      if (documentsOnly) {
        setReceipt(result);
        return;
      }
      Alert.alert("Lista importada",
        `${result.summary.create} alunos adicionados e ${result.summary.update} cadastros atualizados.` +
        (result.summary.skip > 0 ? ` ${result.summary.skip} registros permaneceram sem alterações.` : "")
      );
      onClose();
    } catch (error) {
      await handleImportError(error);
    } finally {
      applying.current = false;
      if (active.current) setApplyLoading(false);
    }
  }, [
    confirmDialog,
    receipt,
    canApply,
    documentsOnly,
    fileInfo,
    handleImportError,
    onClose,
    onImportApplied,
    organizationId,
    hasUnresolvedConflicts,
    conflictRows,
    conflictResolutions,
    previewResult,
    summary?.create,
    summary?.update,
  ]);

  const setResolution = (rowNumber: number, resolution: ConflictResolutionMode) => {
    setConflictResolutions((previous) => ({
      ...previous,
      [rowNumber]: resolution,
    }));
  };

  const closeImport = () => { if (!applyLoading) onClose(); };
  const compact = viewportWidth < 640;
  return (
    <ModalSheet visible={visible} onClose={closeImport}
      cardStyle={[cardStyle, showWorkspace && { height: Math.min(viewportHeight - 48, 880), padding: compact ? 12 : 20 },
        showPlans && { maxHeight: Math.min(viewportHeight - 32, 880), padding: compact ? 12 : 20 }]}
      position="center" dialogLabel="Importar alunos">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View style={{ backgroundColor: colors.secondaryBg, borderRadius: 8, padding: 8 }}>
          <GoAtletaIcon name="document" size={19} color={colors.primary} />
        </View>
        <View style={{ gap: 2, flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: compactUiMetrics.titleFontSize, fontWeight: "800" }}>
            {showPlans ? "Atividades pelo plano da Rede" : "Importar alunos"}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            {showPlans ? fileInfo?.sourceFilename : documentPreview ? "Conferência e atualização cadastral" : "Selecione a planilha para conferir os cadastros."}
          </Text>
        </View>
        <Pressable
          onPress={closeImport}
          disabled={applyLoading}
          accessibilityLabel="Fechar importador"
          accessibilityRole="button"
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.secondaryBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <GoAtletaIcon name="close" size={20} color={colors.text} />
        </Pressable>
      </View>
      {Platform.OS === "web" && <input aria-label="Arquivo de importacao" accept=".csv,.xlsx,.xls" type="file"
        ref={fileInputRef} onChange={handleImportFileInputChange} style={{ display: "none" }} />}

      {showWorkspace ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 }}>
          {["Arquivo enviado", "Análise", "Conferência"].map((label, index) => (
            <View key={label} style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
              <GoAtletaIcon name={index < 2 ? "success" : "chevronRight"} size={14} color={index < 2 ? colors.successText : colors.text} />
              <Text style={{ fontSize: 12, color: index < 2 ? colors.muted : colors.text, fontWeight: index === 2 ? "700" : "500" }}>{label}</Text>
            </View>
          ))}
        </View>
      ) : null}
          {flowError ? (
            <View
              style={{
                borderWidth: 1,
                borderColor: colors.dangerSolidBg,
                borderRadius: 10,
                backgroundColor: colors.dangerBg,
                padding: 9,
                gap: 2,
              }}
            >
              <Text style={{ color: colors.dangerText, fontWeight: "700", fontSize: 12 }}>
                Falha ao importar
              </Text>
              <Text style={{ color: colors.dangerText, fontSize: 11 }}>{flowError}</Text>
            </View>
          ) : null}

          {fileInfo?.planRows?.length && !receipt ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {showPlans && <Button label="Trocar arquivo" variant="outline" disabled={applyLoading}
              onPress={() => void openFileInput()} />}
            <Button label={showPlans ? "Conferir dados cadastrais" : "Conferir atividades pelo plano"}
              variant="outline" disabled={applyLoading}
              onPress={() => { setPreviewResult(null); setFlowError(null); setLoadingMessage(null); setShowPlans(value => !value); }} />
            </View>
          ) : null}
          {!showPlans && fileInfo?.mode === "choice" && !applyLoading && !receipt ? (
            <Button
              label={includeNew ? "Atualizar apenas documentos" : "Usar importação de alunos e turmas"}
              variant="outline"
              onPress={() => { setPreviewResult(null); setIncludeNew(!includeNew); }}
            />
          ) : null}
      {showPlans && organizationId && fileInfo?.planRows ? (
        <RedePlanImportPreview key={JSON.stringify([organizationId, fileRevision])} organizationId={organizationId} rows={fileInfo.planRows} setApplying={setApplyLoading} onApplied={onImportApplied} />
      ) : receipt && previewResult && fileInfo ? (
        <DocumentImportReceipt result={receipt} preview={previewResult} sourceRows={sourceRowsByNumber} onClose={onClose} />
      ) : showWorkspace && fileInfo && previewResult ? (
        <StudentDocumentPreview key={previewResult.runId} result={previewResult} sourceRowsByNumber={sourceRowsByNumber}
          fileName={fileInfo.sourceFilename} onReplace={() => { if (!applyLoading) void openFileInput(); }} />
      ) : (
      <View style={{ marginTop: 10, maxHeight: 440, flexShrink: 1 }}>
        <ScrollView showsVerticalScrollIndicator nestedScrollEnabled contentContainerStyle={{ gap: 8, paddingBottom: 2 }}>
          {!loadingMessage && !previewResult ? (
            <View style={{ gap: 8 }}>
              {Platform.OS === "web" ? (
                <div
                  ref={(node) => {
                    dragZoneRef.current = node;
                  }}
                  onClick={() => void openFileInput()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      void openFileInput();
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  style={{
                    borderWidth: 1,
                    borderColor: isDragActive ? colors.primary : colors.border,
                    borderRadius: 12,
                    backgroundColor: isDragActive ? colors.secondaryBg : colors.background,
                    padding: "22px 12px",
                    gap: 4,
                    cursor: "pointer",
                    borderStyle: "dashed",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexDirection: "column",
                    transition: "all 0.16s ease",
                  }}
                >
                  <GoAtletaIcon name="upload" size={22} color={isDragActive ? colors.primary : colors.text} />
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>
                    Arraste a lista ou clique para selecionar
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>
                    Arquivos aceitos: .csv, .xlsx, .xls
                  </Text>
                  {isDragActive ? (
                    <Text style={{ color: colors.primary, fontSize: 11 }}>
                      Solte o arquivo para processar
                    </Text>
                  ) : null}
                </div>
              ) : (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 12,
                    backgroundColor: colors.background,
                    padding: 12,
                    gap: 4,
                    borderStyle: "dashed",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>
                    Clique em &quot;Selecionar arquivo&quot; para carregar a lista.
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>
                    Arquivos aceitos: .csv, .xlsx, .xls
                  </Text>
                </View>
              )}

              {Platform.OS !== "web" ? (
                <Button
                  label="Selecionar arquivo"
                  variant="outline"
                  onPress={() => void openFileInput()}
                />
              ) : null}
            </View>
          ) : null}

          {loadingMessage ? (
            <View
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 12,
                backgroundColor: colors.background,
                padding: 12,
                gap: 6,
              }}
            >
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{loadingMessage}</Text>
              <Text style={{ color: colors.muted, fontSize: 11 }}>Aguarde...</Text>
            </View>
          ) : null}

          {!fileInfo && organizationId && !loadingMessage ? <ImportHistorySummary key={organizationId} organizationId={organizationId} /> : null}
          {fileInfo && summary ? (
            <View
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 12,
                backgroundColor: colors.background,
                padding: 10,
                gap: 8,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <View style={{ minWidth: 0, flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }} numberOfLines={1}>
                    {fileInfo.sourceFilename}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>
                    {documentsOnly ? "Atualizar documentos de cadastros existentes" : `${fileInfo.rows.length} alunos encontrados na planilha`}
                  </Text>
                </View>
                <Button label="Trocar arquivo" variant="outline" onPress={() => void openFileInput()} />
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {applyPreviewCards.map((item) => (
                  <View
                    key={item.label}
                    style={{
                      minWidth: 92,
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 8,
                      paddingHorizontal: 8,
                      paddingVertical: 6,
                      backgroundColor: colors.card,
                      gap: 1,
                    }}
                  >
                    <Text style={{ color: colors.muted, fontSize: 11 }}>{item.label}</Text>
                    <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{item.value}</Text>
                  </View>
                ))}
              </View>

              {classImpact.length ? (
                <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 8, gap: 4 }}>
                  <Text style={{ color: colors.text, fontSize: 11, fontWeight: "700" }}>
                    Distribuição por turma
                  </Text>
                  {classImpact.map((item) => {
                    return (
                      <Text
                        key={item.className}
                        style={{ color: colors.muted, fontSize: 10 }}
                      >
                        {item.className} · {item.create} novos · {item.update} para completar
                        {item.conflict > 0 ? ` · ${item.conflict} para revisar` : ""}
                      </Text>
                    );
                  })}
                </View>
              ) : null}

              {previewImpactSamples.create.length || previewImpactSamples.update.length ? (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 10,
                    backgroundColor: colors.card,
                    padding: 8,
                    gap: 4,
                  }}
                >
                  <Text style={{ color: colors.text, fontSize: 11, fontWeight: "700" }}>
                    Alunos encontrados
                  </Text>
                  {previewImpactSamples.create.slice(0, 2).map((item) => (
                    <Text
                      key={`sample-create-${item.rowNumber}`}
                      style={{ color: colors.muted, fontSize: 10 }}
                    >
                      {item.studentLabel} · {item.className} · novo aluno
                    </Text>
                  ))}
                  {previewImpactSamples.update.slice(0, 2).map((item) => (
                    <Text
                      key={`sample-update-${item.rowNumber}`}
                      style={{ color: colors.muted, fontSize: 10 }}
                    >
                      {item.studentLabel}{documentsOnly ? "" : ` · ${item.className}`} · completar cadastro
                    </Text>
                  ))}
                  {Math.max(0, previewImpactSamples.create.length - 2) +
                    Math.max(0, previewImpactSamples.update.length - 2) >
                  0 ? (
                    <Text style={{ color: colors.muted, fontSize: 10, fontWeight: "700" }}>
                      +
                      {Math.max(0, previewImpactSamples.create.length - 2) +
                        Math.max(0, previewImpactSamples.update.length - 2)}{" "}
                      outros alunos na lista
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {summary.conflict > 0 ? (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.warningBg,
                    borderRadius: 10,
                    backgroundColor: colors.warningBg,
                    padding: 9,
                    gap: 4,
                  }}
                >
                  <Text style={{ color: colors.warningText, fontWeight: "800", fontSize: 12 }}>
                    {summary.conflict} {summary.conflict === 1 ? "caso" : "casos"} para conferir
                  </Text>
                  <Text style={{ color: colors.warningText, fontSize: 11 }}>
                    {documentsOnly ? "As linhas abaixo ficam pendentes para conferência." : "Confira somente estes casos antes de importar. Nenhum cadastro existente será apagado."}
                  </Text>
                  {topConflictFlags.map(([flag, total]) => {
                    const detail = getFlagDetail(flag);
                    return (
                      <Text key={flag} style={{ color: colors.warningText, fontSize: 11 }}>
                        • {detail.title} ({total})
                      </Text>
                    );
                  })}
                  {hasUnresolvedConflicts ? (
                    <Text style={{ color: colors.warningText, fontSize: 11, fontWeight: "700" }}>
                      Existem {unresolvedConflictRows.length} conflitos sem decisão.
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {conflictRows.length ? (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 10,
                    backgroundColor: colors.card,
                    padding: 8,
                    gap: 6,
                  }}
                >
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>
                    Confira antes de importar
                  </Text>
                  {conflictRows.slice(0, visibleConflicts).map((row) => {
                    const decision = conflictResolutions[row.rowNumber] ?? "KEEP_EXISTING";
                    return (
                      <View
                        key={`conflict_${row.rowNumber}`}
                        style={{
                          borderWidth: 1,
                          borderColor: colors.border,
                          borderRadius: 8,
                          backgroundColor: colors.background,
                          padding: 8,
                          gap: 5,
                        }}
                      >
                        <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>
                          {sourceRowsByNumber.get(row.rowNumber)?.name || `Aluno da linha ${row.rowNumber}`}
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {String(
                            row.className ??
                              sourceRowsByNumber.get(row.rowNumber)?.className ??
                              "Sem turma"
                          )}
                        </Text>
                        {documentsOnly ? (
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            {row.flags.map((flag) => getFlagDetail(flag).title).join(" · ")}
                          </Text>
                        ) : <>
                        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                          {RESOLUTION_OPTIONS.map((item) => {
                            const selected = decision === item.id;
                            return (
                              <Pressable
                                key={item.id}
                                onPress={() => setResolution(row.rowNumber, item.id)}
                                style={{
                                  borderWidth: 1,
                                  borderColor:
                                    selected
                                      ? item.tone === "warning"
                                        ? colors.warningBg
                                        : item.tone === "danger"
                                          ? colors.dangerBg
                                          : colors.border
                                      : colors.border,
                                  borderRadius: 999,
                                  paddingHorizontal: 9,
                                  paddingVertical: 5,
                                  backgroundColor: selected ? colors.secondaryBg : colors.background,
                                }}
                              >
                                <Text
                                  style={{
                                    color: selected ? colors.text : colors.muted,
                                    fontSize: 10,
                                    fontWeight: "700",
                                  }}
                                >
                                  {item.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <Text style={{ color: colors.muted, fontSize: 10 }}>
                          {RESOLUTION_OPTIONS.find((item) => item.id === decision)?.description}
                        </Text>
                        </>}
                      </View>
                    );
                  })}
                  {conflictRows.length > visibleConflicts ? (
                    <Button label={`Ver mais casos (${visibleConflicts} de ${conflictRows.length})`}
                      variant="outline" onPress={() => setVisibleConflicts((n) => n + 10)} />
                  ) : null}
                </View>
              ) : null}

              {!canApply ? (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.infoBg,
                    borderRadius: 8,
                    backgroundColor: colors.infoBg,
                    paddingVertical: 7,
                    paddingHorizontal: 8,
                  }}
                >
                  <Text style={{ color: colors.infoText, fontSize: 11, fontWeight: "700" }}>
                    {hasUnresolvedConflicts
                      ? "Resolva todos os conflitos para habilitar a aplicacao."
                      : "Nao ha linhas aplicaveis nesta previa."}
                  </Text>
                </View>
              ) : null}

              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <View style={{ minWidth: 150, flex: 1 }}>
                  <Button
                    label={`Importar ${estimatedApplyCount} alterações`}
                    variant="success"
                    onPress={() => void confirmApply()}
                    disabled={!canApply}
                    loading={applyLoading}
                  />
                </View>
              </View>
            </View>
          ) : null}
        </ScrollView>
      </View>
      )}
      {showWorkspace && summary ? (
        <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <GoAtletaIcon name="shield" color={colors.successText} size={16} />
            <Text style={{ color: colors.muted, flex: 1 }}>Somente documentos de fichas existentes serão atualizados. O histórico de cada atleta será preservado.</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", gap: 6 }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>{summary.update} {summary.update === 1 ? "cadastro apto" : "cadastros aptos"} · {summary.conflict + summary.error} em revisão</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button label="Cancelar" variant="outline" onPress={closeImport} disabled={applyLoading} />
              <Button label="Confirmar atualização" variant="primary" onPress={() => void confirmApply()} loading={applyLoading} disabled={!canApply || applyLoading} />
            </View>
          </View>
        </View>
      ) : null}
    </ModalSheet>
  );
}
