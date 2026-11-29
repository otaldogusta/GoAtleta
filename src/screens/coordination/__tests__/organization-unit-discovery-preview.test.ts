import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { getOrganizationDiscoveryProfile } from "../../../db/organization-discovery-profile";
import { listOrganizationDiscoveryUnits } from "../../../db/organization-discovery-units";
import { getOrganizationBranding } from "../../../db/organization-branding";
import { OrganizationDiscoveryCard } from "../../auth/OrganizationDiscoveryCard";
import { OrganizationUnitDiscoveryPreview } from "../OrganizationUnitDiscoveryPreview";

jest.mock("../../../db/organization-discovery-profile", () => ({ getOrganizationDiscoveryProfile: jest.fn() }));
jest.mock("../../../db/organization-discovery-units", () => ({ listOrganizationDiscoveryUnits: jest.fn() }));
jest.mock("../../../db/organization-branding", () => ({ getOrganizationBranding: jest.fn() }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));
jest.mock("../../auth/OrganizationDiscoveryCard", () => ({ OrganizationDiscoveryCard: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const capao = { name: "Capão da Imbuia", key: "capao da imbuia", address: "Rua A", phone: "", coverUrl: "" };
const pinhais = { name: "Pinhais", key: "pinhais", address: "Rua B", phone: "", coverUrl: "" };
let view: TestRenderer.ReactTestRenderer;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getOrganizationDiscoveryProfile).mockResolvedValue(null);
  jest.mocked(getOrganizationBranding).mockResolvedValue({
    avatarUrl: null, coverUrl: "https://example.com/capa.jpg", hasAvatar: false, hasCover: true, revision: 1,
  });
});
afterEach(() => act(() => view.unmount()));

async function openPreview(units: typeof capao[]) {
  jest.mocked(listOrganizationDiscoveryUnits).mockResolvedValue(units);
  await act(async () => {
    view = TestRenderer.create(React.createElement(OrganizationUnitDiscoveryPreview, {
      organizationId: "org-a", organizationName: "Clube A", unit: capao.name,
    }));
  });
}

it("uses only visitor data and opens on the requested published unit", async () => {
  await openPreview([pinhais, capao]);
  expect(listOrganizationDiscoveryUnits).toHaveBeenCalledWith("org-a");
  expect(view.root.findByType(OrganizationDiscoveryCard).props).toMatchObject({
    initialUnitKey: capao.key, units: [pinhais, capao], institutionCoverUrl: "https://example.com/capa.jpg",
  });
});

it("reports when the selected unit is missing from the search rather than showing another unit", async () => {
  await openPreview([pinhais]);
  expect(view.root.findAllByType(OrganizationDiscoveryCard)).toHaveLength(0);
  expect(JSON.stringify(view.toJSON())).toContain("Esta unidade não aparece na busca.");
});
