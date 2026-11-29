import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { TextInput } from "react-native";

import type { ThemeColors } from "../../../../ui/app-theme";
import { listRegisteredOrganizationUnits } from "../../../../db/organization-profile";
import {
  buildExistingUnitOptions,
  ClassUnitAutocomplete,
  filterExistingUnitOptions,
} from "../ClassUnitAutocomplete";

jest.mock("../../../../db/organization-profile", () => ({ listRegisteredOrganizationUnits: jest.fn() }));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactRuntime = jest.requireActual("react");
    return ReactRuntime.createElement("Ionicons", props);
  },
}));

jest.mock("../../../../ui/AnchoredDropdown", () => ({
  AnchoredDropdown: ({ visible, children, ...props }: Record<string, unknown>) => {
    const ReactRuntime = jest.requireActual("react");
    return ReactRuntime.createElement(
      "AnchoredDropdown",
      { ...props, visible },
      visible ? children : null
    );
  },
}));

jest.mock("../../../../ui/use-collapsible", () => ({
  useCollapsibleAnimation: (open: boolean) => ({
    animatedStyle: { opacity: open ? 1 : 0 },
    isVisible: open,
  }),
}));

const colors = {
  background: "#0f172a",
  border: "#253247",
  card: "#111827",
  inputText: "#f8fafc",
  muted: "#94a3b8",
  placeholder: "#64748b",
  primaryBg: "#22c55e",
  primaryText: "#052e16",
  text: "#f8fafc",
} as ThemeColors;

describe("ClassUnitAutocomplete", () => {
  it("suggests registered units before their first class and discards responses from previous organizations", async () => {
    let finishFirst!: (names: string[]) => void;
    jest.mocked(listRegisteredOrganizationUnits)
      .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce(["Nova sede"]);
    const field = (organizationId: string) => React.createElement(ClassUnitAutocomplete, {
      colors, organizationId, value: "", units: ["Centro"], onChangeText: jest.fn(),
    });
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => { renderer = TestRenderer.create(field("org-a")); });
    act(() => renderer.root.findByType(TextInput).props.onFocus());
    await act(async () => { renderer.update(field("org-b")); });
    await act(async () => { finishFirst(["Sede anterior"]); });
    expect(renderer.root.findByProps({ accessibilityLabel: "Usar unidade Nova sede" })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: "Usar unidade Centro" })).toBeTruthy();
    expect(renderer.root.findAllByProps({ accessibilityLabel: "Usar unidade Sede anterior" })).toHaveLength(0);
    act(() => renderer.unmount());
  });
  test("supports autofocus and prevents the suggestion picker while disabled", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => { renderer = TestRenderer.create(React.createElement(ClassUnitAutocomplete, {
      colors, value: "Centro", units: ["Centro"], onChangeText: jest.fn(), autoFocus: true, disabled: true,
    })); });
    const input = renderer.root.findByType(TextInput);
    expect(input.props.autoFocus).toBe(true); expect(input.props.editable).toBe(false);
    act(() => input.props.onFocus());
    expect(renderer.root.findByType("AnchoredDropdown" as React.ElementType).props.visible).toBe(false);
    act(() => renderer.unmount());
  });
  it("deduplicates units and ignores the placeholder unit", () => {
    expect(
      buildExistingUnitOptions([
        "Rede Esperança",
        "rede esperanca",
        " UniBrasil ",
        "Sem unidade",
        "",
      ])
    ).toEqual(["Rede Esperança", "UniBrasil"]);
  });

  it("filters existing units ignoring accents and casing", () => {
    expect(
      filterExistingUnitOptions(
        ["Cidadania Boa Vista", "Rede Esperança", "UniBrasil"],
        "esperanca"
      )
    ).toEqual(["Rede Esperança"]);
  });

  it("shows matching units while typing and applies the selected value", () => {
    const onChangeText = jest.fn();
    let renderer: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        React.createElement(ClassUnitAutocomplete, {
          colors,
          value: "",
          units: ["Cidadania Boa Vista", "Rede Esperança", "UniBrasil"],
          onChangeText,
        })
      );
    });

    const input = renderer!.root.findByType(TextInput);
    act(() => input.props.onFocus());
    expect(renderer!.root.findAllByProps({ children: "Unidades existentes" })).toHaveLength(0);
    const dropdown = renderer!.root.findByType("AnchoredDropdown");
    expect(dropdown.props).toEqual(
      expect.objectContaining({ visible: true, container: null })
    );
    expect(
      renderer!.root.findByProps({ accessibilityLabel: "Sugestões de unidades existentes" })
    ).toBeTruthy();
    expect(
      renderer!.root.findByProps({ accessibilityLabel: "Usar unidade Rede Esperança" })
    ).toBeTruthy();

    act(() => input.props.onChangeText("rede"));
    expect(onChangeText).toHaveBeenLastCalledWith("rede");

    const option = renderer!.root.findByProps({
      accessibilityLabel: "Usar unidade Rede Esperança",
    });
    act(() => option.props.onPress());
    expect(onChangeText).toHaveBeenLastCalledWith("Rede Esperança");
  });

  it("keeps keyboard activation available when there is no pointer press", () => {
    const onChangeText = jest.fn();
    let renderer: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        React.createElement(ClassUnitAutocomplete, {
          colors,
          value: "rede",
          units: ["Rede Esperança"],
          onChangeText,
        })
      );
    });

    const input = renderer!.root.findByType(TextInput);
    act(() => input.props.onFocus());
    const option = renderer!.root.findByProps({
      accessibilityLabel: "Usar unidade Rede Esperança",
    });
    act(() => option.props.onPress());
    expect(onChangeText).toHaveBeenLastCalledWith("Rede Esperança");
  });

  it("keeps a typed training space editable until it is explicitly confirmed", () => {
    const onChangeText = jest.fn();
    let renderer: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        React.createElement(ClassUnitAutocomplete, {
          colors,
          value: "",
          units: ["Quadra 1"],
          onChangeText,
          label: "Quadra / espaço",
          showValueAsBadge: true,
        })
      );
    });

    const input = renderer!.root.findByType(TextInput);
    act(() => input.props.onChangeText("s"));
    act(() => {
      renderer!.update(
        React.createElement(ClassUnitAutocomplete, {
          colors,
          value: "s",
          units: ["Quadra 1"],
          onChangeText,
          label: "Quadra / espaço",
          showValueAsBadge: true,
        })
      );
    });

    expect(renderer!.root.findByType(TextInput)).toBeTruthy();
    expect(onChangeText).toHaveBeenLastCalledWith("s");

    const createOption = renderer!.root.findByProps({
      accessibilityLabel: "Cadastrar quadra / espaço s",
    });
    act(() => createOption.props.onPress());

    expect(renderer!.root.findAllByType(TextInput)).toHaveLength(0);
    expect(renderer!.root.findByProps({ children: "s" })).toBeTruthy();
  });
});
