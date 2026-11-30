import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { StudentAdditionalGuardians } from "../components/StudentAdditionalGuardians";
import { addAdditionalGuardian, listAdditionalGuardians } from "../../../api/student-additional-guardians";

jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../auth/session", () => ({ getSessionIdentity: () => ({ userId: "staff", generation: 1 }) }));
jest.mock("../../../db/client", () => ({ getReadCacheGeneration: () => 1 }));
jest.mock("../../../api/student-additional-guardians", () => ({
  ...jest.requireActual("../../../api/student-additional-guardians"), listAdditionalGuardians: jest.fn(), addAdditionalGuardian: jest.fn(),
}));
const list = jest.mocked(listAdditionalGuardians);
const add = jest.mocked(addAdditionalGuardian);
const parent = { id: "second", name: "Familiar Teste", cpfSuffix: "4725" };
beforeEach(() => { jest.clearAllMocks(); });

it("mounts the action alongside the principal in the guardian edit section", () => {
  const modal = readFileSync(resolve(__dirname, "../modals/StudentEditModal.tsx"), "utf8");
  const guardianStart = modal.indexOf('{openEditSection === "guardian" ? (');
  expect(guardianStart).toBeGreaterThanOrEqual(0);
  const section = modal.slice(guardianStart);
  expect(section).toContain("Nome do responsável principal");
  expect(section).toContain('showEditModal && openEditSection === "guardian" && canManageGuardians');
  expect(section).toContain("<StudentAdditionalGuardians organizationId={operationalStudent.organizationId} studentId={operationalStudent.id}");
  expect(readFileSync(resolve(__dirname, "../StudentProfilePage.tsx"), "utf8")).not.toContain("StudentAdditionalGuardians");
});

it("adds a registry contact and clears the CPF after saving; the result displays only its suffix", async () => {
  list.mockResolvedValueOnce([]).mockResolvedValueOnce([parent]);
  add.mockResolvedValueOnce(parent);
  const view = render(React.createElement(StudentAdditionalGuardians, { organizationId: "org", studentId: "athlete" }));
  fireEvent.press(await view.findByRole("button", { name: "Adicionar responsável" }), {});
  const save = () => view.getByRole("button", { name: "Salvar responsável" });
  expect(save()).toBeDisabled();
  fireEvent.changeText(view.getByLabelText("Nome completo do responsável adicional"), parent.name);
  fireEvent.changeText(view.getByLabelText("CPF do responsável adicional"), "52998224725");
  fireEvent.press(save(), {});
  await waitFor(() => expect(view.getByText("CPF com final 4725")).toBeTruthy());
  expect(add).toHaveBeenCalledWith({ organizationId: "org", studentId: "athlete" }, "Familiar Teste", "529.982.247-25", expect.any(Function));
  expect(view.queryByLabelText("CPF do responsável adicional")).toBeNull();
  expect(JSON.stringify(view.toJSON())).not.toContain("529.982.247-25");
});

it("dismisses stale reads after switching profiles and discards the previous input", async () => {
  let finish!: (value: typeof parent[]) => void;
  list.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce([]);
  const view = render(React.createElement(StudentAdditionalGuardians, { organizationId: "org", studentId: "first" }));
  view.rerender(React.createElement(StudentAdditionalGuardians, { organizationId: "org", studentId: "second" }));
  await act(async () => { finish([parent]); });
  expect(await view.findByRole("button", { name: "Adicionar responsável" })).toBeTruthy();
  expect(view.queryByText(parent.name)).toBeNull();
  fireEvent.press(view.getByRole("button", { name: "Adicionar responsável" }), {});
  fireEvent.changeText(view.getByLabelText("Nome completo do responsável adicional"), parent.name);
  list.mockResolvedValueOnce([]);
  view.rerender(React.createElement(StudentAdditionalGuardians, { organizationId: "other", studentId: "second" }));
  expect(await view.findByRole("button", { name: "Adicionar responsável" })).toBeTruthy();
  expect(view.queryByLabelText("Nome completo do responsável adicional")).toBeNull();
});
