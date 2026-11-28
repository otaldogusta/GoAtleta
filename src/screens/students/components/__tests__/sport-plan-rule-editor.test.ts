import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { TextInput } from "react-native";
import { getRedePlanParticipations, setRedePlanParticipations } from "../../../../api/student-participations";
import { Button } from "../../../../ui/Button";
import { SportPlanRuleEditor } from "../SportPlanRuleEditor";

jest.mock("../../../../api/student-participations", () => ({
  getRedePlanParticipations: jest.fn(), setRedePlanParticipations: jest.fn(),
}));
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
