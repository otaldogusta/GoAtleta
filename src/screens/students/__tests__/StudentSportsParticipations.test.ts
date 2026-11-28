import React from "react";
import { render, fireEvent, waitFor } from "@testing-library/react-native";
import { getStudentParticipations, removeStudentRedePlan, setStudentParticipation, type StudentParticipations } from "../../../api/student-participations";
import { StudentSportsParticipations } from "../components/StudentSportsParticipations";

jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../auth/session", () => ({ getSessionIdentity: () => ({ userId: "staff", generation: 1 }) }));
jest.mock("../../../db/client", () => ({ getReadCacheGeneration: () => 1 }));
jest.mock("../../../api/student-participations", () => ({
  getStudentParticipations: jest.fn(), setStudentParticipation: jest.fn(), removeStudentRedePlan: jest.fn(),
}));

const data: StudentParticipations = { plans: ["Plano de base"], participations: [
  { modality: "futebol", category: "", source: "plan", plans: ["Plano de base"] },
  { modality: "voleibol", category: "Sub 13-15", source: "manual", plans: [] },
], excluded: [] };
const read = jest.mocked(getStudentParticipations);
const display = (editable?: boolean) => render(React.createElement(StudentSportsParticipations, { studentId: "aluno", organizationId: "org", editable }));
beforeEach(() => { jest.clearAllMocks(); read.mockResolvedValue(data); });

it("shows simultaneous modalities, category and source in the read-only profile", async () => {
  const view = display();
  expect(await view.findByText("Vôlei de quadra · Sub 13-15")).toBeTruthy();
  expect(view.getByText("Futebol")).toBeTruthy();
  expect(view.getByText("Pelo plano · Plano de base")).toBeTruthy();
  expect(view.getByText("Pela coordenação")).toBeTruthy();
  expect(view.queryByText("Adicionar participação")).toBeNull();
  expect(view.queryByText("Retirar")).toBeNull();
});

it("restricts manual changes to the selected modality/category and refuses duplicates", async () => {
  const view = display(true);
  fireEvent.press(await view.findByText("Adicionar participação"), {});
  fireEvent.press(view.getByRole("button", { name: "Futebol" }), {});
  expect(view.getByRole("button", { name: "Salvar participação" })).toBeDisabled();
  fireEvent.changeText(view.getByLabelText("Categoria (opcional)"), "Sub 17");
  fireEvent.press(view.getByRole("button", { name: "Salvar participação" }), {});
  await waitFor(() => expect(setStudentParticipation).toHaveBeenCalledWith("org", "aluno", { modality: "futebol", category: "Sub 17" }, "include"));
  await waitFor(() => expect(view.queryByText("Salvar participação")).toBeNull());
});

it("lets coordination suppress a plan participation and requires confirmation to remove its plan", async () => {
  const view = display(true);
  fireEvent.press(await view.findByRole("button", { name: "Retirar Futebol" }), {});
  await waitFor(() => expect(setStudentParticipation).toHaveBeenCalledWith("org", "aluno", { modality: "futebol", category: "", source: "plan", plans: ["Plano de base"] }, "exclude"));
  await waitFor(() => expect(view.getByRole("button", { name: "Desvincular plano Plano de base" })).toBeEnabled());
  fireEvent.press(view.getByRole("button", { name: "Desvincular plano Plano de base" }), {});
  expect(removeStudentRedePlan).not.toHaveBeenCalled();
  fireEvent.press(view.getByRole("button", { name: "Confirmar desvínculo" }), {});
  await waitFor(() => expect(removeStudentRedePlan).toHaveBeenCalledWith("org", "aluno", "Plano de base"));
});
