import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { TextInput } from "react-native";
import { getRedePlanClassIds, getRedePlanParticipations, setRedePlanClassIds, setRedePlanParticipations } from "../../../../api/student-participations";
import { getClasses } from "../../../../db/classes";
import type { ClassGroup } from "../../../../core/models";
import { CompactSelect } from "../../../../ui/CompactSelect";
import { Button } from "../../../../ui/Button";
import { SportPlanRuleEditor } from "../SportPlanRuleEditor";

jest.mock("expo-router", () => ({ usePathname: () => "/coord/students" }));
jest.mock("../../../../api/student-participations", () => ({
  getRedePlanParticipations: jest.fn(), setRedePlanParticipations: jest.fn(),
  getRedePlanClassIds: jest.fn(), setRedePlanClassIds: jest.fn(),
}));
jest.mock("../../../../db/classes", () => ({ getClasses: jest.fn() }));
jest.mock("../../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));

it("acrescenta uma categoria a um plano e preserva as atividades anteriores", async () => {
  const initial = [{ modality: "futebol", category: "" }];
  jest.mocked(getRedePlanParticipations).mockResolvedValue(initial);
  jest.mocked(setRedePlanParticipations).mockResolvedValue(undefined);
  const onSaved = jest.fn();
  let view!: TestRenderer.ReactTestRenderer;
  await act(async () => { view = TestRenderer.create(React.createElement(SportPlanRuleEditor, { organizationId: "org", plan: "Plano duplo", onSaved })); });
  const radios = view.root.findAllByProps({ accessibilityRole: "radio" });
  const volleyball = radios.find(node => node.findAll(child => child.props.children === "Vôlei de quadra").length)!;
  await act(async () => { volleyball.props.onPress(); });
  await act(async () => { view.root.findByType(TextInput).props.onChangeText("Sub 15"); });
  const button = (label: string) => view.root.findAllByType(Button).find(node => node.props.label === label)!;
  await act(async () => { button("Adicionar à regra").props.onPress(); });
  await act(async () => { await button("Salvar regra do plano").props.onPress(); });
  expect(setRedePlanParticipations).toHaveBeenCalledWith("org", "Plano duplo", [...initial, { modality: "voleibol", category: "Sub 15" }], initial);
  expect(onSaved).toHaveBeenCalledTimes(1);
  await act(async () => { view.unmount(); });
});

it("salva as turmas selecionadas com a versão lida e informa quando há duas opções", async () => {
  jest.mocked(getRedePlanParticipations).mockResolvedValue([{ modality: "voleibol", category: "Iniciação" }]);
  jest.mocked(getRedePlanClassIds).mockResolvedValue(["turma-a"]);
  jest.mocked(getClasses).mockResolvedValue([
    { id: "turma-a", organizationId: "org", name: "Iniciação A", modality: "voleibol", unit: "Centro", daysOfWeek: [1], startTime: "09:00", endTime: "10:00" },
    { id: "turma-b", organizationId: "org", name: "Iniciação B", modality: "voleibol", unit: "Centro", daysOfWeek: [2], startTime: "14:00", endTime: "15:00" },
    { id: "futebol", organizationId: "org", name: "Futebol", modality: "futebol", unit: "Centro", daysOfWeek: [1], startTime: "09:00", endTime: "10:00" },
  ] as ClassGroup[]);
  const onSaved = jest.fn();
  let view!: TestRenderer.ReactTestRenderer;
  await act(async () => { view = TestRenderer.create(React.createElement(SportPlanRuleEditor, { organizationId: "org", plan: "Iniciação", onSaved })); });
  const button = (label: string) => view.root.findAllByType(Button).find(node => node.props.label === label)!;
  await act(async () => { button("Configurar turmas do plano").props.onPress(); });
  const select = view.root.findByType(CompactSelect);
  expect(select.props.options.map((option: { value: string }) => option.value)).toEqual(["", "turma-b"]);
  await act(async () => { select.props.onChange("turma-b"); });
  expect(JSON.stringify(view.toJSON())).toContain("Mais de uma turma possível");
  await act(async () => { button("Salvar turmas do plano").props.onPress(); });
  expect(setRedePlanClassIds).toHaveBeenCalledWith("org", "Iniciação", ["turma-a", "turma-b"], ["turma-a"]);
  expect(onSaved).toHaveBeenCalledTimes(1);
  await act(async () => { view.unmount(); });
});
