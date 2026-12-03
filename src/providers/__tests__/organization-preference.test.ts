import { act, renderHook, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { smartSync } from "../../core/smart-sync";
import { getActiveOrganizationId } from "../../db/client";
import { OrganizationProvider } from "../OrganizationProvider";
import { useOrganization } from "../organization-context";

let mockUserId = "";
jest.mock("../../auth/auth", () => ({
  useAuth: () => ({
    session: mockUserId ? mockSessions[mockUserId] : null,
  }),
}));
const mockSessions = Object.fromEntries(["a", "b"].map(id => [
  id, { user: { id }, access_token: `token-${id}` },
]));
jest.mock("../../auth/session", () => ({
  getSessionIdentity: () => ({ userId: mockUserId }),
  isSessionIdentityCurrent: ({ userId }: { userId: string }) => userId === mockUserId,
  assertSessionIdentity: ({ userId }: { userId: string }) => {
    if (userId !== mockUserId) throw new Error("Session changed");
  },
}));
jest.mock("../../auth/email-verification-state", () => ({
  hasVerifiedEmailAccess: (user: unknown) => Boolean(user),
}));
jest.mock("../../hooks/use-member-presence", () => ({ useMemberPresenceHeartbeat: jest.fn() }));
jest.mock("../../api/ai", () => ({ clearAiCache: jest.fn() }));
const mockPermissions = jest.fn(async (): Promise<{ permissionKey: string; isAllowed: boolean }[]> => []);
const mockForgetResumeTarget = jest.fn();
const mockOrganizationPatch = jest.fn();
const mockProfileSave = jest.fn();
const mockClearLocalReadCaches = jest.fn(async () => {});
jest.mock("../../db/organization-profile", () => ({
  saveOrganizationProfile: (...args: unknown[]) => mockProfileSave(...args),
}));
let mockGeneration = 1;
jest.mock("../../api/members", () => ({ getMyMemberPermissions: () => mockPermissions() }));
jest.mock("../../db/attendance-resume", () => ({
  forgetAttendanceResumeTarget: (...args: unknown[]) => mockForgetResumeTarget(...args),
}));
jest.mock("../../db/client", () => ({
  ACTIVE_ORG_STORAGE_KEY: jest.requireActual("../../db/client").ACTIVE_ORG_STORAGE_KEY,
  getActiveOrganizationId: jest.requireActual("../../db/client").getActiveOrganizationId,
  getReadCacheGeneration: () => mockGeneration,
  supabasePatch: (...args: unknown[]) => mockOrganizationPatch(...args),
  clearLocalReadCaches: () => mockClearLocalReadCaches(),
}));
jest.mock("../../core/smart-sync", () => ({
  smartSync: { handleOrganizationSwitch: jest.fn(), resumeSync: jest.fn() },
}));

describe("official organization name", () => {
  let roleLevel = 50;
  let fetchMock: jest.SpyInstance;
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockUserId = "a";
    roleLevel = 50;
    mockGeneration = 1;
    mockOrganizationPatch.mockReset();
    fetchMock = jest.spyOn(global, "fetch").mockImplementation(async () =>
      ({ ok: true, json: async () => [
        { id: "org-a", name: "Equipe & Escola", role_level: roleLevel },
        { id: "org-b", name: "Instituição B", role_level: 50 },
      ] }) as Response);
  });
  afterEach(() => {
    fetchMock.mockRestore();
    mockUserId = "";
  });
  const mountProvider = async () => {
    const view = renderHook(() => useOrganization(), { wrapper: OrganizationProvider });
    await waitFor(() => expect(view.result.current.activeOrganizationId).toBe("org-a"));
    return view;
  };

  it("applies a confirmed name to the active membership without switching workspace", async () => {
    const view = await mountProvider();
    mockOrganizationPatch.mockResolvedValue([{ id: "org-a", name: "Nova Escola" }]);
    await act(async () => { await view.result.current.renameOrganization("org-a", "  Nova Escola  "); });
    expect(mockOrganizationPatch).toHaveBeenCalledWith(
      "/organizations?id=eq.org-a&name=eq.Equipe%20%26%20Escola&select=id,name",
      { name: "Nova Escola" }, { Prefer: "return=representation" }, { userId: "a" },
    );
    expect(view.result.current.activeOrganization?.name).toBe("Nova Escola");
    expect(view.result.current.organizations.map(org => org.name)).toEqual(["Nova Escola", "Instituição B"]);
    expect(await getActiveOrganizationId()).toBe("org-a");
  });

  it("does not write for a teacher, another workspace, or a blank name", async () => {
    const admin = await mountProvider();
    await expect(admin.result.current.renameOrganization("org-b", "Outro")).rejects.toThrow();
    await expect(admin.result.current.renameOrganization("org-a", " ")).rejects.toThrow();
    admin.unmount();
    roleLevel = 10;
    const trainer = await mountProvider();
    expect(trainer.result.current.canRenameActiveOrganization).toBe(false);
    await expect(trainer.result.current.renameOrganization("org-a", "Outro")).rejects.toThrow();
    expect(mockOrganizationPatch).not.toHaveBeenCalled();
  });

  it("preserves a confirmed rename when an earlier membership refresh finishes late", async () => {
    const view = await mountProvider();
    let releaseFetch!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { releaseFetch = resolve; }));
    const refresh = view.result.current.fetchOrganizations();
    mockOrganizationPatch.mockResolvedValueOnce([{ id: "org-a", name: "Nova Escola" }]);
    await act(async () => { await view.result.current.renameOrganization("org-a", "Nova Escola"); });
    await act(async () => {
      releaseFetch({ ok: true, json: async () => [{ id: "org-a", name: "Equipe & Escola", role_level: 50 }] } as Response);
      await refresh;
    });
    expect(view.result.current.activeOrganization?.name).toBe("Nova Escola");
  });

  it("retains a confirmed profile name when a stale organization list arrives", async () => {
    const view = await mountProvider();
    let finish!: (value: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
    const refresh = view.result.current.fetchOrganizations();
    const expected = { name: "Equipe & Escola", cnpj: "", address: "" };
    const profile = { ...expected, name: "Novo Clube" };
    mockProfileSave.mockResolvedValueOnce(profile);
    await act(async () => { await view.result.current.updateOrganizationProfile("org-a", profile, expected); });
    expect(mockProfileSave).toHaveBeenCalledWith("org-a", profile, expected);
    expect(mockOrganizationPatch).not.toHaveBeenCalled();
    expect(view.result.current.activeOrganization?.name).toBe("Novo Clube");
    await act(async () => {
      finish({ ok: true, json: async () => [{ id: "org-a", name: expected.name, role_level: 50 }] } as Response);
      await refresh;
    });
    expect(view.result.current.activeOrganization?.name).toBe("Novo Clube");
  });

  it("rejects a missing receipt and a response from an old workspace generation", async () => {
    const view = await mountProvider();
    mockOrganizationPatch.mockResolvedValueOnce([]);
    await expect(view.result.current.renameOrganization("org-a", "Outro")).rejects.toThrow("não confirmou");
    mockOrganizationPatch.mockImplementationOnce(async () => {
      mockGeneration++;
      return [{ id: "org-a", name: "Outro" }];
    });
    await expect(view.result.current.renameOrganization("org-a", "Outro")).rejects.toThrow("mudou");
    expect(view.result.current.activeOrganization?.name).toBe("Equipe & Escola");
  });
});

it("restores the selected workspace after sign-out for the same account only while it is available", async () => {
  await AsyncStorage.clear();
  mockUserId = "a";
  let organizations = [{ id: "default" }, { id: "selected" }];
  const fetchMock = jest.spyOn(global, "fetch").mockImplementation(async () =>
    ({ ok: true, json: async () => organizations }) as Response,
  );
  try {
    const view = renderHook(() => useOrganization(), { wrapper: OrganizationProvider });
    const expectWorkspace = async (id: string | null) => {
      await waitFor(async () => {
        expect(view.result.current.activeOrganizationId).toBe(id);
        expect(await getActiveOrganizationId()).toBe(id);
      });
    };
    const switchAccount = (id: string) => {
      mockUserId = id;
      view.rerender(undefined);
    };
    await expectWorkspace("default");
    await act(async () => view.result.current.setActiveOrganizationId("selected"));
    await expectWorkspace("selected");

    switchAccount("");
    await expectWorkspace(null);
    switchAccount("b");
    // Even with both memberships, this account starts with its own default.
    await expectWorkspace("default");
    switchAccount("a");
    await expectWorkspace("selected");

    switchAccount("");
    await expectWorkspace(null);
    organizations = [{ id: "default" }];
    switchAccount("a");
    await expectWorkspace("default");
    view.unmount();
  } finally {
    fetchMock.mockRestore();
    mockUserId = "";
  }
});

it("leaves the active workspace intact if a QR is closed while clearing the read cache", async () => {
  await AsyncStorage.clear();
  mockUserId = "a";
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
    ok: true, json: async () => [{ id: "current" }, { id: "requested" }],
  } as Response);
  try {
    const view = renderHook(() => useOrganization(), { wrapper: OrganizationProvider });
    await waitFor(() => expect(view.result.current.activeOrganizationId).toBe("current"));
    let finish!: () => void;
    mockClearLocalReadCaches.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    jest.mocked(smartSync.resumeSync).mockClear();
    const isStillRequested = jest.fn(() => true);
    const pending = view.result.current.setActiveOrganizationId("requested", isStillRequested);
    isStillRequested.mockReturnValue(false);
    await act(async () => { finish(); await pending; });
    expect(view.result.current.activeOrganizationId).toBe("current");
    expect(await getActiveOrganizationId()).toBe("current");
    expect(smartSync.resumeSync).toHaveBeenCalledTimes(1);
    view.unmount();
  } finally {
    fetchMock.mockRestore();
    mockUserId = "";
  }
});

it("revokes the Android resume target when the server withdraws class access for a trainer", async () => {
  const platform = Object.getOwnPropertyDescriptor(Platform, "OS")!;
  Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
  await AsyncStorage.clear();
  mockUserId = "a";
  mockForgetResumeTarget.mockClear();
  mockPermissions.mockResolvedValue([{ permissionKey: "classes", isAllowed: true }]);
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
    ok: true, json: async () => [{ id: "org-a", role_level: 10 }],
  } as Response);
  try {
    const view = renderHook(() => useOrganization(), { wrapper: OrganizationProvider });
    await waitFor(() => expect(view.result.current.memberPermissions.classes).toBe(true));
    expect(mockForgetResumeTarget).not.toHaveBeenCalled();
    mockPermissions.mockResolvedValue([{ permissionKey: "classes", isAllowed: false }]);
    await act(async () => view.result.current.refreshMemberPermissions());
    expect(view.result.current.attendancePermissionDenied).toBe(true);
    expect(mockForgetResumeTarget).toHaveBeenCalledWith("a", "org-a");
    view.unmount();
  } finally {
    fetchMock.mockRestore();
    mockPermissions.mockResolvedValue([]);
    mockUserId = "";
    Object.defineProperty(Platform, "OS", platform);
  }
});

it("keeps the persisted organization available to the offline editor after a native transport failure at startup", async () => {
  const platform = Object.getOwnPropertyDescriptor(Platform, "OS")!;
  Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
  await AsyncStorage.clear();
  await AsyncStorage.setItem("active-org-id", "org-a");
  mockUserId = "a";
  mockForgetResumeTarget.mockClear();
  const fetchMock = jest.spyOn(global, "fetch").mockRejectedValue(new Error("fetch failed: unexpected end of stream"));
  try {
    const view = renderHook(() => useOrganization(), { wrapper: OrganizationProvider });
    await waitFor(() => expect(view.result.current.attendanceRecoveryMembership).toBe("unavailable"));
    expect(await getActiveOrganizationId()).toBe("org-a");
    expect(mockForgetResumeTarget).not.toHaveBeenCalled();
    view.unmount();
  } finally {
    fetchMock.mockRestore();
    mockUserId = "";
    Object.defineProperty(Platform, "OS", platform);
  }
});
