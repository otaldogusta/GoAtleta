import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { AccessibilityInfo, Image } from "react-native";
import { OrganizationDiscoveryCard } from "../OrganizationDiscoveryCard";
import { Pressable } from "../../../ui/Pressable";

jest.mock("expo-router", () => ({ Link: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {}, mode: "light" }) }));
jest.mock("../../../ui/confirm-dialog", () => ({ useConfirmDialog: () => ({ confirm: jest.fn() }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const avatar = "https://qa.example.test/avatar.jpg";
const cover = "https://qa.example.test/cover.jpg";
const previousCover = "https://qa.example.test/previous.jpg";
const unitCover = "https://qa.example.test/unit.jpg";
const units = [
  { key: "one", name: "Unidade com foto", coverUrl: unitCover, address: "", phone: "" },
  { key: "two", name: "Unidade sem foto", coverUrl: "", address: "", phone: "" },
];
let view: TestRenderer.ReactTestRenderer;

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
});

afterEach(() => {
  act(() => view.unmount());
  jest.restoreAllMocks();
});

const mount = async (props: Partial<React.ComponentProps<typeof OrganizationDiscoveryCard>> = {}) => {
  await act(async () => {
    view = TestRenderer.create(React.createElement(OrganizationDiscoveryCard, {
      organizationName: "Clube de Teste",
      loading: false,
      failed: false,
      onRetry: jest.fn(),
      ...props,
    }));
  });
};

const image = (uri: string) => view.root.findAllByType(Image).find(node => node.props.source?.uri === uri);

const select = (name: string) => {
  const button = view.root.findAllByType(Pressable).find(node => node.props.accessibilityLabel === `Ver ${name}`)!;
  act(() => button.props.onPress());
};

it("shows the branding alongside unit photos and uses the institution cover for units without a photo", async () => {
  await mount({ avatarUrl: avatar, institutionCoverUrl: cover, units });
  expect(image(avatar)).toBeDefined();
  expect(image(cover)?.props.accessibilityLabel).toBe("Foto de Clube de Teste");

  select("Unidade com foto");
  expect(image(unitCover)?.props.accessibilityLabel).toBe("Foto de Unidade com foto");
  expect(image(cover)).toBeUndefined();

  select("Unidade sem foto");
  expect(image(cover)?.props.accessibilityLabel).toBe("Foto de Clube de Teste");
  expect(image(avatar)).toBeDefined();
});

it("falls back to the previous discovery cover if the branding cover cannot load", async () => {
  await mount({ institutionCoverUrl: cover, profile: { coverUrl: previousCover, address: "", phone: "" } });
  expect(image(cover)).toBeDefined();
  act(() => image(cover)?.props.onError());
  expect(image(cover)).toBeUndefined();
  expect(image(previousCover)).toBeDefined();
});

it("opens the requested unit for a preview and still lets the viewer switch", async () => {
  await mount({ institutionCoverUrl: cover, units, initialUnitKey: "one" });
  expect(image(unitCover)?.props.accessibilityLabel).toBe("Foto de Unidade com foto");
  select("Unidade sem foto");
  expect(image(cover)?.props.accessibilityLabel).toBe("Foto de Clube de Teste");
});
