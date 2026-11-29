import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { OrganizationNameField } from "../OrganizationNameField";
import { Button } from "../../../ui/Button";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mockRename = jest.fn();
const mockNotify = jest.fn();
let mockName = "Instituição QA";
let mockAllowed = true;
jest.mock("../../../providers/organization-context", () => ({
  useOrganization: () => ({
    activeOrganization: { id: "org-qa", name: mockName },
    canRenameActiveOrganization: mockAllowed,
    renameOrganization: mockRename,
  }),
}));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/save-toast", () => ({ useSaveToast: () => ({ showSaveToast: mockNotify }) }));

const element = () => React.createElement(OrganizationNameField, { organizationId: "org-qa", visible: true });
let renderer: TestRenderer.ReactTestRenderer;
const field = () => renderer.root.findAll(node => node.props.accessibilityLabel === "Nome oficial da instituição" && typeof node.props.onChangeText === "function")[0];
const save = () => renderer.root.findByType(Button);
beforeEach(() => {
  jest.resetAllMocks();
  mockName = "Instituição QA";
  mockAllowed = true;
  act(() => { renderer = TestRenderer.create(element()); });
});
afterEach(() => act(() => renderer.unmount()));

it("saves a changed name in the active organization and uses the updated provider baseline", async () => {
  expect(save().props.disabled).toBe(true);
  act(() => field().props.onChangeText("   "));
  expect(save().props.disabled).toBe(true);
  act(() => field().props.onChangeText("  Escola QA  "));
  mockRename.mockImplementation(async (_id, name) => { mockName = name; return name; });
  await act(async () => { save().props.onPress(); });
  expect(mockRename).toHaveBeenCalledWith("org-qa", "Escola QA");
  act(() => renderer.update(element()));
  expect(field().props.value).toBe("Escola QA");
  expect(save().props.disabled).toBe(true);
});

it("keeps the draft after failure and exposes only the official name without permission", async () => {
  act(() => field().props.onChangeText("Outra escola"));
  mockRename.mockRejectedValue(new Error("network"));
  await act(async () => { save().props.onPress(); });
  expect(field().props.value).toBe("Outra escola");
  expect(JSON.stringify(renderer.toJSON())).toContain("Não foi possível salvar o nome");
  expect(save().props.disabled).toBe(false);
  mockAllowed = false;
  act(() => renderer.update(element()));
  expect(renderer.root.findAllByType(Button)).toHaveLength(0);
  expect(JSON.stringify(renderer.toJSON())).toContain("Instituição QA");
});
