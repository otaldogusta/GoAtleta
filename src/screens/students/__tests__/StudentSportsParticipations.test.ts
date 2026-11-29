import React from "react";
import { act, render, fireEvent, waitFor } from "@testing-library/react-native";
import { getStudentParticipations, removeStudentRedePlan, setStudentParticipation, type StudentParticipations } from "../../../api/student-participations";
import { StudentSportsParticipations } from "../components/StudentSportsParticipations";
import { useConfirmDialog } from "../../../ui/confirm-dialog";
import { useConfirmUndo } from "../../../ui/confirm-undo";
import { getProfileStudentEnrollments } from "../../../db/students";
import type { ClassGroup } from "../../../core/models";

jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/confirm-dialog", () => {
  const confirm = jest.fn();
  return { useConfirmDialog: () => ({ confirm }) };
});
jest.mock("../../../ui/confirm-undo", () => {
  const confirm = jest.fn();
  return { useConfirmUndo: () => ({ confirm }) };
});
jest.mock("../../../auth/session", () => ({ getSessionIdentity: () => ({ userId: "staff", generation: 1 }) }));
jest.mock("../../../db/client", () => ({ getReadCacheGeneration: () => 1 }));
jest.mock("../../../db/students", () => ({ getProfileStudentEnrollments: jest.fn() }));
jest.mock("../../../ui/AnchoredDropdown", () => ({
  AnchoredDropdown: ({ visible, children, interactiveRefs }: {
    visible: boolean; children: React.ReactNode;
    interactiveRefs: React.RefObject<{ measureInWindow: (resolve: (...values: number[]) => void) => void } | null>[];
  }) => {
    jest.requireActual("react").useEffect(() => {
      interactiveRefs[0].current = { measureInWindow: resolve => resolve(10, 10, 44, 44) };
    }, [interactiveRefs]);
    return visible ? children : null;
  },
}));
jest.mock("../../../api/student-participations", () => ({
  getStudentParticipations: jest.fn(), setStudentParticipation: jest.fn(), removeStudentRedePlan: jest.fn(),
}));

const data: StudentParticipations = { plans: ["Plano de base"], participations: [
  { modality: "futebol", category: "", source: "plan", plans: ["Plano de base"] },
  { modality: "voleibol", category: "Sub 13-15", source: "manual", plans: [] },
], excluded: [] };
const read = jest.mocked(getStudentParticipations);
const display = (editable?: boolean, classes?: ClassGroup[]) => render(
  React.createElement(StudentSportsParticipations, { studentId: "aluno", organizationId: "org", editable, classes }),
);
beforeEach(() => { jest.clearAllMocks(); read.mockResolvedValue(data); });

it("shows simultaneous modalities, category and source in the read-only profile", async () => {
  const view = display();
  expect(await view.findByText("Vôlei de quadra · Sub 13-15")).toBeTruthy();
  expect(view.getByText("Futebol")).toBeTruthy();
  expect(view.queryByText("Plano de base")).toBeNull();
  expect(view.getByText("Participações avulsas")).toBeTruthy();
  expect(view.getAllByText("Horário a definir")).toHaveLength(2);
  expect(view.queryByText("Adicionar participação")).toBeNull();
  expect(view.queryByText("Retirar")).toBeNull();
});

it("shows the schedule from an active matching class and ignores an ended enrollment", async () => {
  jest.mocked(getProfileStudentEnrollments).mockResolvedValue([
    { id: "e1", class_id: "current", status: "active" },
    { id: "e2", class_id: "previous", status: "inactive" },
  ]);
  const group = { organizationId: "org", modality: "voleibol", ageBand: "Sub 13-15", daysOfWeek: [1, 3],
    startTime: "17:00", endTime: "18:00" };
  const view = display(false, [
    { ...group, id: "current", name: "Equipe atual" },
    { ...group, id: "previous", name: "Equipe anterior" },
  ] as ClassGroup[]);
  expect(await view.findByText("Equipe atual · Seg, Qua · 17:00–18:00")).toBeTruthy();
  expect(view.queryByText(/Equipe anterior/)).toBeNull();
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

it("offers removal for standalone participation and only unlinking for a single-participation plan", async () => {
  const view = display(true);
  fireEvent.press(await view.findByRole("button", { name: "Ações da participação Vôlei de quadra · Sub 13-15" }), {});
  fireEvent.press(await view.findByRole("button", { name: "Retirar participação" }), {});
  expect(setStudentParticipation).not.toHaveBeenCalled();
  const confirm = jest.mocked(useConfirmDialog().confirm);
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ tone: "danger", title: "Retirar participação?" }));
  await act(async () => { await confirm.mock.calls[0][0].onConfirm?.(); });
  await waitFor(() => expect(setStudentParticipation).toHaveBeenCalledWith("org", "aluno", { modality: "voleibol", category: "Sub 13-15", source: "manual", plans: [] }, "automatic"));
  const openPlanMenu = async () => {
    fireEvent.press(await view.findByRole("button", { name: "Ações da participação Futebol" }), {});
    expect(view.queryByRole("button", { name: "Retirar participação" })).toBeNull();
    fireEvent.press(await view.findByRole("button", { name: "Desvincular plano" }), {});
  };
  await openPlanMenu();
  expect(removeStudentRedePlan).not.toHaveBeenCalled();
  const confirmUndo = jest.mocked(useConfirmUndo().confirm);
  expect(confirmUndo).toHaveBeenCalledWith(expect.objectContaining({ title: "Desvincular plano?" }));
  const pending = confirmUndo.mock.calls[0][0];
  await act(async () => { pending.onOptimistic(); await pending.onUndo(); });
  expect(removeStudentRedePlan).not.toHaveBeenCalled();
  await openPlanMenu();
  await act(async () => { await confirmUndo.mock.calls[1][0].onConfirm(); });
  await waitFor(() => expect(removeStudentRedePlan).toHaveBeenCalledWith("org", "aluno", "Plano de base"));
});
