import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { listStudentsSyncRuns, type StudentImportFunctionResult, type StudentImportRow, type StudentImportRun } from "../../../services/students-sync-service";
import { Button } from "../../../ui/Button";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { useAppTheme } from "../../../ui/app-theme";
import { exportWorkbookXlsx } from "../../../utils/export-xlsx";
import { documentFieldLabels, documentReviewReasons } from "./document-preview-details";

const statuses = { preview: "Prévia", applied: "Concluída", failed: "Falha", partial: "Parcial" };

export function ImportHistorySummary({ organizationId }: { organizationId: string }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [runs, setRuns] = useState<StudentImportRun[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    let current = true;
    setRuns(null);
    setError(false);
    listStudentsSyncRuns(organizationId, 20).then(
      (records) => { if (current) setRuns(records); },
      () => { if (current) setError(true); }
    );
    return () => { current = false; };
  }, [open, organizationId]);
  return (
    <View style={{ gap: 6 }}>
      <Button variant="ghost" label={open ? "Ocultar histórico" : "Histórico de importações"} onPress={() => setOpen(!open)} />
      {open && (!runs?.length || error) ? (
        <Text style={{ color: colors.muted }}>{error ? "Não foi possível consultar o histórico." : runs ? "Nenhuma importação registrada." : "Consultando histórico…"}</Text>
      ) : null}
      {open && runs?.map((run) => (
        <View key={run.id} style={{ paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}>
          <Text style={{ color: colors.text, fontWeight: "700" }}>{statuses[run.status]} · {new Date(run.appliedAt ?? run.createdAt).toLocaleString("pt-BR")}</Text>
          <Text style={{ color: colors.muted }}>{run.sourceFilename || "Importação de alunos"}{run.summary ? ` · ${run.summary.totalRows} registros` : ""}</Text>
        </View>
      ))}
    </View>
  );
}

export function DocumentImportReceipt({ result, preview, sourceRows, onClose }: {
  result: StudentImportFunctionResult;
  preview: StudentImportFunctionResult;
  sourceRows: ReadonlyMap<number, StudentImportRow>;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const saveReport = async () => {
    setSaving(true);
    setFailed(false);
    try {
      // An idempotent acknowledgement can omit rows after the same plan was applied.
      const decisions = result.idempotent && !result.rows.length ? preview.rows : result.rows;
      await exportWorkbookXlsx({
        fileName: "Resultado da atualização cadastral.xlsx",
        sheets: [{
          name: "Conferência",
          rows: [
            ["Registro", "Atleta", "Resultado", "Campos atualizados", "Motivo da revisão"],
            ...decisions.map((row) => [
              row.rowNumber, sourceRows.get(row.rowNumber)?.name ?? "",
              row.action === "update" ? "Atualizado" : row.action === "skip" ? "Sem alteração" : "Para revisão",
              (row.fields ?? []).map((field) => documentFieldLabels[field] ?? "Documento").join(" · "),
              row.flags.map((flag) => documentReviewReasons[flag] ?? "Conferir a ficha.").join(" "),
            ]),
          ],
          options: { freezeHeaderRow: true, autoFilterHeaderRow: true, columnWidths: [12, 40, 20, 44, 70] },
        }],
        assertCurrent: () => { if (!active.current) throw new Error("Conferência encerrada."); },
      });
    } catch {
      if (active.current) setFailed(true);
    } finally {
      if (active.current) setSaving(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.text, fontWeight: "700" }}>Atualização concluída</Text>
      <Text style={{ color: colors.text }}>{result.summary.update} cadastros atualizados · {result.summary.conflict + result.summary.error} para revisão · {result.summary.skip} sem alteração</Text>
      {failed && <Text style={{ color: colors.dangerText }}>Não foi possível gerar o relatório. Tente novamente.</Text>}
      <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <Button label="Baixar relatório" variant="outline" onPress={() => void saveReport()} loading={saving} disabled={saving} />
        <Button label="Concluir" onPress={onClose} />
      </View>
    </View>
  );
}
