import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, KeyboardAvoidingView, Platform, View } from "react-native";
import { ScrollView, TextInput } from "../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../src/ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";

import { getInviteErrorCode } from "../src/api/invite-errors";
import {
  familyAccessErrorMessage,
  requestFamilyAccess,
  type FamilyAccessIntent,
} from "../src/api/family-access-request";
import { FamilyAccessIntentFields } from "../src/screens/family/FamilyAccessIntentFields";
import {
  searchAccessRequestOrganizations,
  type AccessRequestOrganization,
} from "../src/api/organization-access-requests";
import { claimStudentInvite } from "../src/api/student-invite";
import { requestAccessReview } from "../src/api/access-request";
import { resumeStaffSignup } from "../src/api/staff-invite";
import { claimTrainerInvite } from "../src/api/trainer-invite";
import { useAuth } from "../src/auth/auth";
import {
  clearPendingInvite,
  clearPendingTrainerInvite,
  getPendingInvite,
  getPendingTrainerInvite,
  requiresTrainerInviteEmailVerification,
  savePendingTrainerInvite,
  shouldReturnTrainerInviteToSignup,
} from "../src/auth/pending-invite";
import {
  getPendingInviteCopy,
  isTerminalPendingInviteIssue,
  resolvePendingRoleHome,
  resolvePendingInviteViewState,
  type PendingInviteIssue,
} from "../src/auth/pending-invite-view";
import { resolvePendingInviteEntry } from "../src/auth/pending-invite-entry";
import { useRole } from "../src/auth/role";
import { getStudentAccessPendingCopy } from "../src/auth/student-access-reconciliation";
import { getOrganizationBranding } from "../src/db/organization-branding";
import { getOrganizationDiscoveryProfile } from "../src/db/organization-discovery-profile";
import { listOrganizationDiscoveryUnits } from "../src/db/organization-discovery-units";
import { markRender, measureAsync } from "../src/observability/perf";
import { compactUiMetrics, radius, spacing } from "../src/theme/tokens";
import { Pressable } from "../src/ui/Pressable";
import { useAppTheme } from "../src/ui/app-theme";
import { GoAtletaIcon } from "../src/ui/icon-registry";
import { Button } from "../src/ui/Button";
import { OrganizationDiscoveryCard } from "../src/screens/auth/OrganizationDiscoveryCard";
import { InstitutionEnrollmentPanel } from "../src/screens/auth/InstitutionEnrollmentPanel";
import { usePendingAccessRequest } from "../src/screens/auth/usePendingAccessRequest";

// perf-check: ignore-inline-row-style - the capped five-item dropdown uses theme-dependent row colors and is not a virtualized list.

function PulseRadarBadge({
  approved,
  blocked,
}: {
  approved?: boolean;
  blocked?: boolean;
}) {
  const { colors } = useAppTheme();
  const badgeSize = 28;
  const badgeFrame = {
    width: compactUiMetrics.touchTarget + spacing.sm,
    height: compactUiMetrics.touchTarget + spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  } as const;
  const badgeCircle = { width: badgeSize, height: badgeSize, borderRadius: badgeSize / 2 };
  const [pulseAnim] = useState(() => new Animated.Value(0));
  const [successAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (approved) {
      Animated.spring(successAnim, {
        toValue: 1,
        friction: 6,
        tension: 90,
        useNativeDriver: Platform.OS !== "web",
      }).start();
      return;
    }

    const animation = Animated.loop(
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 2400,
        easing: Easing.out(Easing.ease),
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [approved, pulseAnim, successAnim]);

  const ring1Scale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.6],
  });

  const ring1Opacity = pulseAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.45, 0.2, 0],
  });

  const ring2Scale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.1],
  });

  const ring2Opacity = pulseAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.25, 0.1, 0],
  });

  const successScale = successAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 1],
  });

  const successRippleScale = successAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.2],
  });

  const successRippleOpacity = successAnim.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0.7, 0.3, 0],
  });

  const checkIconScale = successAnim.interpolate({
    inputRange: [0, 0.6, 1],
    outputRange: [0, 1.3, 1],
  });

  if (approved) {
    return (
      <View style={badgeFrame} aria-hidden>
        <Animated.View
          style={{
            position: "absolute",
            ...badgeCircle,
            backgroundColor: "#86efac",
            opacity: successRippleOpacity,
            transform: [{ scale: successRippleScale }],
          }}
        />
        <Animated.View
          style={{
            ...badgeCircle,
            backgroundColor: "#dcfce7",
            borderWidth: 1.5,
            borderColor: "#86efac",
            alignItems: "center",
            justifyContent: "center",
            transform: [{ scale: successScale }],
          }}
        >
          <Animated.View style={{ transform: [{ scale: checkIconScale }] }}>
            <GoAtletaIcon name="checkmarkCircle" size={compactUiMetrics.iconSize} color="#166534" />
          </Animated.View>
        </Animated.View>
      </View>
    );
  }

  if (blocked) {
    return (
      <View style={badgeFrame} aria-hidden>
        <View
          style={{
            ...badgeCircle,
            backgroundColor: colors.dangerBg,
            borderWidth: 1.5,
            borderColor: colors.dangerBorder,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <GoAtletaIcon
            name="warningCircle"
            size={compactUiMetrics.iconSize}
            color={colors.dangerText}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={badgeFrame} aria-hidden>
      <Animated.View
        style={{
          position: "absolute",
          ...badgeCircle,
          backgroundColor: colors.primaryBg,
          opacity: ring2Opacity,
          transform: [{ scale: ring2Scale }],
        }}
      />
      <Animated.View
        style={{
          position: "absolute",
          ...badgeCircle,
          backgroundColor: colors.primaryBg,
          opacity: ring1Opacity,
          transform: [{ scale: ring1Scale }],
        }}
      />
      <View
        style={{
          ...badgeCircle,
          backgroundColor: colors.card,
          borderWidth: 1.5,
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <GoAtletaIcon name="personSolid" size={compactUiMetrics.iconSize} color={colors.primaryBg} />
      </View>
    </View>
  );
}

const parseInviteError = (error: unknown) => {
  const code = getInviteErrorCode(error);
  if (code === "INVITE_EXPIRED") {
    return {
      message: "Solicite um novo convite à organização.",
      issue: "expired" as const,
    };
  }
  if (code === "INVITE_ALREADY_USED" || code === "INVITE_LIMIT_REACHED") {
    return {
      message: "Entre com a conta que já aceitou o convite ou solicite outro.",
      issue: "already_used" as const,
    };
  }
  if (code === "INVITE_REVOKED") {
    return {
      message: "Solicite um novo convite à organização.",
      issue: "revoked" as const,
    };
  }
  if (code === "INVITE_INVALID") {
    return {
      message: "O link informado não é válido.",
      issue: "failed" as const,
    };
  }
  if (code === "STUDENT_ALREADY_LINKED") {
    return {
      message: "Seu acesso já está vinculado.",
      issue: "already_used" as const,
    };
  }
  if (code === "UNAUTHORIZED" || code === "MISSING_AUTH_TOKEN") {
    return {
      message: "Sessão expirada. Entre novamente.",
      issue: "failed" as const,
    };
  }
  if (code === "EMAIL_NOT_VERIFIED") {
    return {
      message: "Confirme seu e-mail para aplicar o convite.",
      issue: "failed" as const,
    };
  }
  if (code === "INVITE_EMAIL_MISMATCH") {
    return {
      message: "Entre com o e-mail que recebeu o convite.",
      issue: "failed" as const,
    };
  }
  if (code === "FORBIDDEN" || code === "ORG_FORBIDDEN") {
    return {
      message: "Sem permissão para validar o convite.",
      issue: "failed" as const,
    };
  }
  return {
    message: "Tente novamente ou solicite outro convite.",
    issue: "failed" as const,
  };
};

export default function PendingScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  // Public self-service is a relationship request, never a staff role inferred from a URL.
  const [requestIntent, setRequestIntent] = useState<FamilyAccessIntent | null>(
    null,
  );
  const [requestMode, setRequestMode] = useState<"family" | "staff">("family");
  const [requestedStudentName, setRequestedStudentName] = useState("");
  const [requestedRelationshipLabel, setRequestedRelationshipLabel] =
    useState("");
  const [correctingRequest, setCorrectingRequest] = useState(false);
  const validRelationshipRequest = Boolean(
    requestIntent &&
    requestedStudentName.trim() &&
    (requestIntent !== "guardian" || requestedRelationshipLabel.trim()),
  );
  markRender("screen.pending.render.root");
  const { colors } = useAppTheme();
  const router = useRouter();
  const {
    session,
    signOut,
    resendSignupCode,
    loading: authLoading,
  } = useAuth();
  const {
    refresh,
    role,
    loading: roleLoading,
    studentAccessResolution,
    availableRoles,
    setActiveRole,
  } = useRole();
  const [inviteBusy, setInviteBusy] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [inviteIssue, setInviteIssue] = useState<PendingInviteIssue>(null);
  const [storedToken, setStoredToken] = useState("");
  const [storedTrainerCode, setStoredTrainerCode] = useState("");
  const [accessApproved, setAccessApproved] = useState(false);
  const [inviteEntryOpen, setInviteEntryOpen] = useState(false);
  const [inviteEntry, setInviteEntry] = useState("");
  const [inviteEntryError, setInviteEntryError] = useState("");
  const [organizationQuery, setOrganizationQuery] = useState("");
  const organizationInputRef = useRef<TextInput>(null);
  const [organizationSearch, setOrganizationSearch] = useState<{
    userId: string;
    query: string;
    results: AccessRequestOrganization[];
    failed?: boolean;
  }>();
  const [organizationSelection, setOrganizationSelection] =
    useState<(AccessRequestOrganization & { selectedBy: string }) | null>(null);
  const [enrollmentEntry, setEnrollmentEntry] = useState<{
    organization: NonNullable<typeof organizationSelection>;
    requestState: string;
  } | null>(null);
  const [submittedAccessId, setSubmittedAccessId] = useState<string | null>(null);
  const [choosingAnotherInstitution, setChoosingAnotherInstitution] = useState(false);
  const sessionUserId = session?.user.id;
  const selectedOrganization = organizationSelection?.selectedBy === sessionUserId ? organizationSelection : null;
  const selectedOrganizationId = selectedOrganization?.id;
  const [discovery, setDiscovery] = useState<{
    selection: typeof organizationSelection;
    profile: Awaited<ReturnType<typeof getOrganizationDiscoveryProfile>>;
    units: Awaited<ReturnType<typeof listOrganizationDiscoveryUnits>>;
    attempt: number;
    failed: boolean;
  }>();
  const [discoveryAttempt, setDiscoveryAttempt] = useState(0);
  const currentDiscovery = discovery?.selection === selectedOrganization ? discovery : undefined;
  const [branding, setBranding] = useState<{
    selection: typeof organizationSelection;
    images: Awaited<ReturnType<typeof getOrganizationBranding>>;
  }>();
  const currentBranding = branding?.selection === selectedOrganization ? branding?.images : undefined;
  const [organizationPickerOpen, setOrganizationPickerOpen] = useState(false);
  const normalizedOrganizationQuery = organizationQuery.trim();
  const hasOrganizationDraft = !!selectedOrganization && normalizedOrganizationQuery !== selectedOrganization.name.trim();
  const showOrganizationPicker = organizationPickerOpen && (!selectedOrganization || hasOrganizationDraft);
  const organizationOverlayZIndex = Platform.OS === "web" && showOrganizationPicker ? 10 : undefined;
  const currentOrganizationSearch = organizationSearch?.userId === sessionUserId &&
    organizationSearch?.query === normalizedOrganizationQuery ? organizationSearch : undefined;
  const organizations = currentOrganizationSearch?.results ?? [];
  const closeOrganizationPicker = () => {
    setOrganizationPickerOpen(false);
    if (selectedOrganization) setOrganizationQuery(selectedOrganization.name);
  };
  const {
    request: latestAccessRequest,
    error: accessRequestError,
    loading: accessRequestLoading,
    observedPending: observedAthletePending,
    reload: loadAccessRequest,
  } = usePendingAccessRequest(sessionUserId ?? null);
  const linkingFromFamily = returnTo === "/family/profile" && (role === "family" || availableRoles.includes("family"));
  const hidePriorRequest = linkingFromFamily && (
    choosingAnotherInstitution || (latestAccessRequest?.status === "approved" &&
      !observedAthletePending && latestAccessRequest.id !== submittedAccessId)
  );
  const accessRequest = hidePriorRequest ? null : latestAccessRequest;
  const onFamilyRequestSent = (id?: string) => {
    if (id) {
      setSubmittedAccessId(id);
      setChoosingAnotherInstitution(false);
    }
    return loadAccessRequest();
  };
  const [accessRequestBusy, setAccessRequestBusy] = useState(false);
  const requestLock = useRef(false);
  const autoClaimedRef = useRef(false);
  const [textAnim] = useState(() => new Animated.Value(0));
  const [inviteEntryAnim] = useState(() => new Animated.Value(0));
  const [inviteShakeAnim] = useState(() => new Animated.Value(0));
  const resolvedRoleHome = resolvePendingRoleHome(role);

  useEffect(() => {
    if (!selectedOrganizationId || !selectedOrganization) return;
    let current = true;
    void getOrganizationBranding(selectedOrganizationId).then(images => {
      if (current) setBranding({ selection: selectedOrganization, images });
    }).catch(() => {
      // Branding can be unavailable while the existing discovery data remains usable.
    });
    void Promise.allSettled([
      getOrganizationDiscoveryProfile(selectedOrganizationId),
      listOrganizationDiscoveryUnits(selectedOrganizationId),
    ]).then(([profile, units]) => {
      if (!current) return;
      setDiscovery({
        selection: selectedOrganization,
        profile: profile.status === "fulfilled" ? profile.value : null,
        units: units.status === "fulfilled" ? units.value : [],
        attempt: discoveryAttempt,
        failed: profile.status === "rejected" || units.status === "rejected",
      });
    });
    return () => { current = false; };
  }, [selectedOrganization, selectedOrganizationId, discoveryAttempt]);

  useEffect(() => {
    if (
      !sessionUserId ||
      accessRequest?.status === "pending" ||
      !showOrganizationPicker ||
      currentOrganizationSearch
    )
      return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const results = await searchAccessRequestOrganizations(normalizedOrganizationQuery);
        if (!cancelled) setOrganizationSearch({ userId: sessionUserId, query: normalizedOrganizationQuery, results });
      } catch {
        if (!cancelled) {
          setOrganizationSearch({ userId: sessionUserId, query: normalizedOrganizationQuery, results: [], failed: true });
        }
      }
    }, 240);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    accessRequest?.status,
    currentOrganizationSearch,
    normalizedOrganizationQuery,
    sessionUserId,
    showOrganizationPicker,
  ]);

  const submitAccessRequest = async (organization: AccessRequestOrganization | null = selectedOrganization) => {
    if (!organization || requestLock.current) return;
    requestLock.current = true;
    setAccessRequestBusy(true);
    setMessage("");
    try {
      if (!requestIntent || !validRelationshipRequest)
        throw new Error("Informe seu vínculo e os dados do atleta.");
      const requestId = await requestFamilyAccess({
        organizationId: organization.id,
        kind: requestIntent,
        studentName: requestedStudentName,
        relationshipLabel: requestedRelationshipLabel,
      });
      setCorrectingRequest(false);
      await onFamilyRequestSent(requestId);
    } catch (error) {
      setMessage(familyAccessErrorMessage(error));
    } finally {
      requestLock.current = false;
      setAccessRequestBusy(false);
    }
  };

  const submitStaffAccessRequest = async () => {
    if (!selectedOrganization || requestLock.current) return;
    requestLock.current = true;
    setAccessRequestBusy(true);
    setMessage("");
    try {
      await requestAccessReview({
        organizationId: selectedOrganization.id,
      });
      await loadAccessRequest();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar a solicitação.",
      );
    } finally {
      requestLock.current = false;
      setAccessRequestBusy(false);
    }
  };

  useEffect(() => {
    if (accessApproved) {
      Animated.timing(textAnim, {
        toValue: 1,
        duration: 450,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== "web",
      }).start();

      const timer = setTimeout(() => {
        router.replace("/");
      }, 1800);
      return () => clearTimeout(timer);
    }
  }, [accessApproved, resolvedRoleHome, router, textAnim]);

  const handleStoredTrainerInvite = useCallback(
    async (codeOverride?: string) => {
      const code = (codeOverride ?? storedTrainerCode).trim();
      if (!code || inviteBusy) return;
      setInviteBusy(true);
      setInviteIssue(null);
      setMessage("");
      try {
        if (session?.user.app_metadata?.staff_invite_setup_required === true) {
          await resumeStaffSignup(code, session);
          router.replace({ pathname: "/staff-invite", params: { code } });
          return;
        }
        await claimTrainerInvite(code);
        setAccessApproved(true);
        await clearPendingTrainerInvite();
        await refresh();
        router.replace("/");
      } catch (error) {
        const errorCode = getInviteErrorCode(error);
        if (errorCode === "STAFF_SETUP_REQUIRED") {
          router.replace({ pathname: "/staff-invite", params: { code } });
          return;
        }
        const parsed = parseInviteError(error);
        setInviteIssue(parsed.issue);
        setMessage(parsed.message);
        if (
          [
            "INVITE_INVALID",
            "INVITE_EXPIRED",
            "INVITE_REVOKED",
            "INVITE_ALREADY_USED",
            "INVITE_LIMIT_REACHED",
          ].includes(errorCode)
        ) {
          await clearPendingTrainerInvite();
          setStoredTrainerCode("");
        }
      } finally {
        setInviteBusy(false);
      }
    },
    [storedTrainerCode, inviteBusy, session, router, refresh],
  );

  const handleStoredInvite = useCallback(
    async (tokenOverride?: string) => {
      const tokenValue = (tokenOverride ?? storedToken).trim();
      if (!tokenValue || inviteBusy) return;
      setInviteBusy(true);
      setInviteIssue(null);
      setMessage("");
      try {
        await claimStudentInvite(tokenValue);
        setAccessApproved(true);
        await clearPendingInvite();
        await refresh();
        router.replace("/student/home");
      } catch (error) {
        const parsed = parseInviteError(error);
        setInviteIssue(parsed.issue);
        setMessage(parsed.message);
      } finally {
        setInviteBusy(false);
      }
    },
    [storedToken, inviteBusy, refresh, router],
  );

  const clearStoredInvite = async () => {
    await Promise.all([clearPendingInvite(), clearPendingTrainerInvite()]);
    setStoredToken("");
    setStoredTrainerCode("");
    setInviteIssue(null);
    setMessage("");
    autoClaimedRef.current = false;
  };

  const handleBackToLogin = async () => {
    await signOut();
    router.replace("/login");
  };

  const handleInviteEntry = async () => {
    const resolved = resolvePendingInviteEntry(inviteEntry);
    if (!resolved) {
      setInviteEntryError("Link ou código inválido.");
      inviteShakeAnim.setValue(0);
      Animated.sequence([
        Animated.timing(inviteShakeAnim, {
          toValue: -7,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: 7,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: -5,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: 5,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: 0,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]).start();
      return;
    }
    setInviteEntryError("");
    if (resolved.kind === "route") {
      router.push(resolved.href as Parameters<typeof router.push>[0]);
      return;
    }
    setInviteBusy(true);
    try {
      if (session?.user.app_metadata?.staff_invite_setup_required === true) {
        await resumeStaffSignup(resolved.code, session);
        await savePendingTrainerInvite(resolved.code);
        setStoredTrainerCode(resolved.code);
        router.replace({
          pathname: "/staff-invite",
          params: { code: resolved.code },
        });
        return;
      }
      await claimTrainerInvite(resolved.code);
      setAccessApproved(true);
      await clearPendingTrainerInvite();
      await refresh();
      router.replace("/");
    } catch (error) {
      if (getInviteErrorCode(error) === "STAFF_SETUP_REQUIRED") {
        await savePendingTrainerInvite(resolved.code);
        setStoredTrainerCode(resolved.code);
        router.replace({
          pathname: "/staff-invite",
          params: { code: resolved.code },
        });
        return;
      }
      const parsed = parseInviteError(error);
      setInviteEntryError(parsed.message);
      inviteShakeAnim.setValue(0);
      Animated.sequence([
        Animated.timing(inviteShakeAnim, {
          toValue: -7,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: 7,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: -5,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: 5,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(inviteShakeAnim, {
          toValue: 0,
          duration: 45,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]).start();
    } finally {
      setInviteBusy(false);
    }
  };

  const openInviteEntry = () => {
    setInviteEntryError("");
    setInviteEntryOpen(true);
    inviteEntryAnim.setValue(0);
    Animated.spring(inviteEntryAnim, {
      toValue: 1,
      damping: 18,
      stiffness: 220,
      mass: 0.7,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  };

  const closeInviteEntry = () => {
    setInviteEntryError("");
    setInviteEntryOpen(false);
    setInviteEntry("");
    Animated.timing(inviteEntryAnim, {
      toValue: 0,
      duration: 160,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  };

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        if (
          Platform.OS !== "web" ||
          typeof document === "undefined" ||
          document.visibilityState === "visible"
        ) {
          await Promise.all([refresh({ silent: true }), loadAccessRequest()]);
        }
      } finally {
        if (!cancelled) timer = setTimeout(() => void poll(), 12000);
      }
    };
    timer = setTimeout(() => void poll(), 12000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [refresh, session, loadAccessRequest]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [token, trainerCode] = await measureAsync(
        "screen.pending.load.storedInvites",
        () => Promise.all([getPendingInvite(), getPendingTrainerInvite()]),
      );
      if (!alive) return;
      setStoredToken(token);
      setStoredTrainerCode(trainerCode);
      if (autoClaimedRef.current) return;
      if (
        shouldReturnTrainerInviteToSignup({
          authLoading,
          hasSession: Boolean(session),
          trainerCode,
        })
      ) {
        router.replace({
          pathname: "/signup",
          params: { inviteCode: trainerCode },
        });
        return;
      }
      if (authLoading) return;
      if (!token && !trainerCode) {
        if (
          resolvedRoleHome &&
          (observedAthletePending || accessRequest?.id === submittedAccessId) &&
          accessRequest?.status === "approved"
        ) {
          const nextRole =
            accessRequest.requestKind === "guardian" ? "family" : "student";
          if (!availableRoles.includes(nextRole)) return;
          if (role === nextRole || (await setActiveRole(nextRole))) {
            router.replace(
              nextRole === "family" ? "/family/home" : "/student/home",
            );
          }
        }
        return;
      }
      if (session && requiresTrainerInviteEmailVerification(session.user)) {
        const email = encodeURIComponent(session.user.email ?? "");
        router.replace(`/verify-email?email=${email}`);
        return;
      }
      autoClaimedRef.current = true;
      if (token) {
        await handleStoredInvite(token);
      } else {
        await handleStoredTrainerInvite(trainerCode);
      }
    })();
    return () => {
      alive = false;
    };
  }, [
    authLoading,
    handleStoredInvite,
    handleStoredTrainerInvite,
    resolvedRoleHome,
    router,
    session,
    accessRequest?.status,
    accessRequest?.requestKind,
    accessRequest?.id,
    submittedAccessId,
    observedAthletePending,
    availableRoles,
    role,
    setActiveRole,
  ]);

  const pendingViewState = resolvePendingInviteViewState({
    accessApproved,
    inviteBusy,
    issue: inviteIssue,
    hasStoredInvite: Boolean(storedToken || storedTrainerCode),
  });
  const studentAccessCopy =
    pendingViewState === "waiting" && !accessRequest && !linkingFromFamily
      ? getStudentAccessPendingCopy(studentAccessResolution)
      : null;
  const statusMessage = message || accessRequestError;
  const pendingCopy =
    pendingViewState !== "waiting"
      ? { ...getPendingInviteCopy(pendingViewState),
          subtitle: inviteIssue && message ? message : getPendingInviteCopy(pendingViewState).subtitle }
      : inviteEntryOpen && accessRequest?.status === "approved"
        ? { title: "Novo convite", subtitle: "Use o convite recebido." }
      : accessRequest?.status === "pending"
      ? {
          title: "Solicitação enviada",
          subtitle: `A ${accessRequest.organizationName ?? "instituição"} revisará seu acesso.`,
        }
      : accessRequest?.status === "approved"
        ? { title: "Vínculo aprovado", subtitle: "Confirmando seu acesso à instituição." }
      : accessRequest?.status === "rejected"
        ? {
            title: "Solicitação recusada",
            subtitle: "Fale com a coordenação ou solicite um novo vínculo.",
          }
        : studentAccessCopy
          ? {
              ...studentAccessCopy,
              subtitle: statusMessage || studentAccessCopy.subtitle,
            }
          : {
              title: "Encontre sua instituição",
              subtitle: "Solicite seu vínculo com a instituição.",
            };
  const hasTerminalInviteIssue = isTerminalPendingInviteIssue(pendingViewState);
  const isChoosingInstitution = pendingViewState === "waiting" && !studentAccessCopy &&
    accessRequest?.status !== "approved" && accessRequest?.status !== "pending";
  const enrollmentRequestState = `${accessRequest?.id ?? ""}:${accessRequest?.status ?? ""}`;
  const showEnrollment = isChoosingInstitution && requestMode === "family" && requestIntent &&
    validRelationshipRequest && !hasOrganizationDraft && selectedOrganization &&
    enrollmentEntry?.organization === selectedOrganization && enrollmentEntry.requestState === enrollmentRequestState;

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: colors.background,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <KeyboardAvoidingView
        style={{
          flex: 1,
          width: "100%",
          justifyContent: "center",
          alignItems: "center",
        }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={{
            width: "100%",
            ...Platform.select({ web: { scrollbarGutter: "stable both-edges" as const } }),
          }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: isChoosingInstitution ? "flex-start" : "center",
            alignItems: "center",
            paddingVertical: spacing.xl,
            paddingHorizontal: spacing.lg,
            width: "100%",
          }}
          keyboardShouldPersistTaps="handled"
        >
          {showEnrollment ? (
            <View style={{ width: "100%", maxWidth: 440 }}>
              <InstitutionEnrollmentPanel key={`${selectedOrganization.selectedBy}:${selectedOrganization.id}`}
                institutionName={selectedOrganization.name}
                request={{ organizationId: selectedOrganization.id, kind: requestIntent, studentName: requestedStudentName,
                  relationshipLabel: requestedRelationshipLabel }}
                onBack={() => setEnrollmentEntry(null)} onSent={onFamilyRequestSent} />
            </View>
          ) : <View
            style={{
              width: "100%",
              maxWidth: 440,
              alignSelf: "center",
              alignItems: "center",
              gap: spacing.lg,
            }}
          >
            <View style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ir para início"
                onPress={() => {
                  const safeReturnTo = linkingFromFamily ? "/family/profile" :
                    typeof returnTo === "string" &&
                    returnTo.startsWith("/student/")
                      ? returnTo
                      : "/student/home";
                  router.replace(safeReturnTo);
                }}
                style={({ pressed }) => ({
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  flexShrink: 0,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.secondaryBg,
                  opacity: pressed ? 0.78 : 1,
                })}
              >
                <GoAtletaIcon
                  name="chevronBack"
                  size={19}
                  color={colors.text}
                />
              </Pressable>
              <PulseRadarBadge
                approved={accessApproved}
                blocked={hasTerminalInviteIssue}
              />

              <Animated.View
                style={{
                  flex: 1,
                  minWidth: 0,
                  transform: [
                    {
                      translateY: textAnim.interpolate({
                        inputRange: [0, 0.4, 1],
                        outputRange: [0, -8, 0],
                      }),
                    },
                  ],
                }}
              >
                <Text
                  accessibilityRole="header"
                  style={{
                    color: colors.text,
                    fontSize: compactUiMetrics.titleFontSize,
                    fontWeight: "700",
                  }}
                >
                  {pendingCopy.title}
                </Text>
                <Text
                  style={{
                    color: colors.muted,
                    fontSize: compactUiMetrics.bodyFontSize,
                    lineHeight: compactUiMetrics.bodyLineHeight,
                  }}
                >
                  {pendingCopy.subtitle}
                </Text>
              </Animated.View>
            </View>

            {Boolean(storedToken || storedTrainerCode) && !hasTerminalInviteIssue && (
              <View
                style={{
                  width: "100%",
                  padding: spacing.md,
                  borderRadius: radius.container,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                  gap: spacing.sm,
                  alignItems: "center",
                }}
              >
                {!hasTerminalInviteIssue ? (
                  <Button
                    label={
                      inviteBusy
                        ? "Validando convite..."
                        : "Validar convite agora"
                    }
                    onPress={() =>
                      storedToken
                        ? handleStoredInvite()
                        : handleStoredTrainerInvite()
                    }
                    disabled={inviteBusy}
                  />
                ) : null}
                <Pressable
                  onPress={clearStoredInvite}
                  style={{ padding: spacing.xs }}
                >
                  <Text
                    style={{
                      color: colors.muted,
                      fontSize: compactUiMetrics.bodyFontSize,
                      fontWeight: "600",
                    }}
                  >
                    Descartar convite
                  </Text>
                </Pressable>
              </View>
            )}

            {inviteIssue && (hasTerminalInviteIssue || (!storedToken && !storedTrainerCode)) ? (
              <Button label="Usar outro convite" onPress={() => {
                void clearStoredInvite().then(openInviteEntry);
              }} />
            ) : null}

            {studentAccessCopy ? (
              <Button
                label={
                  verificationBusy
                    ? "Enviando..."
                    : roleLoading
                      ? "Verificando..."
                      : studentAccessCopy.action
                }
                disabled={roleLoading || verificationBusy}
                onPress={async () => {
                  if (studentAccessResolution === "verification_required") {
                    setVerificationBusy(true);
                    setMessage("");
                    try {
                      const email = session?.user.email ?? "";
                      await resendSignupCode(email, "verify-email");
                      router.push(
                        `/verify-email?email=${encodeURIComponent(email)}`,
                      );
                    } catch {
                      setMessage(
                        "Não foi possível enviar o código. Tente novamente.",
                      );
                    } finally {
                      setVerificationBusy(false);
                    }
                  } else {
                    void refresh();
                  }
                }}
              />
            ) : null}

            {pendingViewState === "waiting" && accessRequest?.status === "approved" && !inviteEntryOpen ? (
              <Button label={roleLoading ? "Verificando..." : "Verificar acesso"}
                disabled={roleLoading} onPress={() => { void refresh(); }} />
            ) : null}

            {pendingViewState === "waiting" && !studentAccessCopy && (accessRequest?.status !== "approved" || inviteEntryOpen) ? (
              <View
                style={{
                  width: "100%",
                  alignSelf: "center",
                  zIndex: organizationOverlayZIndex,
                  borderRadius: radius.container,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  padding: spacing.md,
                  gap: spacing.md,
                }}
              >
                {accessRequest?.status === "approved" ? null : accessRequest?.status === "pending" ? (
                  <View style={{ gap: spacing.sm }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing.sm,
                      }}
                    >
                      <GoAtletaIcon
                        name="checkmarkCircle"
                        size={22}
                        color={colors.primaryBg}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: compactUiMetrics.bodyFontSize,
                            fontWeight: "800",
                          }}
                        >
                          {accessRequest.organizationName}
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: compactUiMetrics.bodyFontSize }}>
                          {accessRequest.requestKind === "athlete"
                            ? "Atleta"
                            : accessRequest.requestKind === "guardian"
                              ? "Responsável"
                              : "Equipe"}{" "}
                          · Aguardando aprovação
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={{
                        color: colors.muted,
                        fontSize: compactUiMetrics.bodyFontSize,
                        lineHeight: compactUiMetrics.bodyLineHeight,
                      }}
                    >
                      {accessRequest.requestKind === "staff"
                        ? "Esta solicitação foi enviada como acesso da equipe. Você pode corrigir o vínculo solicitado."
                        : "Você será avisado assim que a coordenação revisar a solicitação."}
                    </Text>
                    {accessRequest.requestKind === "staff" &&
                    !correctingRequest ? (
                      <Button
                        label="Corrigir vínculo solicitado"
                        variant="outline"
                        onPress={() => setCorrectingRequest(true)}
                      />
                    ) : null}
                    {correctingRequest ? (
                      <>
                        <FamilyAccessIntentFields
                          kind={requestIntent}
                          studentName={requestedStudentName}
                          relationshipLabel={requestedRelationshipLabel}
                          onKind={setRequestIntent}
                          onStudentName={setRequestedStudentName}
                          onRelationshipLabel={setRequestedRelationshipLabel}
                          disabled={accessRequestBusy}
                        />
                        <Button
                          label="Enviar correção"
                          disabled={!validRelationshipRequest}
                          loading={accessRequestBusy}
                          onPress={() =>
                            void submitAccessRequest({
                              id: accessRequest.organizationId,
                              name:
                                accessRequest.organizationName ?? "Instituição",
                            })
                          }
                        />
                      </>
                    ) : null}
                    {statusMessage ? (
                      <Text
                        accessibilityRole="alert"
                        style={{ color: colors.dangerText }}
                      >
                        {statusMessage}
                      </Text>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Atualizar status"
                      accessibilityState={{ busy: accessRequestLoading, disabled: accessRequestLoading }}
                      disabled={accessRequestLoading}
                      onPress={() =>
                        void Promise.all([loadAccessRequest(), refresh()])
                      }
                      style={{ alignSelf: "flex-start", paddingVertical: 6 }}
                      suppressWebHoverFeedback
                    >
                      <Text
                        style={{
                          color: colors.primaryBg,
                          fontSize: compactUiMetrics.bodyFontSize,
                          fontWeight: "700",
                        }}
                      >
                        Atualizar status
                      </Text>
                    </Pressable>
                    {linkingFromFamily && !correctingRequest ? (
                      <Button label="Buscar outra instituição" variant="outline"
                        onPress={() => { setMessage(""); setChoosingAnotherInstitution(true); }} />
                    ) : null}
                  </View>
                ) : (
                  <View style={{ gap: spacing.sm, zIndex: organizationOverlayZIndex }}>
                    <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      {(
                        [
                          ["athlete", "Sou atleta"],
                          ["guardian", "Sou responsável"],
                          ["staff", "Equipe"],
                        ] as const
                      ).map(([value, label]) => {
                        const selected = requestMode === "staff" ? value === "staff" : value === requestIntent;
                        return (
                          <Pressable
                            key={value}
                            accessibilityRole="button"
                            accessibilityLabel={value === "staff" ? "Equipe da instituição" : label}
                            aria-pressed={selected}
                            disabled={accessRequestBusy}
                            suppressWebHoverFeedback
                            disableWebPressScale
                            onPress={() => {
                              setRequestMode(value === "staff" ? "staff" : "family");
                              if (value !== "staff") setRequestIntent(value);
                              setMessage("");
                            }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              minHeight: compactUiMetrics.touchTarget,
                              borderRadius: 0,
                              borderBottomWidth: 2,
                              marginBottom: -1,
                              borderBottomColor: selected ? colors.primaryBg : "transparent",
                              alignItems: "center",
                              justifyContent: "center",
                              paddingHorizontal: spacing.xs,
                            }}
                          >
                            <Text
                              style={{
                                color: selected ? colors.text : colors.muted,
                                fontSize: compactUiMetrics.bodyFontSize,
                                lineHeight: compactUiMetrics.bodyLineHeight,
                                fontWeight: selected ? "600" : "400",
                                textAlign: "center",
                              }}
                            >
                              {label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={{ position: "relative", zIndex: organizationOverlayZIndex }}>
                    <View
                        style={{
                          minHeight: 50,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.inputBg,
                          paddingHorizontal: 14,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <GoAtletaIcon
                          name="search"
                          size={18}
                          color={colors.muted}
                        />
                        <TextInput
                          ref={organizationInputRef}
                          accessibilityLabel="Buscar instituição"
                          placeholder="Buscar instituição"
                          placeholderTextColor={colors.placeholder}
                          value={organizationQuery}
                          onFocus={() => {
                            if (normalizedOrganizationQuery && (!selectedOrganization || hasOrganizationDraft)) setOrganizationPickerOpen(true);
                          }}
                          onKeyPress={({ nativeEvent }) => {
                            if (nativeEvent.key === "Escape") closeOrganizationPicker();
                          }}
                          onChangeText={(value) => {
                            setOrganizationQuery(value);
                            setOrganizationPickerOpen(!selectedOrganization || value.trim() !== selectedOrganization.name.trim());
                            setMessage("");
                          }}
                          style={[
                            {
                              flex: 1,
                              minHeight: 50,
                              color: colors.inputText,
                              borderRadius: 0,
                              paddingVertical: 0,
                            },
                            Platform.OS === "web"
                              ? ({ outlineStyle: "none" } as never)
                              : null,
                          ]}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={showOrganizationPicker
                            ? "Fechar lista de instituições"
                            : selectedOrganization ? "Trocar instituição" : "Abrir lista de instituições"}
                          accessibilityState={selectedOrganization && !showOrganizationPicker ? undefined : { expanded: showOrganizationPicker }}
                          suppressWebHoverFeedback
                          onPress={() => {
                            if (showOrganizationPicker) {
                              closeOrganizationPicker();
                              return;
                            }
                            if (!selectedOrganization) {
                              setOrganizationPickerOpen(true);
                              return;
                            }
                            setOrganizationQuery("");
                            setOrganizationPickerOpen(false);
                            setMessage("");
                            organizationInputRef.current?.focus();
                          }}
                          style={{ minWidth: 44, minHeight: 44, marginRight: -10, alignItems: "center", justifyContent: "center" }}
                        >
                          <GoAtletaIcon name={showOrganizationPicker ? "chevronUp" : selectedOrganization ? "close" : "chevronDown"} size={17} color={colors.muted} />
                        </Pressable>
                    </View>
                    {showOrganizationPicker ? <ScrollView
                      accessibilityLabel="Resultados da busca de instituições"
                      nestedScrollEnabled
                      keyboardShouldPersistTaps="handled"
                      style={{
                        ...(Platform.OS === "web" ? { position: "absolute", top: "100%", left: 0, right: 0 } : {}),
                        marginTop: spacing.xs,
                        flexGrow: 0,
                        maxHeight: 224,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.inputBg,
                      }}
                      contentContainerStyle={{ padding: spacing.xs }}
                    >
                      {!currentOrganizationSearch ? (
                        <Text
                          style={{
                            color: colors.muted,
                            fontSize: compactUiMetrics.bodyFontSize,
                            padding: spacing.sm,
                          }}
                        >
                          Carregando instituições...
                        </Text>
                      ) : null}
                      {currentOrganizationSearch?.failed ? (
                        <View style={{ alignItems: "flex-start", gap: spacing.xs, padding: spacing.sm }}>
                          <Text accessibilityRole="alert" style={{ color: colors.muted }}>
                            Não foi possível consultar as instituições.
                          </Text>
                          <Button label="Tentar novamente" variant="ghost" onPress={() => setOrganizationSearch(undefined)} />
                        </View>
                      ) : null}
                      {currentOrganizationSearch && !currentOrganizationSearch.failed &&
                      organizations.length === 0 ? (
                        <Text
                          style={{
                            color: colors.muted,
                            fontSize: compactUiMetrics.bodyFontSize,
                            lineHeight: compactUiMetrics.bodyLineHeight,
                            padding: spacing.sm,
                          }}
                        >
                          Nenhuma instituição encontrada.
                        </Text>
                      ) : null}
                      {organizations.slice(0, 5).map((organization) => {
                            return (
                              <Pressable
                                key={organization.id}
                                accessibilityRole="button"
                                accessibilityLabel={`Selecionar ${organization.name}`}
                                onPress={() => {
                                  if (!sessionUserId) return;
                                  if (selectedOrganizationId !== organization.id || selectedOrganization?.name !== organization.name) {
                                    setOrganizationSelection({ ...organization, selectedBy: sessionUserId });
                                  }
                                  setOrganizationQuery(organization.name);
                                  setOrganizationPickerOpen(false);
                                }}
                                style={{
                                  minHeight: 44,
                                  borderRadius: radius.internal,
                                  paddingHorizontal: 12,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 10,
                                }}
                              >
                                <GoAtletaIcon
                                  name="organization"
                                  size={18}
                                  color={colors.muted}
                                />
                                <View style={{ flex: 1, gap: 2 }}>
                                  <Text
                                    style={{
                                      color: colors.text,
                                      fontSize: compactUiMetrics.bodyFontSize,
                                      fontWeight: "700",
                                    }}
                                  >
                                    {organization.name}
                                  </Text>
                                </View>
                                <GoAtletaIcon
                                  name="chevronForward"
                                  size={17}
                                  color={colors.muted}
                                />
                              </Pressable>
                            );
                          })}
                    </ScrollView> : null}
                    </View>
                    {selectedOrganization ? (
                      <OrganizationDiscoveryCard
                        key={`${selectedOrganization.selectedBy}:${selectedOrganization.id}`}
                        organizationName={selectedOrganization.name}
                        profile={currentDiscovery?.profile}
                        units={currentDiscovery?.units}
                        avatarUrl={currentBranding?.avatarUrl}
                        institutionCoverUrl={currentBranding?.coverUrl}
                        loading={!currentDiscovery || currentDiscovery.attempt !== discoveryAttempt}
                        failed={currentDiscovery?.failed === true}
                        onRetry={() => setDiscoveryAttempt(attempt => attempt + 1)}
                      />
                    ) : null}
                    {requestMode === "family" ? (
                      <FamilyAccessIntentFields
                        kind={requestIntent}
                        studentName={requestedStudentName}
                        relationshipLabel={requestedRelationshipLabel}
                        onStudentName={setRequestedStudentName}
                        onRelationshipLabel={setRequestedRelationshipLabel}
                        disabled={accessRequestBusy}
                      />
                    ) : null}
                    {selectedOrganization ? (
                      <>
                      {requestMode === "family" ? (
                        <Button label="Quero me inscrever"
                          disabled={hasOrganizationDraft || !validRelationshipRequest || accessRequestBusy}
                          onPress={() => setEnrollmentEntry({ organization: selectedOrganization, requestState: enrollmentRequestState })} />
                      ) : null}
                      <Button
                        label={
                          requestMode === "staff"
                            ? "Solicitar acesso profissional"
                            : "Solicitar vínculo"
                        }
                        disabled={
                          hasOrganizationDraft || (requestMode === "family" && !validRelationshipRequest)
                        }
                        loading={accessRequestBusy}
                        variant={requestMode === "family" ? "outline" : "primary"}
                        onPress={() =>
                          requestMode === "staff"
                            ? void submitStaffAccessRequest()
                            : void submitAccessRequest()
                        }
                      />
                      </>
                    ) : null}
                    {statusMessage ? (
                      <Text
                        accessibilityRole="alert"
                        style={{ color: colors.dangerText, fontSize: compactUiMetrics.bodyFontSize }}
                      >
                        {statusMessage}
                      </Text>
                    ) : null}
                    {choosingAnotherInstitution ? (
                      <Button label="Voltar à solicitação em análise" variant="ghost"
                        onPress={() => { setMessage(""); setChoosingAnotherInstitution(false); }} />
                    ) : null}
                  </View>
                )}

                <>
                  {accessRequest?.status !== "approved" ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
                  {!inviteEntryOpen ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Inserir link ou código do convite"
                      onPress={openInviteEntry}
                      style={{
                        flexDirection: "row",
                        alignItems: "flex-start",
                        gap: spacing.sm,
                      }}
                      suppressWebHoverFeedback
                    >
                      <GoAtletaIcon
                        name="link"
                        size={18}
                        color={colors.primaryBg}
                      />
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: compactUiMetrics.bodyFontSize,
                            fontWeight: "800",
                          }}
                        >
                          Recebeu um convite?
                        </Text>
                        <Text
                          style={{
                            color: colors.muted,
                            fontSize: compactUiMetrics.bodyFontSize,
                            lineHeight: compactUiMetrics.bodyLineHeight,
                          }}
                        >
                          Toque para colar o link ou informar o código recebido.
                        </Text>
                      </View>
                      <GoAtletaIcon
                        name="chevronForward"
                        size={18}
                        color={colors.muted}
                      />
                    </Pressable>
                  ) : (
                    <Animated.View
                      style={{
                        gap: spacing.sm,
                        opacity: inviteEntryAnim,
                        transform: [
                          {
                            translateY: inviteEntryAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [8, 0],
                            }),
                          },
                          { translateX: inviteShakeAnim },
                        ],
                      }}
                    >
                      <View
                        style={{
                          minHeight: 38,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: spacing.sm,
                        }}
                      >
                        <GoAtletaIcon
                          name="link"
                          size={18}
                          color={colors.primaryBg}
                        />
                        <Text
                          style={{
                            flex: 1,
                            color: colors.text,
                            fontSize: compactUiMetrics.bodyFontSize,
                            fontWeight: "800",
                          }}
                        >
                          Inserir convite
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Fechar convite"
                          onPress={closeInviteEntry}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 19,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                          suppressWebHoverFeedback
                        >
                          <GoAtletaIcon
                            name="close"
                            size={18}
                            color={colors.muted}
                          />
                        </Pressable>
                      </View>
                      <View
                        style={{ position: "relative", overflow: "visible" }}
                      >
                        {inviteEntryError ? (
                          <View
                            accessibilityRole="alert"
                            pointerEvents="none"
                            style={{
                              position: "absolute",
                              top: -38,
                              left: 0,
                              zIndex: 20,
                              minHeight: 32,
                              borderRadius: 10,
                              backgroundColor: colors.dangerSolidBg,
                              paddingHorizontal: 12,
                              paddingVertical: 7,
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 7,
                            }}
                          >
                            <GoAtletaIcon
                              name="warningCircle"
                              size={16}
                              color={colors.dangerSolidText}
                            />
                            <Text
                              style={{
                                color: colors.dangerSolidText,
                                fontSize: compactUiMetrics.bodyFontSize,
                                fontWeight: "700",
                              }}
                            >
                              {inviteEntryError}
                            </Text>
                            <View
                              style={{
                                position: "absolute",
                                bottom: -7,
                                left: 18,
                                width: 0,
                                height: 0,
                                borderLeftWidth: 7,
                                borderRightWidth: 7,
                                borderTopWidth: 7,
                                borderLeftColor: "transparent",
                                borderRightColor: "transparent",
                                borderTopColor: colors.dangerSolidBg,
                              }}
                            />
                          </View>
                        ) : null}
                        <View
                          style={{
                            minHeight: 50,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: inviteEntryError
                              ? colors.dangerBorder
                              : colors.border,
                            backgroundColor: colors.inputBg,
                            paddingHorizontal: 14,
                            justifyContent: "center",
                          }}
                        >
                          <TextInput
                            autoFocus
                            accessibilityLabel="Link ou código do convite"
                            placeholder="Cole o link ou código"
                            placeholderTextColor={colors.placeholder}
                            value={inviteEntry}
                            onChangeText={(value) => {
                              setInviteEntry(value);
                              setInviteEntryError("");
                            }}
                            autoCapitalize="none"
                            autoCorrect={false}
                            onSubmitEditing={() => void handleInviteEntry()}
                            style={[
                              {
                                minHeight: 50,
                                color: colors.inputText,
                                backgroundColor: "transparent",
                                borderWidth: 0,
                                borderRadius: 0,
                                paddingVertical: 0,
                              },
                              Platform.OS === "web"
                                ? ({ outlineStyle: "none" } as never)
                                : null,
                            ]}
                          />
                        </View>
                      </View>
                      <Button
                        label={
                          inviteBusy
                            ? "Validando convite..."
                            : "Continuar com convite"
                        }
                        disabled={!inviteEntry.trim() || inviteBusy}
                        onPress={() => void handleInviteEntry()}
                      />
                    </Animated.View>
                  )}
                </>
              </View>
            ) : null}

            <View
              style={{ width: "100%", gap: spacing.sm, marginTop: spacing.xs }}
            >
              <Pressable
                onPress={() => void handleBackToLogin()}
                style={{ alignSelf: "center", paddingVertical: spacing.xs }}
                suppressWebHoverFeedback
              >
                <Text
                  style={{
                    color: colors.muted,
                    fontSize: compactUiMetrics.bodyFontSize,
                    fontWeight: "600",
                  }}
                >
                  Entrar com outra conta
                </Text>
              </Pressable>
            </View>
          </View>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
