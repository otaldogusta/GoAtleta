import { useMemberPresenceHeartbeat } from "../hooks/use-member-presence";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { useRenderDiagnostic } from "../dev/useRenderDiagnostic";
import { canUseProfilePreview } from "../dev/profile-preview-access";

import { clearAiCache } from "../api/ai";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../api/config";
import {
    getMyMemberPermissions,
    type MemberPermissionKey,
} from "../api/members";
import { useAuth } from "../auth/auth";
import { hasVerifiedEmailAccess } from "../auth/email-verification-state";
import { assertSessionIdentity, forceRefreshAccessToken, getSessionIdentity, isSessionIdentityCurrent } from "../auth/session";
import { smartSync } from "../core/smart-sync";
import { isTransientRoleError } from "../auth/use-role-recovery";
import type { OrganizationProfile } from "../db/organization-profile";
import type { OrganizationUnitProfileFields, OrganizationUnitProfileSaveOptions } from "../db/organization-unit-profile";
import { forgetAttendanceResumeTarget } from "../db/attendance-resume";
import { ACTIVE_ORG_STORAGE_KEY, clearLocalReadCaches, getActiveOrganizationId, getReadCacheGeneration, supabasePatch } from "../db/client";
import {
    getDevProfilePreview,
    setDevProfilePreview as persistDevProfilePreview,
    type DevProfilePreview,
} from "../dev/profile-preview";
import {
  extractErrorText,
  isExpectedSessionConnectivityError,
  isRequestCancellationError,
} from "../ui/error-messages";
import { resolvePermissionsLoading } from "./organization-loading";
import {
  OrganizationContext,
  type Organization,
} from "./organization-context";

const activeOrgKey = (userId: string) => `active-org-id:${userId}`;

const isMissingOrganizationsRpc = (status: number, reason: string) =>
  status === 404 || /not\s*found/i.test(reason);

const createAbortError = () => {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
};

const logExpectedProviderWarning = (scope: string, error: unknown) => {
  if (!__DEV__) return;
  const details = extractErrorText(error).trim();
  console.warn(
    `[OrganizationProvider] ${scope} indisponivel no momento${details ? `: ${details}` : "."}`
  );
};

const postSupabaseRpc = async ({
  path,
  token,
  signal,
  body,
}: {
  path: string;
  token: string;
  signal?: AbortSignal;
  body?: string;
}) => {
  const url = `${SUPABASE_URL}/rest/v1/rpc/${path}`;
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  try {
    return await fetch(url, {
      method: "POST",
      headers,
      body,
      signal,
    });
  } catch (error) {
    const shouldFallbackToXhr =
      Platform.OS === "web" &&
      typeof XMLHttpRequest !== "undefined" &&
      error instanceof TypeError;

    if (!shouldFallbackToXhr) {
      throw error;
    }

    return await new Promise<Response>((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      const cleanup = () => {
        if (signal) {
          signal.removeEventListener("abort", handleAbort);
        }
      };

      const handleAbort = () => {
        cleanup();
        xhr.abort();
        reject(createAbortError());
      };

      xhr.open("POST", url, true);
      Object.entries(headers).forEach(([key, value]) => {
        xhr.setRequestHeader(key, value);
      });

      xhr.onload = () => {
        cleanup();
        resolve(
          new Response(xhr.responseText, {
            status: xhr.status,
            statusText: xhr.statusText,
            headers: {
              "Content-Type": xhr.getResponseHeader("content-type") || "application/json",
            },
          })
        );
      };

      xhr.onerror = () => {
        cleanup();
        reject(new TypeError("Network request failed"));
      };

      xhr.onabort = () => {
        cleanup();
        reject(createAbortError());
      };

      if (signal) {
        if (signal.aborted) {
          handleAbort();
          return;
        }
        signal.addEventListener("abort", handleAbort, { once: true });
      }

      xhr.send(body);
    });
  }
};

export function OrganizationProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const hasAuthorizedSession = hasVerifiedEmailAccess(session?.user);
  const canPreview = canUseProfilePreview(session?.user?.email);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [membershipsOwnerId, setMembershipsOwnerId] = useState<string | null>(null);
  const [attendanceMembership, setAttendanceMembership] = useState<{
    userId: string; result: "unavailable" | "authorized" | "denied";
  } | null>(null);
  const [attendanceDeniedScope, setAttendanceDeniedScope] = useState("");
  const [activeOrganizationId, setActiveOrgId] = useState<string | null>(null);
  useMemberPresenceHeartbeat(hasAuthorizedSession ? activeOrganizationId : null, session?.user?.id);
  const [isLoading, setIsLoading] = useState(true);
  const [devProfilePreview, setDevProfilePreviewState] = useState<DevProfilePreview>("auto");
  const [memberPermissions, setMemberPermissions] = useState<
    Partial<Record<MemberPermissionKey, boolean>>
  >({});
  const [permissionsFetchLoading, setPermissionsFetchLoading] = useState(false);
  const [resolvedPermissionsRequestKey, setResolvedPermissionsRequestKey] = useState("");
  const hasLoadedOrganizationsRef = useRef(false);
  const fetchControllerRef = useRef<AbortController | null>(null);
  const namesConfirmedDuringFetch = useRef(new Map<string, string>());
  const renameInFlight = useRef(false);
  const permissionsInFlightRef = useRef<Promise<void> | null>(null);
  const permissionsRequestKeyRef = useRef("");
  const lastFetchTokenRef = useRef("");
  const lastFetchErrorAtRef = useRef(0);
  const organizationsUserIdRef = useRef<string | null>(null);
  const currentPermissionsRequestKey = session?.user?.id && activeOrganizationId
    ? `${session.user.id}:${activeOrganizationId}`
    : "";
  const permissionsLoading = resolvePermissionsLoading({
    currentRequestKey: currentPermissionsRequestKey,
    resolvedRequestKey: resolvedPermissionsRequestKey,
    fetchLoading: permissionsFetchLoading,
  });

  useRenderDiagnostic("OrganizationProvider", {
    activeOrganizationId,
    isLoading,
    permissionsLoading,
    "organizations.length": organizations.length,
    sessionUserId: session?.user?.id ?? null,
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const preview = canPreview ? await getDevProfilePreview() : "auto";
        if (!alive) return;
        setDevProfilePreviewState(preview);
      } catch {
        if (!alive) return;
        setDevProfilePreviewState("auto");
      }
    })();
    return () => {
      alive = false;
    };
  }, [session?.user?.id, canPreview]);

  const setDevProfilePreview = useCallback(async (preview: DevProfilePreview) => {
    if (preview !== "auto" && !canPreview) return;
    setDevProfilePreviewState(preview);
    await persistDevProfilePreview(preview);
  }, [canPreview]);

  const refreshMemberPermissions = useCallback(async () => {
    const userId = session?.user?.id ?? "";
    const organizationId = activeOrganizationId ?? "";
    if (!hasAuthorizedSession || !userId || !organizationId) {
      permissionsRequestKeyRef.current = "";
      setMemberPermissions({});
      setResolvedPermissionsRequestKey("");
      setPermissionsFetchLoading(false);
      return;
    }

    const requestKey = `${userId}:${organizationId}`;
    if (permissionsInFlightRef.current && permissionsRequestKeyRef.current === requestKey) {
      await permissionsInFlightRef.current;
      return;
    }

    permissionsRequestKeyRef.current = requestKey;

    let requestPromise: Promise<void> = Promise.resolve();
    requestPromise = (async () => {
      setPermissionsFetchLoading(true);
      try {
        const rows = await getMyMemberPermissions(organizationId);
        if (permissionsRequestKeyRef.current !== requestKey) return;

        const mapped: Partial<Record<MemberPermissionKey, boolean>> = {};
        rows.forEach((row) => {
          mapped[row.permissionKey] = row.isAllowed;
        });
        setMemberPermissions(mapped);
        const member = organizations.find(org => org.id === organizationId);
        if (Platform.OS === "android" && member) {
          const denied = member.role_level < 50 && mapped.classes !== true;
          setAttendanceDeniedScope(denied ? requestKey : "");
          if (denied) await forgetAttendanceResumeTarget(userId, organizationId);
        }
      } catch (err) {
        if (permissionsRequestKeyRef.current !== requestKey) return;
        if (isExpectedSessionConnectivityError(err)) {
          logExpectedProviderWarning("permissoes", err);
        } else {
          console.error("OrganizationProvider permissions error:", err);
        }
        setMemberPermissions({});
      } finally {
        if (permissionsInFlightRef.current === requestPromise) {
          permissionsInFlightRef.current = null;
        }
        if (permissionsRequestKeyRef.current === requestKey) {
          setResolvedPermissionsRequestKey(requestKey);
          setPermissionsFetchLoading(false);
        }
      }
    })();

    permissionsInFlightRef.current = requestPromise;
    await requestPromise;
  }, [activeOrganizationId, hasAuthorizedSession, organizations, session]);

  useEffect(() => {
    if (!hasAuthorizedSession || !session || !activeOrganizationId) {
      Promise.resolve().then(() => {
        setMemberPermissions({});
      });
      Promise.resolve().then(() => {
        setPermissionsFetchLoading(false);
      });
      return;
    }

    // Clear stale permissions from previous org/profile before fresh load.
    Promise.resolve().then(() => {
      setMemberPermissions({});
    });
    Promise.resolve().then(() => {
      setPermissionsFetchLoading(true);
    });
  }, [activeOrganizationId, hasAuthorizedSession, session]);

  const fetchOrganizations = useCallback(async () => {
    const accessToken = hasAuthorizedSession ? session?.access_token ?? "" : "";
    const identity = getSessionIdentity();
    if (identity.userId !== (session?.user.id ?? "")) return;
    const userChanged = organizationsUserIdRef.current !== identity.userId;
    if (userChanged) {
      const hadPreviousUser = organizationsUserIdRef.current !== null;
      organizationsUserIdRef.current = identity.userId;
      fetchControllerRef.current?.abort();
      fetchControllerRef.current = null;
      hasLoadedOrganizationsRef.current = false;
      smartSync.handleOrganizationSwitch();
      clearAiCache();
      if (hadPreviousUser) await clearLocalReadCaches();
      if (!isSessionIdentityCurrent(identity)) return;
      setOrganizations([]);
      setActiveOrgId(null);
      if (hadPreviousUser || !accessToken) {
        await AsyncStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
        if (!isSessionIdentityCurrent(identity)) return;
      }
    }
    if (!accessToken) {
      fetchControllerRef.current?.abort();
      fetchControllerRef.current = null;
      lastFetchTokenRef.current = "";
      lastFetchErrorAtRef.current = 0;
      setOrganizations([]);
      setActiveOrgId(null);
      clearAiCache();
      hasLoadedOrganizationsRef.current = false;
      setIsLoading(false);
      return;
    }

    if (fetchControllerRef.current && !fetchControllerRef.current.signal.aborted) {
      return;
    }

    const now = Date.now();
    const sameToken = lastFetchTokenRef.current === accessToken;
    const isCoolingDown =
      sameToken &&
      lastFetchErrorAtRef.current > 0 &&
      now - lastFetchErrorAtRef.current < 2500;
    if (isCoolingDown) {
      return;
    }
    lastFetchTokenRef.current = accessToken;

    const isFirstLoad = !hasLoadedOrganizationsRef.current;
    if (isFirstLoad) {
      setIsLoading(true);
    }

    const controller = new AbortController();
    fetchControllerRef.current = controller;
    namesConfirmedDuringFetch.current.clear();

    try {
      const fetchOrganizationsWithToken = async (token: string) =>
        postSupabaseRpc({
          path: "get_my_organizations",
          token,
          signal: controller.signal,
        });

      let res = await fetchOrganizationsWithToken(accessToken);
      assertSessionIdentity(identity);
      if (res.status === 401) {
        const refreshed = await forceRefreshAccessToken();
        assertSessionIdentity(identity);
        if (refreshed) {
          res = await fetchOrganizationsWithToken(refreshed);
        }
      }

      if (!res.ok) {
        const details = await res.text();
        assertSessionIdentity(identity);
        const reason = details?.trim() || `status ${res.status}`;
        if (isMissingOrganizationsRpc(res.status, reason)) {
          setAttendanceMembership({ userId: identity.userId, result: "denied" });
          if (Platform.OS === "android") await forgetAttendanceResumeTarget(identity.userId);
          assertSessionIdentity(identity);
          await AsyncStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
          assertSessionIdentity(identity);
          setOrganizations([]);
          setActiveOrgId(null);
          hasLoadedOrganizationsRef.current = true;
          lastFetchErrorAtRef.current = 0;
          return;
        }
        throw Object.assign(new Error(`Failed to fetch organizations: ${reason}`), { status: res.status });
      }

      const data = (await res.json()) as Organization[];
      assertSessionIdentity(identity);
      setMembershipsOwnerId(identity.userId);
      setOrganizations(data.map((org) => {
        const name = namesConfirmedDuringFetch.current.get(org.id);
        return name ? { ...org, name } : org;
      }));

      if (data.length === 0) {
        setAttendanceMembership({ userId: identity.userId, result: "denied" });
        if (Platform.OS === "android") await forgetAttendanceResumeTarget(identity.userId);
        assertSessionIdentity(identity);
        await AsyncStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
        assertSessionIdentity(identity);
        setActiveOrgId(null);
      } else {
        const preferenceKey = activeOrgKey(identity.userId);
        const saved = await AsyncStorage.getItem(preferenceKey);
        assertSessionIdentity(identity);
        const selected = data.find((organization) => organization.id === saved)?.id ?? data[0].id;
        await AsyncStorage.setItem(ACTIVE_ORG_STORAGE_KEY, selected);
        assertSessionIdentity(identity);
        setActiveOrgId(selected);
        setAttendanceMembership({ userId: identity.userId, result: "authorized" });
      }
      hasLoadedOrganizationsRef.current = true;
      lastFetchErrorAtRef.current = 0;
      if (data.length > 0 && isSessionIdentityCurrent(identity)) smartSync.resumeSync();
    } catch (err) {
      if (!isSessionIdentityCurrent(identity)) return;
      if (isRequestCancellationError(err)) {
        return;
      }
      const transient = err instanceof Error && isTransientRoleError(err) &&
        (err as Error & { status?: number }).status !== 429;
      setAttendanceMembership({ userId: identity.userId, result: transient ? "unavailable" : "denied" });
      if (Platform.OS === "android" && !transient) {
        if ((err as { status?: number })?.status === 401 || (err as { status?: number })?.status === 403) {
          await forgetAttendanceResumeTarget(identity.userId);
        }
        if (!isSessionIdentityCurrent(identity)) return;
      }
      if (isExpectedSessionConnectivityError(err)) {
        logExpectedProviderWarning("organizacoes", err);
      } else {
        console.error("OrganizationProvider fetch error:", err);
      }
      if (isFirstLoad && isSessionIdentityCurrent(identity)) {
        setOrganizations([]);
        setActiveOrgId(null);
      }
      lastFetchErrorAtRef.current = Date.now();
    } finally {
      if (fetchControllerRef.current === controller) {
        fetchControllerRef.current = null;
      }
      if (isFirstLoad && isSessionIdentityCurrent(identity)) {
        setIsLoading(false);
      }
    }
  }, [hasAuthorizedSession, session?.access_token, session?.user]);

  const setActiveOrganizationId = useCallback(async (orgId: string | null, isStillRequested?: () => boolean) => {
    if (orgId === activeOrganizationId || isStillRequested?.() === false) return;
    const identity = getSessionIdentity();
    if (!identity.userId) return;
    const preferenceKey = activeOrgKey(identity.userId);
    smartSync.handleOrganizationSwitch();
    clearAiCache();
    await clearLocalReadCaches();
    assertSessionIdentity(identity);
    if (isStillRequested?.() === false) {
      smartSync.resumeSync();
      return;
    }
    if (orgId) {
      await AsyncStorage.multiSet([[preferenceKey, orgId], [ACTIVE_ORG_STORAGE_KEY, orgId]]);
    } else {
      await AsyncStorage.multiRemove([preferenceKey, ACTIVE_ORG_STORAGE_KEY]);
    }
    assertSessionIdentity(identity);
    setActiveOrgId(orgId);
    smartSync.resumeSync();
  }, [activeOrganizationId]);

  const currentMembership = organizations.find((org) => org.id === activeOrganizationId);
  const canRenameActiveOrganization = Boolean(hasAuthorizedSession && membershipsOwnerId === session?.user.id &&
    currentMembership && currentMembership.role_level >= 50);
  const updateOrganization = useCallback(async <T extends { name: string },>(
    organizationId: string, persist: (identity: ReturnType<typeof getSessionIdentity>) => Promise<T>,
  ) => {
    if (!canRenameActiveOrganization || !currentMembership || currentMembership.id !== organizationId) {
      throw new Error("Apenas a coordenação da instituição ativa pode alterar o nome.");
    }
    if (renameInFlight.current) throw new Error("Aguarde a alteração em andamento.");
    const identity = getSessionIdentity();
    const generation = getReadCacheGeneration();
    const assertCurrent = () => {
      assertSessionIdentity(identity);
      if (!identity.userId || identity.userId !== session?.user.id ||
          organizationsUserIdRef.current !== identity.userId || generation !== getReadCacheGeneration()) {
        throw new Error("A instituição ou conta ativa mudou. Abra a ficha novamente.");
      }
    };
    assertCurrent();
    renameInFlight.current = true;
    try {
      if (await getActiveOrganizationId() !== organizationId) {
        throw new Error("A instituição ativa mudou. Abra a ficha novamente.");
      }
      assertCurrent();
      const confirmed = await persist(identity);
      assertCurrent();
      const name = confirmed.name;
      if (fetchControllerRef.current) namesConfirmedDuringFetch.current.set(organizationId, name);
      setOrganizations((current) => current.map((org) => org.id === organizationId ? { ...org, name } : org));
      return confirmed;
    } finally {
      renameInFlight.current = false;
    }
  }, [canRenameActiveOrganization, currentMembership, session?.user.id]);

  const renameOrganization = useCallback(async (organizationId: string, input: string) => {
    const name = input.trim();
    if (!name) throw new Error("Informe o nome da instituição.");
    const confirmed = await updateOrganization(organizationId, async identity => {
      const rows = await supabasePatch<{ id: string; name: string }[]>(
        `/organizations?id=eq.${encodeURIComponent(organizationId)}&name=eq.${encodeURIComponent(currentMembership?.name ?? "")}&select=id,name`,
        { name },
        { Prefer: "return=representation" },
        identity,
      );
      if (rows.length !== 1 || rows[0].id !== organizationId || rows[0].name !== name) {
        throw new Error("O servidor não confirmou o novo nome. Atualize a página e tente novamente.");
      }
      return rows[0];
    });
    return confirmed.name;
  }, [currentMembership, updateOrganization]);

  const updateOrganizationProfile = useCallback((organizationId: string, profile: OrganizationProfile, expected: OrganizationProfile) =>
    updateOrganization(organizationId, async identity => {
      // Load the profile repository only when a coordinator saves this form.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { saveOrganizationProfile } = require("../db/organization-profile") as typeof import("../db/organization-profile");
      assertSessionIdentity(identity);
      return saveOrganizationProfile(organizationId, profile, expected);
    }), [updateOrganization]);

  const updateOrganizationUnitProfile = useCallback((
    organizationId: string, unitName: string,
    profile: OrganizationUnitProfileFields,
    revision: number | null,
    options: OrganizationUnitProfileSaveOptions & { organizationName: string },
  ) => updateOrganization(organizationId, async identity => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { saveOrganizationUnitProfile } = require("../db/organization-unit-profile") as typeof import("../db/organization-unit-profile");
    assertSessionIdentity(identity);
    const saved = await saveOrganizationUnitProfile(organizationId, unitName, profile, revision, options);
    return { name: options.organizationName.trim(), saved };
  }).then(result => result.saved), [updateOrganization]);

  const createOrganization = useCallback(async (name: string): Promise<string> => {
      if (!hasAuthorizedSession || !session?.access_token) throw new Error("Not authenticated");

      const res = await postSupabaseRpc({
        path: "create_organization_with_admin",
        token: session.access_token,
        body: JSON.stringify({ org_name: name }),
      });

      if (!res.ok) throw new Error("Failed to create organization");

      const orgId = (await res.json()) as string;
      await fetchOrganizations();
      await setActiveOrganizationId(orgId);
      return orgId;
    }, [fetchOrganizations, hasAuthorizedSession, session, setActiveOrganizationId]);

  useEffect(() => {
    Promise.resolve().then(() => {
      void fetchOrganizations();
    });
  }, [fetchOrganizations]);

  useEffect(() => {
    if (!hasAuthorizedSession || Platform.OS !== "web" || typeof window === "undefined") return;
    const retryAfterReconnect = () => {
      if (!lastFetchErrorAtRef.current) return;
      lastFetchErrorAtRef.current = 0;
      void fetchOrganizations();
    };
    window.addEventListener("online", retryAfterReconnect);
    return () => window.removeEventListener("online", retryAfterReconnect);
  }, [fetchOrganizations, hasAuthorizedSession]);

  useEffect(() => {
    return () => {
      fetchControllerRef.current?.abort();
      fetchControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      void refreshMemberPermissions();
    });
  }, [refreshMemberPermissions]);

  const activeOrganization = useMemo(() => {
    const org = organizations.find((o) => o.id === activeOrganizationId) ?? null;
    if (!org) return null;

    if (canPreview && devProfilePreview === "admin") {
      return { ...org, role_level: Math.max(org.role_level ?? 0, 50) };
    }
    if (canPreview && (devProfilePreview === "professor" || devProfilePreview === "student")) {
      return { ...org, role_level: Math.min(org.role_level ?? 0, 10) };
    }
    return org;
  }, [organizations, activeOrganizationId, devProfilePreview, canPreview]);

  const value = useMemo(
    // The memo exposes these callbacks. Their refs are accessed when invoked by consumers.
    /* eslint-disable react-hooks/refs */
    () => ({
      organizations,
      activeOrganizationId,
      activeOrganization,
      attendanceRecoveryMembership: attendanceMembership?.userId === session?.user.id ? attendanceMembership?.result : undefined,
      attendancePermissionDenied: Boolean(currentPermissionsRequestKey && attendanceDeniedScope === currentPermissionsRequestKey),
      isLoading,
      setActiveOrganizationId,
      fetchOrganizations,
      createOrganization,
      canRenameActiveOrganization,
      renameOrganization,
      updateOrganizationProfile,
      updateOrganizationUnitProfile,
      devProfilePreview,
      setDevProfilePreview,
      memberPermissions,
      permissionsLoading,
      refreshMemberPermissions,
    }),
    /* eslint-enable react-hooks/refs */
    [
      attendanceMembership,
      attendanceDeniedScope,
      currentPermissionsRequestKey,
      session?.user.id,
      organizations,
      activeOrganizationId,
      activeOrganization,
      isLoading,
      setActiveOrganizationId,
      fetchOrganizations,
      createOrganization,
      canRenameActiveOrganization,
      renameOrganization,
      updateOrganizationProfile,
      updateOrganizationUnitProfile,
      devProfilePreview,
      setDevProfilePreview,
      memberPermissions,
      permissionsLoading,
      refreshMemberPermissions,
    ]
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}
