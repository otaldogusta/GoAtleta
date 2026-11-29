import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { OrganizationProfilePanel } from "../OrganizationProfilePanel";
import { Pressable } from "../../../ui/Pressable";
import { fetchGoogleUnitProfileContent, resolveGoogleUnitPlace, suggestUnitPlaces, type GoogleUnitPlace, type UnitPlace } from "../../../api/organization-unit-places";
import { getOrganizationUnitProfile } from "../../../db/organization-unit-profile";
import { getOrganizationDiscoverySettings } from "../../../db/organization-discovery-profile";
import { getOrganizationBranding, saveOrganizationBranding } from "../../../db/organization-branding";
import { launchImageLibraryAsync } from "expo-image-picker";
import { WebCameraCaptureModal } from "../../../ui/WebCameraCaptureModal";
import { listOrganizationDiscoveryUnitSettings } from "../../../db/organization-discovery-units";
import { OrganizationUnitProfile } from "../OrganizationUnitProfile";
import { Linking, StyleSheet } from "react-native";
import * as profileImageSource from "../../profiles/profile-image-source";
import { geoapifyUnitPlaceReference } from "../../../core/organization-unit-location";
import { Button } from "../../../ui/Button";
import { getOrganizationProfile, listOrganizationUnits, listOrganizationUnitPlaces, addOrganizationUnit, saveOrganizationUnitPlace } from "../../../db/organization-profile";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let mockId = "org-a";
let mockAllowed = true;
const mockUpdate = jest.fn();
const mockNotify = jest.fn();
jest.mock("../../../providers/organization-context", () => ({
  useOrganization: () => ({
    activeOrganization: { id: mockId, name: "Clube A" }, canRenameActiveOrganization: mockAllowed,
    updateOrganizationProfile: mockUpdate, renameOrganization: jest.fn(),
  }),
}));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/save-toast", () => ({ useSaveToast: () => ({ showSaveToast: mockNotify }) }));
jest.mock("expo-router", () => ({
  Link: ({ children, href }: { children: string; href: string }) =>
    jest.requireActual("react").createElement("attribution-link", { href }, children),
}));
jest.mock("../../../api/organization-unit-places", () => ({
  suggestUnitPlaces: jest.fn(),
  resolveGoogleUnitPlace: jest.fn(),
  fetchGoogleUnitProfileContent: jest.fn(),
}));
jest.mock("../OrganizationUnitProfile", () => ({ OrganizationUnitProfile: () => null }));
jest.mock("../../../db/organization-unit-profile", () => ({ getOrganizationUnitProfile: jest.fn() }));
jest.mock("../../../db/organization-discovery-profile", () => ({
  getOrganizationDiscoverySettings: jest.fn(), saveOrganizationDiscoverySettings: jest.fn(),
}));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("../../../ui/WebCameraCaptureModal", () => ({ WebCameraCaptureModal: () => null }));
jest.mock("react-native/Libraries/Components/Switch/Switch", () => ({
  __esModule: true,
  default: (props: object) => jest.requireActual("react").createElement("mock-switch", props),
}));
jest.mock("../../../ui/ModalSheet", () => ({ ModalSheet: ({ children }: { children: React.ReactNode }) => children }));
jest.mock("../../../db/organization-branding", () => ({
  emptyOrganizationBranding: { avatarUrl: null, coverUrl: null, hasAvatar: false, hasCover: false, revision: 0 },
  getOrganizationBranding: jest.fn(), saveOrganizationBranding: jest.fn(), isOrganizationBrandingUnavailable: () => false,
}));
jest.mock("../../../db/organization-discovery-units", () => ({
  listOrganizationDiscoveryUnitSettings: jest.fn(), setOrganizationDiscoveryUnitPublished: jest.fn(),
}));
jest.mock("../../../db/organization-profile", () => ({
  getOrganizationProfile: jest.fn(), saveOrganizationProfile: jest.fn(), listOrganizationUnits: jest.fn(), listOrganizationUnitPlaces: jest.fn(), saveOrganizationUnitPlace: jest.fn(),
  addOrganizationUnit: jest.fn(), isOrganizationProfileUnavailable: () => true,
  isValidOrganizationCnpj: (value: string) => !value || value === "11222333000181",
}));
const profile = { name: "Clube A", cnpj: "11222333000181", address: "Rua A" };
const ui = (id = mockId, visible = true) => React.createElement(OrganizationProfilePanel, { organizationId: id, visible });
let tree: TestRenderer.ReactTestRenderer;
const isVisible = (node: TestRenderer.ReactTestInstance): boolean => {
  if (node.props["aria-hidden"] || StyleSheet.flatten(node.props.style)?.display === "none") return false;
  return node.parent ? isVisible(node.parent) : true;
};
const field = (name: string) => tree.root.findAll(n => n.props.accessibilityLabel === name && typeof n.props.onChangeText === "function" && isVisible(n))[0];
const button = (name: string) => tree.root.findAllByType(Button).find(n => n.props.label === name && isVisible(n))!;
const action = (label: string) => tree.root.findAllByType(Pressable).find(node => node.props.accessibilityLabel === label && isVisible(node))!;
const tab = (name: string) => tree.root.findAllByType(Pressable).find(node => node.props.accessibilityRole === "tab" && node.props.accessibilityLabel === name)!;
const selectTab = async (name: string) => { await act(async () => tab(name).props.onPress({} as never)); };
const mount = async (visible = true) => { await act(async () => { tree = TestRenderer.create(ui(mockId, visible)); }); };
beforeEach(() => {
  jest.resetAllMocks();
  mockId = "org-a";
  mockAllowed = true;
  jest.mocked(getOrganizationProfile).mockResolvedValue(profile);
  jest.mocked(listOrganizationUnitPlaces).mockResolvedValue({});
  jest.mocked(listOrganizationUnits).mockResolvedValue(["Rede Esportes Pinhais", "Pinhais"]);
  jest.mocked(getOrganizationUnitProfile).mockResolvedValue(null);
  jest.mocked(getOrganizationDiscoverySettings).mockResolvedValue({ address: "", coverUrl: "", phone: "", published: false, revision: 0 });
  jest.mocked(getOrganizationBranding).mockResolvedValue({ avatarUrl: null, coverUrl: null, hasAvatar: false, hasCover: false, revision: 0 });
  jest.mocked(listOrganizationDiscoveryUnitSettings).mockResolvedValue([]);
});
afterEach(() => { act(() => tree.unmount()); jest.useRealTimers(); });

it("publishes a selected cover only after saving and can remove a saved avatar with an unavailable preview", async () => {
  const stored = { avatarUrl: null, coverUrl: null, hasAvatar: true, hasCover: false, revision: 1 };
  const selected = { uri: "file://cover.png", width: 1200, height: 600, mimeType: "image/png" };
  jest.mocked(getOrganizationBranding).mockResolvedValue(stored);
  jest.mocked(launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [selected] });
  jest.mocked(saveOrganizationBranding).mockResolvedValueOnce({ ...stored, coverUrl: "https://example.test/cover", hasCover: true, revision: 2 })
    .mockResolvedValueOnce({ ...stored, hasAvatar: false, revision: 3 });
  await mount();
  await act(async () => action("Editar capa da instituição").props.onPress());
  expect(button("Salvar imagem")).toBeUndefined();
  expect(action("Câmera")).toBeDefined();
  await act(async () => action("Galeria").props.onPress());
  expect(saveOrganizationBranding).not.toHaveBeenCalled();
  await act(async () => button("Salvar imagem").props.onPress());
  expect(saveOrganizationBranding).toHaveBeenNthCalledWith(1, "org-a", "cover", selected, 1);
  await act(async () => action("Editar foto da instituição").props.onPress());
  await act(async () => action("Remover foto").props.onPress());
  await act(async () => button("Salvar imagem").props.onPress());
  expect(saveOrganizationBranding).toHaveBeenNthCalledWith(2, "org-a", "avatar", null, 2);
});

it("uses the profile camera and keeps the capture as a draft until saved", async () => {
  await mount();
  await act(async () => action("Editar foto da instituição").props.onPress());
  await act(async () => action("Câmera").props.onPress());
  const photo = { uri: "file://camera.jpg", mimeType: "image/jpeg", width: 1280, height: 720 };
  await act(async () => tree.root.findByType(WebCameraCaptureModal).props.onCapture(photo));
  expect(button("Salvar imagem")).toBeDefined();
  expect(saveOrganizationBranding).not.toHaveBeenCalled();
  await act(async () => button("Cancelar").props.onPress());
  expect(action("Galeria")).toBeDefined();
});

it("opens desktop files directly and previews the picked institution cover before saving", async () => {
  const desktopPicker = jest.spyOn(profileImageSource, "usesDesktopProfileImagePicker").mockReturnValue(true);
  try {
    const selected = { uri: "file://cover.png", width: 1200, height: 600, mimeType: "image/png" };
    jest.mocked(launchImageLibraryAsync)
      .mockResolvedValueOnce({ canceled: true, assets: null })
      .mockResolvedValueOnce({ canceled: false, assets: [selected] });
    jest.mocked(saveOrganizationBranding).mockResolvedValueOnce({ avatarUrl: null, coverUrl: null,
      hasAvatar: false, hasCover: true, revision: 1 });
    await mount();
    await act(async () => action("Editar capa da instituição").props.onPress());
    expect(action("Galeria")).toBeUndefined();
    expect(button("Salvar imagem")).toBeUndefined();
    await act(async () => action("Editar capa da instituição").props.onPress());
    expect(action("Galeria")).toBeUndefined();
    expect(saveOrganizationBranding).not.toHaveBeenCalled();
    await act(async () => button("Salvar imagem").props.onPress());
    expect(saveOrganizationBranding).toHaveBeenCalledWith("org-a", "cover", selected, 0);
    const pickerCalls = jest.mocked(launchImageLibraryAsync).mock.calls.length;
    await act(async () => action("Ver capa da instituição").props.onPress());
    expect(launchImageLibraryAsync).toHaveBeenCalledTimes(pickerCalls);
    expect(action("Alterar capa")).toBeDefined();
    expect(action("Remover capa")).toBeDefined();
    await act(async () => action("Remover capa").props.onPress());
    expect(saveOrganizationBranding).toHaveBeenCalledTimes(1);
  } finally {
    desktopPicker.mockRestore();
  }
});

it("does not expose media editing for a viewer without admin permissions", async () => {
  mockAllowed = false;
  await mount();
  expect(action("Editar foto da instituição")).toBeUndefined();
  expect(action("Editar capa da instituição")).toBeUndefined();
  expect(action("Ver capa da instituição")).toBeUndefined();
});

it("opens the profile overview and keeps profile and discovery drafts across tabs", async () => {
  await mount();
  expect(tab("Visão geral").props.accessibilityState.selected).toBe(true);
  expect(field("CNPJ")).toBeUndefined();
  expect(button("Adicionar unidade")).toBeUndefined();
  await act(async () => action("Editar perfil").props.onPress({} as never));
  expect(tab("Configurações").props.accessibilityState.selected).toBe(true);
  act(() => field("Endereço").props.onChangeText("Rua em rascunho"));
  await act(async () => action("Ficha na busca").props.onPress({} as never));
  act(() => field("Endereço na busca").props.onChangeText("Rua pública em rascunho"));
  await selectTab("Unidades");
  expect(button("Adicionar unidade")).toBeDefined();
  expect(field("Endereço")).toBeUndefined();
  expect(field("Endereço na busca")).toBeUndefined();
  await selectTab("Configurações");
  expect(field("Endereço").props.value).toBe("Rua em rascunho");
  expect(field("Endereço na busca").props.value).toBe("Rua pública em rascunho");
  expect(mockUpdate).not.toHaveBeenCalled();
});

it("saves the scoped draft against the loaded baseline, with valid optional CNPJ", async () => {
  await mount();
  await selectTab("Configurações");
  expect(field("CNPJ").props.value).toBe("11.222.333/0001-81");
  expect(button("Salvar perfil").props.disabled).toBe(true);
  act(() => field("CNPJ").props.onChangeText("XX"));
  expect(button("Salvar perfil").props.disabled).toBe(true);
  act(() => field("CNPJ").props.onChangeText(""));
  act(() => field("Endereço").props.onChangeText("Rua B"));
  const next = { ...profile, cnpj: "", address: "Rua B" };
  mockUpdate.mockResolvedValue(next);
  await act(async () => { await button("Salvar perfil").props.onPress(); });
  expect(mockUpdate).toHaveBeenCalledWith("org-a", next, profile);
  expect(button("Salvar perfil").props.disabled).toBe(true);
});

it("creates a new scoped unit and prevents duplicating a canonical class unit", async () => {
  await mount();
  await selectTab("Unidades");
  act(() => button("Adicionar unidade").props.onPress());
  act(() => field("Nome da unidade").props.onChangeText("rede esportes pinhais"));
  expect(button("Salvar unidade").props.disabled).toBe(true);
  act(() => field("Nome da unidade").props.onChangeText("Norte"));
  jest.mocked(addOrganizationUnit).mockResolvedValue("Norte");
  await act(async () => { await button("Salvar unidade").props.onPress(); });
  expect(addOrganizationUnit).toHaveBeenCalledWith("org-a", "Norte");
  expect(JSON.stringify(tree.toJSON())).toContain("Norte");
});

it("does not fetch profile data outside the visited tab and ignores the previous institution's response", async () => {
  let resolve!: (value: typeof profile) => void;
  jest.mocked(getOrganizationProfile).mockReturnValueOnce(new Promise(done => { resolve = done; }));
  await mount(false);
  expect(getOrganizationProfile).not.toHaveBeenCalled();
  await act(async () => tree.update(ui()));
  mockId = "org-b";
  jest.mocked(getOrganizationProfile).mockResolvedValue({ ...profile, name: "Clube B" });
  await act(async () => tree.update(ui()));
  await act(async () => resolve(profile));
  await selectTab("Configurações");
  expect(field("Nome oficial da instituição").props.value).toBe("Clube B");
  mockAllowed = false;
  await act(async () => tree.update(ui()));
  expect(field("CNPJ")).toBeUndefined();
  expect(action("Editar perfil")).toBeUndefined();
  await selectTab("Unidades");
  expect(button("Adicionar unidade")).toBeUndefined();
  expect(action("Definir local de Pinhais")).toBeUndefined();
});

it("keeps the existing official-name editor available when profile storage is unavailable", async () => {
  jest.mocked(getOrganizationProfile).mockRejectedValueOnce(new Error("PGRST202"));
  await mount();
  await selectTab("Configurações");
  expect(button("Salvar nome")).toBeDefined();
  expect(JSON.stringify(tree.toJSON())).toContain("indisponível");
  act(() => field("Nome oficial da instituição").props.onChangeText("Clube em rascunho"));
  await selectTab("Visão geral");
  expect(field("Nome oficial da instituição")).toBeUndefined();
  await selectTab("Configurações");
  expect(field("Nome oficial da instituição").props.value).toBe("Clube em rascunho");
  await act(async () => { button("Tentar novamente").props.onPress(); });
  expect(field("CNPJ").props.value).toBe("11.222.333/0001-81");
});

const place: UnitPlace = { placeId: "qa_place", name: "Quadra de teste", address: "Rua de teste, 10", provider: "geoapify", latitude: -25.4, longitude: -49.2 };
const placeReference = geoapifyUnitPlaceReference(place.latitude, place.longitude);
const googlePlace: GoogleUnitPlace = { placeId: "ChIJ_Quadra", name: "Quadra Google", address: "Pinhais, PR", provider: "google" };
const googleDetails = {
  ...googlePlace,
  address: "Rua Nova, 10, Pinhais, PR",
  attributions: ["Fonte de exemplo", "Fonte textual"],
  attributionLinks: [{ provider: "Fonte de exemplo", url: "https://example.test/places" }],
};

it.each([
  ["e8622a02-1c6c-49a1-a2c9-b2a5fb9ee934", "Capão da Imbuia", true],
  ["e8622a02-1c6c-49a1-a2c9-b2a5fb9ee934", "Pinhais", false],
  ["org-b", "Capão da Imbuia", false],
])("only loads a preview after confirming a Google place in the selected unit (%s, %s)", async (orgId, unit, automatic) => {
  jest.useFakeTimers();
  mockId = orgId;
  const key = unit === "Pinhais" ? "pinhais" : "capao da imbuia";
  jest.mocked(listOrganizationUnits).mockResolvedValue([unit]);
  jest.mocked(listOrganizationUnitPlaces).mockResolvedValue({ [key]: googlePlace.placeId });
  jest.mocked(suggestUnitPlaces).mockResolvedValue([googlePlace]);
  jest.mocked(resolveGoogleUnitPlace).mockResolvedValue(googleDetails);
  jest.mocked(fetchGoogleUnitProfileContent).mockResolvedValue({ placeId: googlePlace.placeId, attributions: [] });
  let finishSave!: (reference: string) => void;
  jest.mocked(saveOrganizationUnitPlace).mockReturnValueOnce(new Promise(resolve => { finishSave = resolve; }));
  await mount();
  await selectTab("Unidades");
  await act(async () => action(`Editar perfil de ${unit}`).props.onPress!({} as never));
  expect(tree.root.findByType(OrganizationUnitProfile).props.openForEditing).toBe(true);
  expect(fetchGoogleUnitProfileContent).not.toHaveBeenCalled();
  act(() => tree.root.findByType(OrganizationUnitProfile).props.onClose());
  act(() => action(`Alterar local de ${unit}`).props.onPress!({} as never));
  act(() => field(`Buscar local de ${unit}`).props.onChangeText("quadra"));
  await act(async () => { jest.advanceTimersByTime(350); });
  await act(async () => action("Quadra Google, Pinhais, PR").props.onPress!({} as never));
  await act(async () => button("Confirmar local").props.onPress());
  expect(fetchGoogleUnitProfileContent).not.toHaveBeenCalled();
  await act(async () => finishSave(googlePlace.placeId));
  expect(fetchGoogleUnitProfileContent).toHaveBeenCalledTimes(automatic ? 1 : 0);
  if (automatic) {
    expect(fetchGoogleUnitProfileContent).toHaveBeenCalledWith(orgId, googlePlace.placeId,
      { photo: true, phone: false }, expect.any(AbortSignal));
    act(() => tree.root.findByType(OrganizationUnitProfile).props.onClose());
    await act(async () => action(`Editar perfil de ${unit}`).props.onPress!({} as never));
    expect(fetchGoogleUnitProfileContent).toHaveBeenCalledTimes(1);
  }
});

it("loads Google details with the autocomplete token and saves only the confirmed place ID", async () => {
  jest.useFakeTimers();
  jest.mocked(listOrganizationUnitPlaces).mockResolvedValue({ pinhais: "old_place" });
  jest.mocked(suggestUnitPlaces).mockResolvedValue([googlePlace]);
  let release!: (value: typeof googleDetails) => void;
  jest.mocked(resolveGoogleUnitPlace).mockReturnValueOnce(new Promise(done => { release = done; }));
  jest.mocked(saveOrganizationUnitPlace).mockResolvedValue(googlePlace.placeId);
  await mount();
  await selectTab("Unidades");
  act(() => action("Alterar local de Pinhais").props.onPress!({} as never));
  act(() => field("Buscar local de Pinhais").props.onChangeText("quadra"));
  await act(async () => { jest.advanceTimersByTime(350); });
  expect(JSON.stringify(tree.toJSON())).toContain('"accessibilityLabel":"Google Maps"');
  act(() => action("Quadra Google, Pinhais, PR").props.onPress!({} as never));
  const token = jest.mocked(suggestUnitPlaces).mock.calls[0][2];
  expect(resolveGoogleUnitPlace).toHaveBeenCalledWith("org-a", googlePlace, token, expect.any(AbortSignal));
  expect(button("Confirmar local")).toBeUndefined();
  await act(async () => { release(googleDetails); });
  const view = JSON.stringify(tree.toJSON());
  expect(view).toContain(googleDetails.address);
  expect(view).toContain("Fonte de exemplo");
  expect(view).toContain("https://example.test/places");
  expect(view).toContain("Fonte textual");
  expect(saveOrganizationUnitPlace).not.toHaveBeenCalled();
  await act(async () => { button("Confirmar local").props.onPress(); });
  expect(saveOrganizationUnitPlace).toHaveBeenCalledWith("org-a", "Pinhais", googlePlace.placeId, "old_place");
  expect(action("Abrir Pinhais no Google Maps")).toBeDefined();
});

it("cancels a pending Google place selection when the search text changes", async () => {
  jest.useFakeTimers();
  jest.mocked(suggestUnitPlaces).mockResolvedValue([googlePlace]);
  let release!: (value: typeof googleDetails) => void;
  jest.mocked(resolveGoogleUnitPlace).mockReturnValueOnce(new Promise(done => { release = done; }));
  await mount();
  await selectTab("Unidades");
  act(() => action("Definir local de Pinhais").props.onPress!({} as never));
  act(() => field("Buscar local de Pinhais").props.onChangeText("quadra"));
  await act(async () => { jest.advanceTimersByTime(350); });
  act(() => action("Quadra Google, Pinhais, PR").props.onPress!({} as never));
  const signal = jest.mocked(resolveGoogleUnitPlace).mock.calls[0][3];
  act(() => field("Buscar local de Pinhais").props.onChangeText("outra quadra"));
  expect(signal.aborted).toBe(true);
  await act(async () => { release(googleDetails); });
  expect(button("Confirmar local")).toBeUndefined();
  expect(JSON.stringify(tree.toJSON())).not.toContain(googleDetails.address);
});

it("shows the address and attribution before confirming, then binds the selected coordinates", async () => {
  jest.useFakeTimers();
  jest.mocked(listOrganizationUnitPlaces).mockResolvedValue({ pinhais: "old_place" });
  jest.mocked(suggestUnitPlaces).mockResolvedValue([place]);
  jest.mocked(saveOrganizationUnitPlace).mockResolvedValue(placeReference);
  await mount();
  await selectTab("Unidades");
  act(() => action("Alterar local de Pinhais").props.onPress!({} as never));
  act(() => field("Buscar local de Pinhais").props.onChangeText("quadra pública"));
  expect(suggestUnitPlaces).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(350); });
  const token = jest.mocked(suggestUnitPlaces).mock.calls[0][2];
  expect(token).toMatch(/^[0-9a-f-]{36}$/i);
  await act(async () => { action("Quadra de teste, Rua de teste, 10").props.onPress!({} as never); });
  expect(suggestUnitPlaces).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(tree.toJSON())).toContain("Rua de teste, 10");
  expect(JSON.stringify(tree.toJSON())).toContain("Powered by Geoapify");
  expect(JSON.stringify(tree.toJSON())).toContain("© OpenStreetMap");
  expect(saveOrganizationUnitPlace).not.toHaveBeenCalled();
  await act(async () => { button("Confirmar local").props.onPress(); });
  expect(saveOrganizationUnitPlace).toHaveBeenCalledWith("org-a", "Pinhais", placeReference, "old_place");
  expect(action("Abrir Pinhais no Google Maps")).toBeDefined();
});

it("opens a saved point in Google Maps after reload and keeps source attribution", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  try {
    jest.mocked(listOrganizationUnitPlaces).mockResolvedValue({ pinhais: placeReference });
    await mount();
    await selectTab("Unidades");
    await act(async () => { action("Abrir Pinhais no Google Maps").props.onPress!({} as never); });
    const url = new URL(open.mock.calls[0][0]);
    expect(url.hostname).toBe("www.google.com");
    expect(url.searchParams.get("query")?.split(",").map(Number)).toEqual([place.latitude, place.longitude]);
    expect(url.searchParams.has("query_place_id")).toBe(false);
    expect(JSON.stringify(tree.toJSON())).toContain("© OpenStreetMap");
  } finally {
    open.mockRestore();
  }
});

it("previews a pasted Google Maps place and saves it only after confirmation without a Geoapify lookup", async () => {
  const url = "https://www.google.com/maps/place/Quadra+do+Centro/data=!3d-25.4!4d-49.2";
  const reference = "google-maps:" + url;
  jest.mocked(listOrganizationUnitPlaces).mockResolvedValue({ pinhais: "old_place" });
  jest.mocked(saveOrganizationUnitPlace).mockResolvedValue(reference);
  await mount();
  await selectTab("Unidades");
  act(() => action("Alterar local de Pinhais").props.onPress!({} as never));
  act(() => field("Buscar local de Pinhais").props.onChangeText(url + "?entry=ttu"));
  expect(action("Abrir Quadra do Centro no Google Maps")).toBeDefined();
  expect(suggestUnitPlaces).not.toHaveBeenCalled();
  expect(saveOrganizationUnitPlace).not.toHaveBeenCalled();
  await act(async () => { button("Confirmar local").props.onPress(); });
  expect(saveOrganizationUnitPlace).toHaveBeenCalledWith("org-a", "Pinhais", reference, "old_place");
  expect(action("Abrir Pinhais no Google Maps")).toBeDefined();
});

it("discards previous suggestions and cancels background lookups when leaving the tab", async () => {
  jest.useFakeTimers();
  let release!: (value: typeof place[]) => void;
  jest.mocked(suggestUnitPlaces).mockReturnValueOnce(new Promise(done => { release = done; }));
  await mount();
  await selectTab("Unidades");
  act(() => action("Definir local de Pinhais").props.onPress!({} as never));
  act(() => field("Buscar local de Pinhais").props.onChangeText("endereço antigo"));
  await act(async () => { jest.advanceTimersByTime(350); });
  const signal = jest.mocked(suggestUnitPlaces).mock.calls[0][3];
  act(() => field("Buscar local de Pinhais").props.onChangeText("outro endereço"));
  expect(signal.aborted).toBe(true);
  await act(async () => { release([place]); });
  expect(action("Quadra de teste, Rua de teste, 10")).toBeUndefined();
  act(() => tree.update(ui(mockId, false)));
  await act(async () => { jest.advanceTimersByTime(350); });
  expect(suggestUnitPlaces).toHaveBeenCalledTimes(1);
  expect(saveOrganizationUnitPlace).not.toHaveBeenCalled();
});
