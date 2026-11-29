import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { listStudentsSyncRuns, type StudentImportFunctionResult } from "../../../services/students-sync-service";
import { exportWorkbookXlsx } from "../../../utils/export-xlsx";
import { DocumentImportReceipt, ImportHistorySummary } from "../modals/StudentImportOutcome";

jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../services/students-sync-service", () => ({ listStudentsSyncRuns: jest.fn() }));
jest.mock("../../../utils/export-xlsx", () => ({ exportWorkbookXlsx: jest.fn() }));

test("o histórico consulta a organização somente quando aberto", async () => {
  jest.mocked(listStudentsSyncRuns).mockResolvedValue([]);
  const ui = render(React.createElement(ImportHistorySummary, { organizationId: "org-teste" }));
  expect(listStudentsSyncRuns).not.toHaveBeenCalled();
  fireEvent.press(ui.getByRole("button", { name: "Histórico de importações" }));
  await ui.findByText("Nenhuma importação registrada.");
  expect(listStudentsSyncRuns).toHaveBeenCalledWith("org-teste", 20);
});

test("repetir a confirmação exporta o plano já aplicado, sem valores dos documentos", async () => {
  const preview: StudentImportFunctionResult = {
    documentsOnly: true, runId: "synthetic", mode: "preview", status: "preview", sourceSha256: "", idempotent: false,
    summary: { totalRows: 1, update: 1, create: 0, skip: 0, error: 0, conflict: 0, confidenceHigh: 1, confidenceMedium: 0, confidenceLow: 0, flags: {} },
    rows: [{ rowNumber: 1, action: "update", studentId: null, classId: null, className: null, flags: [], fields: ["cpf"],
      matchedBy: "document_identity", confidence: "high", conflicts: null, errorMessage: null }],
  };
  const ui = render(React.createElement(DocumentImportReceipt, {
    preview, result: { ...preview, mode: "apply", status: "applied", rows: [], idempotent: true },
    sourceRows: new Map([[1, { name: "Atleta fictício", athleteCpf: "documento-privado" }]]), onClose: jest.fn(),
  }));
  fireEvent.press(ui.getByRole("button", { name: "Baixar relatório" }));
  await waitFor(() => expect(exportWorkbookXlsx).toHaveBeenCalled());
  const report = jest.mocked(exportWorkbookXlsx).mock.calls[0][0].sheets[0].rows;
  expect(report[1]).toEqual([1, "Atleta fictício", "Atualizado", "CPF do atleta", ""]);
  expect(JSON.stringify(report)).not.toContain("documento-privado");
});
