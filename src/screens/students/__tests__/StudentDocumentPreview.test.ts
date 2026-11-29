import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import type { StudentImportFunctionResult, StudentImportPlannedRow, StudentImportRow } from "../../../api/student-import";
import { StudentDocumentPreview } from "../modals/StudentDocumentPreview";

jest.mock("expo-router", () => ({ usePathname: () => "/coord/students" }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));

jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));

test("permite buscar, abrir e fechar fichas dos dois grupos sem expor o documento integral", () => {
  const rows: StudentImportPlannedRow[] = Array.from({ length: 430 }, (_, index) => ({
    rowNumber: index + 1, action: index < 384 ? "update" : "conflict",
    matchedBy: null, confidence: index < 384 ? "high" : "low",
    studentId: null, classId: null, className: null, conflicts: null, errorMessage: null,
    flags: index < 384 ? [] : ["DOCUMENT_HOLDER_REVIEW"],
    fields: index < 384 ? [index % 2 === 0 ? "guardian" : "rg"] : [],
  }));
  const result: StudentImportFunctionResult = {
    status: "preview", mode: "preview", runId: "synthetic", sourceSha256: "", idempotent: false, documentsOnly: true, rows,
    summary: { totalRows: 430, create: 0, update: 384, conflict: 46, skip: 0, error: 0,
      confidenceHigh: 384, confidenceMedium: 0, confidenceLow: 46, flags: { DOCUMENT_HOLDER_REVIEW: 46 } },
  };
  const sourceRowsByNumber = new Map<number, StudentImportRow>(rows.map(row => [
    row.rowNumber, { name: `Atleta de teste ${row.rowNumber}`, rg: "990123456" },
  ]));
  const view = render(React.createElement(StudentDocumentPreview, {
    result, sourceRowsByNumber, fileName: "Conferência.csv", onReplace: jest.fn(),
  }));
  const search = () => view.getByPlaceholderText("Buscar atleta");
  const row = (n: number) => view.getByRole("button", { name: `Conferir Atleta de teste ${n}, registro ${n}` });
  expect(view.queryByText("Cadastro atual")).toBeNull();
  fireEvent.changeText(search(), "teste 384");
  fireEvent.press(row(384), {});
  expect(view.getByText("Cadastro atual")).toBeTruthy();
  expect(view.getByText("Após atualização")).toBeTruthy();
  expect(view.getByText("••••••56")).toBeTruthy();
  expect(view.queryByText(/990123456/)).toBeNull();
  fireEvent.press(row(384), {});
  expect(view.queryByText("Cadastro atual")).toBeNull();
  fireEvent.changeText(search(), "inexistente");
  expect(view.queryByText("Atleta de teste 384")).toBeNull();
  fireEvent.changeText(search(), "");
  fireEvent.press(view.getByRole("tab", { name: "Revisão (46)" }), {});
  fireEvent.changeText(search(), "teste 430");
  fireEvent.press(row(430), {});
  expect(view.getByText("Motivo da revisão")).toBeTruthy();
  expect(view.queryByText(/990123456/)).toBeNull();
  fireEvent.changeText(search(), "");
  fireEvent.press(view.getByRole("tab", { name: "Atualizações (384)" }), {});
  expect(row(1)).toBeTruthy();
});
