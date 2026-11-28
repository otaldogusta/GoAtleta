import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import type { ClassGroup } from "../../../core/models";
import { getOwnStudentClassHistory, getProfileStudentEnrollments } from "../../../db/students";
import { StudentClassHistoryTab } from "../StudentClassHistoryTab";

jest.mock("../../../auth/session", () => ({ getSessionIdentity: () => ({ userId: "u", generation: 1 }) }));
jest.mock("../../../db/client", () => ({ getReadCacheGeneration: () => 1 }));
jest.mock("../../../db/students", () => ({ getOwnStudentClassHistory: jest.fn(), getProfileStudentEnrollments: jest.fn() }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));

const student = { id: "s", classId: "a", membershipStatus: "active" as const };
const classes = [{ id: "a", name: "Atual", unit: "Pinhais", organizationId: "org" }] as ClassGroup[];

test("perfil próprio usa a projeção autorizada, inclusive para turma anterior fora do catálogo atual", async () => {
  jest.mocked(getOwnStudentClassHistory).mockResolvedValueOnce([
    { class_id: "a", class_name: "Atual", unit: "Pinhais", status: "active" },
    { class_id: "p", class_name: "Anterior", unit: "Rede Esportes Pinhais", status: "inactive" },
  ]);
  const view = render(React.createElement(StudentClassHistoryTab, { ownProfile: true, student, organizationId: "org", classes }));
  await view.findByText("Anterior");
  expect(view.getByText("Pinhais")).toBeTruthy();
  expect(view.getByText("Rede Esportes Pinhais")).toBeTruthy();
  expect(getOwnStudentClassHistory).toHaveBeenCalledWith("s", "org");
  expect(getProfileStudentEnrollments).not.toHaveBeenCalled();
});

test("falha permite nova tentativa e matrícula encerrada prevalece sobre a turma primária legada", async () => {
  jest.mocked(getProfileStudentEnrollments).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([
    { id: "e", class_id: "a", status: "inactive" },
  ]);
  const view = render(React.createElement(StudentClassHistoryTab, { student, organizationId: "org", classes }));
  const retry = await view.findByText("Tentar novamente");
  await act(async () => { fireEvent.press(retry); });
  expect(view.getByText("Sem turma")).toBeTruthy();
  expect(view.getByText("Atual")).toBeTruthy();
});

test("troca do catálogo descarta linhas anteriores enquanto a nova leitura está pendente", async () => {
  const enrollments = jest.mocked(getProfileStudentEnrollments);
  enrollments.mockResolvedValueOnce([{ id: "e", class_id: "a", status: "active" }]);
  let finish!: (rows: Awaited<ReturnType<typeof getProfileStudentEnrollments>>) => void;
  enrollments.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const view = render(React.createElement(StudentClassHistoryTab, { student, organizationId: "org", classes }));
  await view.findByText("Atual");
  view.rerender(React.createElement(StudentClassHistoryTab, { student, organizationId: "org", classes: [] }));
  expect(view.queryByText("Atual")).toBeNull();
  expect(view.getByText("Carregando turmas...")).toBeTruthy();
  await act(async () => { finish([{ id: "e", class_id: "a", status: "active" }]); });
  expect(view.getByText("Sem turma")).toBeTruthy();
});
