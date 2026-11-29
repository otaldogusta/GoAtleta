import React from "react";
import { Platform } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { OrganizationUnitProfile } from "../OrganizationUnitProfile";
import type { InlineUnitLocation } from "../OrganizationUnitPlaceEditor";
import { Button } from "../../../ui/Button";
import type { OrganizationUnitProfile as SavedProfile } from "../../../db/organization-unit-profile";
import { launchImageLibraryAsync } from "expo-image-picker";
import { ProfileImageSources } from "../../profiles/ProfileImageSheet";
import { ModalSheet } from "../../../ui/ModalSheet";
import { Pressable } from "../../../ui/Pressable";
import { normalizeOrganizationUnitCoverUrl } from "../../../db/organization-unit-profile";

const mockConfirm = jest.fn();

jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/confirm-dialog", () => ({ useConfirmDialog: () => ({ confirm: mockConfirm }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("../../../ui/WebCameraCaptureModal", () => ({ WebCameraCaptureModal: () => null }));
jest.mock("../../../ui/ModalSheet", () => ({
  ModalSheet: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) =>
    jest.requireActual("react").createElement("profile-link", { href }, children),
}));
jest.mock("../OrganizationUnitPlaceEditor", () => ({
  PlacesAttribution: () => null,
  GooglePlacesAttribution: () => "Google Maps",
  getUnitPlaceReference: jest.requireActual("../OrganizationUnitPlaceEditor").getUnitPlaceReference,
}));
jest.mock("../../../db/organization-unit-profile", () => ({
  emptyOrganizationUnitProfile: { description: "", address: "", surface: "", amenities: [], whatsapp: "", instagram: "", coverUrl: "" },
  normalizeOrganizationUnitCoverUrl: jest.fn(),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const profile: SavedProfile = {
  revision: 3, description: "Quadra para treinos", address: "Rua do Centro, 15, Pinhais",
  surface: "Areia", amenities: ["Cobertura"], whatsapp: "5541999990000", instagram: "arena.teste", coverUrl: "",
};

let tree: TestRenderer.ReactTestRenderer;
let onSave: jest.Mock;
const props = (canEdit = true, placeReference?: string) =>
  ({ unit: "Pinhais", profile, canEdit, placeReference, onSave, onClose: jest.fn() });
const button = (label: string) => tree.root.findAllByType(Button).find(node => node.props.label === label);
const field = (label: string) => tree.root.findAll(node => node.props.accessibilityLabel === label && node.props.onChangeText)[0];
const link = (pattern: RegExp) => tree.root.findAll(node => typeof node.props.href === "string" && pattern.test(node.props.href))[0];
const control = (label: string, role: string) => tree.root.findAllByType(Pressable)
  .find(node => node.props.accessibilityRole === role && node.props.accessibilityLabel === label);
const openEditor = () => act(() => button("Editar perfil do local")!.props.onPress());
const selectTab = (label: string) => act(() => control(label, "tab")!.props.onPress({} as never));
const saveEditor = async () => act(async () => button("Salvar alterações")!.props.onPress());
beforeEach(() => {
  onSave = jest.fn().mockResolvedValue({ ...profile, revision: 4 });
  mockConfirm.mockReset();
  jest.mocked(normalizeOrganizationUnitCoverUrl).mockImplementation(value => value.startsWith("https://") ? value : null);
});
afterEach(() => { act(() => tree.unmount()); });

it("opens the edit sheet directly and loads the discovery preview only in Media", async () => {
  const renderDiscoveryPreview = jest.fn(() => "Cartão da busca");
  const venueProps = { ...props(), openForEditing: true, renderDiscoveryPreview };
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, { ...venueProps, profile: undefined })); });
  expect(JSON.stringify(tree.toJSON())).toContain("Carregando perfil");
  expect(renderDiscoveryPreview).not.toHaveBeenCalled();
  act(() => tree.update(React.createElement(OrganizationUnitProfile, venueProps)));
  expect(button("Editar perfil do local")).toBeUndefined();
  expect(field("Nome do local").props.value).toBe("Pinhais");
  expect(renderDiscoveryPreview).not.toHaveBeenCalled();
  selectTab("Mídia");
  expect(JSON.stringify(tree.toJSON())).toContain("Prévia na busca");
  expect(JSON.stringify(tree.toJSON())).toContain("Cartão da busca");
  selectTab("Geral");
  act(() => field("Sobre o local").props.onChangeText("Descrição revisada"));
  onSave.mockResolvedValueOnce({ ...profile, description: "Descrição revisada", revision: 4 });
  await saveEditor();
  expect(field("Sobre o local").props.value).toBe("Descrição revisada");
  expect(button("Salvar alterações")?.props.disabled).toBe(true);
  expect(venueProps.onClose).not.toHaveBeenCalled();
});

it("shows structure and Instagram without repeating the map and WhatsApp actions above the preview", () => {
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, props(false, "ChIJPinhais"))); });
  expect(JSON.stringify(tree.toJSON())).toContain("Cobertura");
  expect(link(/\/maps\/dir\//)).toBeUndefined();
  expect(link(/wa\.me/)).toBeUndefined();
  expect(link(/instagram\.com/).props.href).toBe("https://www.instagram.com/arena.teste/");
  expect(button("Editar perfil do local")).toBeUndefined();
});

it("keeps a draft across tabs and saves the profile once against the original revision", async () => {
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, {
    ...props(), organizationName: "Instituição",
  })); });
  openEditor();
  expect(control("Geral", "tab")!.props.accessibilityState.selected).toBe(true);
  expect(button("Salvar alterações")!.props.disabled).toBe(true);
  expect(field("Nome da organização").props.value).toBe("Instituição");
  expect(field("Nome do local").props.value).toBe("Pinhais");
  expect(field("WhatsApp").props.value).toBe("(41) 99999-0000");
  act(() => field("Sobre o local").props.onChangeText("Arena ampliada"));
  selectTab("Estrutura");
  expect(field("Sobre o local")).toBeUndefined();
  expect(control("Areia", "radio")!.props.accessibilityState.checked).toBe(true);
  act(() => control("Madeira", "radio")!.props.onPress({} as never));
  selectTab("Mídia");
  expect(field("Link da foto de capa")).toBeUndefined();
  act(() => control("Editar link da foto de capa", "button")!.props.onPress({} as never));
  act(() => field("Link da foto de capa").props.onChangeText("https://example.test/capa.jpg"));
  selectTab("Geral");
  expect(field("Sobre o local").props.value).toBe("Arena ampliada");
  selectTab("Estrutura");
  expect(control("Madeira", "radio")!.props.accessibilityState.checked).toBe(true);
  expect(onSave).not.toHaveBeenCalled();
  expect(button("Salvar perfil")).toBeUndefined();
  await saveEditor();
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    description: "Arena ampliada", surface: "Madeira", amenities: ["Cobertura"], coverUrl: "https://example.test/capa.jpg",
  }), 3);
  expect(button("Editar perfil do local")).toBeDefined();
});

it("keeps the draft and shows a generic message on an unexpected database error", async () => {
  onSave.mockRejectedValueOnce(new Error('Supabase POST error: 500 {"message":"Internal server details"}'));
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, props())); });
  openEditor();
  act(() => field("Sobre o local").props.onChangeText("Arena ampliada"));
  await saveEditor();
  expect(field("Sobre o local").props.value).toBe("Arena ampliada");
  const rendered = JSON.stringify(tree.toJSON());
  expect(rendered).toContain("Não foi possível salvar o perfil do local.");
  expect(rendered).not.toContain("Internal server details");
});

it("blocks duplicate submissions and keeps the form after a failed connection", async () => {
  let failSave!: (error: Error) => void;
  onSave.mockImplementationOnce(() => new Promise((_, reject) => { failSave = reject; }));
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, props())); });
  openEditor();
  act(() => field("Sobre o local").props.onChangeText("Treinos no período da tarde"));
  const trigger = button("Salvar alterações")!.props.onPress;
  act(() => {
    trigger();
    trigger();
  });
  expect(button("Salvar alterações")!.props.loading).toBe(true);
  expect(onSave).toHaveBeenCalledTimes(1);
  await act(async () => failSave(new Error("Network request failed")));
  expect(JSON.stringify(tree.toJSON())).toContain("Falha de conexão");
  expect(field("Sobre o local").props.value).toBe("Treinos no período da tarde");
  expect(button("Salvar alterações")!.props.loading).toBe(false);
});

it("shows the linked Google address without saving it and gives the edited address priority", async () => {
  const linkedPlace = { provider: "google" as const, placeId: "ChIJPinhais", name: "Pinhais",
    address: "Rua informada pelo Google", attributions: [] };
  const venueProps = { ...props(true, linkedPlace.placeId), profile: { ...profile, address: "" }, linkedPlace };
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, venueProps)); });
  expect(JSON.stringify(tree.toJSON())).toContain(linkedPlace.address);
  openEditor();
  expect(field("Localização").props.value).toBe("");
  expect(JSON.stringify(tree.toJSON())).toContain(linkedPlace.address);
  act(() => field("Sobre o local").props.onChangeText("Arena coberta"));
  await saveEditor();
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ address: "" }), 3);
  act(() => tree.update(React.createElement(OrganizationUnitProfile, { ...venueProps, profile })));
  expect(JSON.stringify(tree.toJSON())).toContain(profile.address);
  expect(JSON.stringify(tree.toJSON())).not.toContain(linkedPlace.address);
});

it("applies the selected location to the existing profile draft", async () => {
  const renderLocationField = jest.fn<string, [InlineUnitLocation]>(() => "Busca de localização");
  const onPlaceSaved = jest.fn();
  const venueProps = { ...props(true, "ChIJPinhais"), renderLocationField, onPlaceSaved };
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, venueProps)); });
  expect(renderLocationField).not.toHaveBeenCalled();
  openEditor();
  act(() => field("Sobre o local").props.onChangeText("Quadra coberta"));
  expect(JSON.stringify(tree.toJSON())).toContain("Busca de localização");
  act(() => renderLocationField.mock.lastCall?.[0].onResolvingChange(true));
  expect(button("Salvar alterações")?.props.disabled).toBe(true);
  selectTab("Estrutura");
  expect(control("Geral", "tab")?.props.accessibilityState.selected).toBe(true);
  act(() => renderLocationField.mock.lastCall?.[0].onResolvingChange(false));
  const place = { provider: "google" as const, placeId: "ChIJNovaUnidade", name: "Ginásio", address: "Rua do Ginásio, 20", attributions: [] };
  act(() => renderLocationField.mock.lastCall?.[0].onSelectPlace(place));
  selectTab("Estrutura");
  selectTab("Geral");
  expect(renderLocationField.mock.lastCall?.[0].selection).toEqual(place);
  expect(field("Sobre o local").props.value).toBe("Quadra coberta");
  expect(onSave).not.toHaveBeenCalled();
  await saveEditor();
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ address: "Rua do Ginásio, 20", description: "Quadra coberta" }), 3,
    expect.objectContaining({ place: { reference: place.placeId, expectedReference: "ChIJPinhais" } }));
  expect(onPlaceSaved).toHaveBeenCalledWith(place, place.placeId);
});

it("keeps a single attribution for a linked Google address without a second contact row", () => {
  const placeId = "ChIJPinhais";
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, {
    ...props(true, placeId), profile: { ...profile, address: "", whatsapp: "" },
    linkedPlace: { placeId, provider: "google", name: "Pinhais", address: "Rua do Centro", attributions: [] },
    googleContent: { placeId, phone: "+55 41 3333-1111", attributions: [] },
  })); });
  expect(link(/^tel:/)).toBeUndefined();
  expect(JSON.stringify(tree.toJSON()).match(/"Google Maps"/g)).toHaveLength(1);
});

it("saves selected photo and both names in the global form operation", async () => {
  const fixture = { ...profile, displayName: "Arena antiga", coverPath: "previous.jpg" };
  const image = { uri: "file://selected.jpg", width: 1000, height: 500, mimeType: "image/jpeg" };
  jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: false, assets: [image] });
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, { ...props(), profile: fixture,
    organizationName: "Instituição anterior" })); });
  openEditor();
  act(() => field("Localização").props.onChangeText("Rua em rascunho"));
  act(() => field("Nome da organização").props.onChangeText("Instituição nova"));
  act(() => field("Nome do local").props.onChangeText("Pinhais"));
  selectTab("Mídia");
  act(() => control("Alterar foto de capa", "button")!.props.onPress({} as never));
  await act(async () => tree.root.findByType(ProfileImageSources).props.onSelect("library"));
  expect(onSave).not.toHaveBeenCalled();
  await saveEditor();
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ displayName: "", address: "Rua em rascunho" }), 3, {
    image, coverPath: "previous.jpg", expectedOrganizationName: "Instituição anterior", organizationName: "Instituição nova",
  });
});

it("opens desktop files from the cover icon and keeps pending edits when the picker is canceled", async () => {
  const platform = Object.getOwnPropertyDescriptor(Platform, "OS")!;
  Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
  try {
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: true, assets: null });
    act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, props())); });
    openEditor();
    act(() => field("Sobre o local").props.onChangeText("Descrição em rascunho"));
    selectTab("Mídia");
    await act(async () => control("Alterar foto de capa", "button")!.props.onPress({} as never));
    expect(launchImageLibraryAsync).toHaveBeenLastCalledWith({ mediaTypes: ["images"], exif: false });
    expect(tree.root.findAllByType(ProfileImageSources)).toHaveLength(0);
    selectTab("Geral");
    expect(field("Sobre o local").props.value).toBe("Descrição em rascunho");
    expect(onSave).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(Platform, "OS", platform);
  }
});

it("retains legacy floor and amenities when changing one structure selection", async () => {
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, {
    ...props(), profile: { ...profile, surface: "Saibro", amenities: ["Área de aquecimento"] },
  })); });
  openEditor();
  selectTab("Estrutura");
  expect(control("Outro", "radio")!.props.accessibilityState.checked).toBe(true);
  expect(field("Tipo de piso personalizado").props.value).toBe("Saibro");
  expect(field("Outras comodidades").props.value).toBe("Área de aquecimento");
  act(() => control("Bebedouro", "checkbox")!.props.onPress({} as never));
  await saveEditor();
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    surface: "Saibro", amenities: expect.arrayContaining(["Área de aquecimento", "Bebedouro"]),
  }), 3);
});

it("keeps a dirty draft when closure is declined and restores persisted values after discard", async () => {
  const venueProps = props();
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, venueProps)); });
  openEditor();
  act(() => field("Sobre o local").props.onChangeText("Descrição em rascunho"));
  mockConfirm.mockResolvedValueOnce(false);
  await act(async () => tree.root.findByType(ModalSheet).props.onClose());
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Descartar alterações?" }));
  expect(field("Sobre o local").props.value).toBe("Descrição em rascunho");
  expect(venueProps.onClose).not.toHaveBeenCalled();
  mockConfirm.mockResolvedValueOnce(true);
  await act(async () => button("Cancelar")!.props.onPress());
  expect(button("Salvar alterações")).toBeUndefined();
  openEditor();
  expect(field("Sobre o local").props.value).toBe(profile.description);
  expect(onSave).not.toHaveBeenCalled();
});

it("returns to Media with the invalid cover link when saving from another tab", async () => {
  act(() => { tree = TestRenderer.create(React.createElement(OrganizationUnitProfile, props())); });
  openEditor();
  selectTab("Mídia");
  act(() => control("Editar link da foto de capa", "button")!.props.onPress({} as never));
  act(() => field("Link da foto de capa").props.onChangeText("http://example.test/capa.jpg"));
  act(() => control("Editar link da foto de capa", "button")!.props.onPress({} as never));
  expect(field("Link da foto de capa")).toBeUndefined();
  selectTab("Geral");
  await saveEditor();
  expect(onSave).not.toHaveBeenCalled();
  expect(control("Mídia", "tab")!.props.accessibilityState.selected).toBe(true);
  expect(field("Link da foto de capa").props.value).toBe("http://example.test/capa.jpg");
  expect(JSON.stringify(tree.toJSON())).toMatch(/link HTTPS válido/);
});
