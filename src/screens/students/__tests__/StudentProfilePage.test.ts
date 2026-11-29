import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import type { ClassGroup, Student } from "../../../core/models";
import { StudentProfilePage } from "../StudentProfilePage";
import { getProfileStudentEnrollments } from "../../../db/students";
import { Pressable } from "../../../ui/Pressable";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
jest.mock("../../../auth/session", () => ({ getSessionIdentity: () => ({ userId: "u", generation: 1 }) }));
jest.mock("../../../db/client", () => ({ getReadCacheGeneration: () => 1 }));
jest.mock("../../../db/students", () => ({ getProfileStudentEnrollments: jest.fn() }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: { text: "#fff", muted: "#aaa", border: "#222", card: "#111", primaryBg: "#0f0" } }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));
jest.mock("react-native-svg", () => ({ __esModule: true, default: "Svg", Circle: "Circle", Path: "Path", Rect: "Rect" }));

const student = { id: "athlete", name: "Ana Atleta", age: 12, classId: "class", birthDate: "", membershipStatus: "active", guardianName: "Responsável", cpfMasked: "private-document", healthIssueNotes: "private-health" } as Student;
const classGroup = { id: "class", organizationId: "org", name: "Turma Azul", unit: "Central", daysOfWeek: [1, 3], startTime: "18:00", endTime: "19:00" } as ClassGroup;

it("opens the read-only profile and delegates editing, photo, class and message actions", async () => {
  jest.mocked(getProfileStudentEnrollments).mockResolvedValue([{ id: "e1", class_id: "old", status: "inactive" }, { id: "e2", class_id: "hidden", status: "inactive" }, { id: "e3", class_id: "second", status: "active" }]);
  const onBack = jest.fn(), onEdit = jest.fn(), onEditPhoto = jest.fn(), onMessage = jest.fn(), onManageClass = jest.fn();
  let view!: TestRenderer.ReactTestRenderer;
  await act(async () => { view = TestRenderer.create(React.createElement(StudentProfilePage, { student, classGroup, visibleClasses: [classGroup, { ...classGroup, id: "second", name: "Turma Laranja" }, { ...classGroup, id: "old", name: "Turma Verde" }, { ...classGroup, id: "hidden", organizationId: "other", name: "Outra instituição" }], organizationName: "Rede", organizationId: "org", canViewFinance: false, photoUri: null, onBack, onEdit, onEditPhoto, onMessage, onManageClass })); });
  const text = JSON.stringify(view.toJSON());
  expect(text).toContain("Ana Atleta");
  expect(text).toContain("Turma Azul");
  expect(text).toContain("Turma Laranja");
  expect(text).not.toContain("private-document");
  expect(text).not.toContain("private-health");
  expect(view.root.findAllByType("TextInput" as React.ElementType)).toHaveLength(0);
  for (const [label, callback] of [["Editar perfil", onEdit], ["Editar foto do perfil", onEditPhoto], ["Gerenciar turma do atleta", onManageClass], ["Mensagem", onMessage], ["Voltar", onBack]] as const) {
    act(() => view.root.findAll(n => n.props.accessibilityRole === "button" && n.props.accessibilityLabel === label && typeof n.props.onPress === "function")[0].props.onPress());
    expect(callback).toHaveBeenCalledTimes(1);
  }
  expect(text).toContain("Turmas atuais");
  expect(text).not.toContain("Turmas anteriores");
  expect(text).not.toContain("Turma Verde");
  expect(getProfileStudentEnrollments).toHaveBeenCalledWith("athlete", "org");
  await act(async () => { view.root.findAllByType(Pressable).filter(n => n.props.accessibilityRole === "tab")[1].props.onPress(); });
  expect(getProfileStudentEnrollments).toHaveBeenCalledWith("athlete", "org");
  expect(JSON.stringify(view.toJSON())).toContain("Turmas atuais");
  expect(JSON.stringify(view.toJSON())).toContain("Turmas anteriores");
  expect(JSON.stringify(view.toJSON())).toContain("Turma Verde");
  expect(JSON.stringify(view.toJSON())).not.toContain("Outra instituição");
  expect(JSON.stringify(view.toJSON())).toContain("Turma Azul");
  expect(JSON.stringify(view.toJSON())).not.toContain("Responsável");
  expect(view.root.findAll(n => n.props.accessibilityLabel === "Editar perfil na aba")).toHaveLength(0);
  expect(JSON.stringify(view.toJSON())).not.toContain("Financeiro");
  act(() => view.unmount());
});

it("shows the finance tab only to an authorized viewer", async () => {
  let view!: TestRenderer.ReactTestRenderer;
  await act(async () => { view = TestRenderer.create(React.createElement(StudentProfilePage, { student, classGroup, visibleClasses: [classGroup, { ...classGroup, id: "second", name: "Turma Laranja" }, { ...classGroup, id: "old", name: "Turma Verde" }, { ...classGroup, id: "hidden", organizationId: "other", name: "Outra instituição" }], organizationName: "Rede", organizationId: "org", canViewFinance: true, photoUri: null, onBack: jest.fn(), onEdit: jest.fn(), onEditPhoto: jest.fn(), onMessage: jest.fn(), onManageClass: jest.fn() })); });
  expect(JSON.stringify(view.toJSON())).toContain("Financeiro");
  act(() => view.unmount());
});
