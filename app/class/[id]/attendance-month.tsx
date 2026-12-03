import { Redirect, useIsFocused, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { getMyMemberPermissions } from "../../../src/api/members";
import { useAuth } from "../../../src/auth/auth";
import { hasVerifiedEmailAccess } from "../../../src/auth/email-verification-state";
import { useRole } from "../../../src/auth/role";
import { hasOrganizationAdminAccess } from "../../../src/auth/route-permissions";
import { getSessionIdentity, isSessionIdentityCurrent } from "../../../src/auth/session";
import { FullscreenLoadingState } from "../../../src/components/ui/FullscreenLoadingState";
import { getClassById, hasReadableClassInOrganization } from "../../../src/db/classes";
import { getAttendanceExportRecords } from "../../../src/db/students";
import { markRender, measureAsync } from "../../../src/observability/perf";
import { useOrganization } from "../../../src/providers/organization-context";
import { resolveMonthlyAttendanceEntryDate, rosterMonthBounds } from "../../../src/screens/classes/application/class-roster-pdf-month";
import { toLocalDateKey } from "../../../src/screens/classes/application/class-session-coverage";
import { parseMonthlyAttendanceClassId, parseMonthlyAttendanceMonth, parseMonthlyAttendanceOrganizationId } from "../../../src/screens/classes/application/monthly-attendance-route";
import { buildClassAttendanceWorkspaceHref } from "../../../src/screens/classes/class-workspace-route";
import { useClassLessonCalendar } from "../../../src/screens/classes/use-class-lesson-calendar";
import { useBiometricLock } from "../../../src/security/biometric-lock";
import { ListEmptyState } from "../../../src/ui/ListEmptyState";

type LoadedMonth = {
  weekdays: number[];
  recordedDates?: string[];
};

function MonthlyAttendanceDestination({ classId, organizationId, month }: { classId: string; organizationId: string; month: string }) {
  const [load, setLoad] = useState<LoadedMonth | "unavailable" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const calendar = useClassLessonCalendar(`${organizationId}:${classId}`, organizationId, classId, !!load && typeof load === "object");

  useEffect(() => {
    let active = true;
    const identity = getSessionIdentity();
    const isCurrent = () => active && isSessionIdentityCurrent(identity);
    void measureAsync("screen.monthlyAttendance.load.classAndRecords", async () => {
      const cls = await getClassById(classId, { organizationId });
      if (!isCurrent()) return;
      if (!cls || cls.id !== classId || cls.organizationId !== organizationId) {
        setLoad("unavailable");
        return;
      }
      const details = { weekdays: cls.daysOfWeek };
      setLoad(details);
      const { first, next } = rosterMonthBounds(month);
      const records = await getAttendanceExportRecords({ organizationId, classIds: [classId], startIso: first, endIso: next });
      if (isCurrent()) setLoad({
        ...details,
        recordedDates: Array.from(new Set(records.map(record => record.date))),
      });
    }).catch(() => {
      if (isCurrent()) setLoad("error");
    });
    return () => { active = false; };
  }, [attempt, classId, month, organizationId]);

  if (load === "unavailable") return <ListEmptyState title="Turma indisponível" description="Confira se sua conta tem acesso a esta turma." />;
  if (load === "error") {
    return <ListEmptyState title="Não foi possível carregar as aulas" actionLabel="Tentar novamente" onAction={() => {
      setLoad(null);
      setAttempt(value => value + 1);
    }} />;
  }
  if (!load?.recordedDates || calendar.status === "loading") return <FullscreenLoadingState label="Abrindo chamada…" />;
  if (calendar.status === "error") {
    return <ListEmptyState title="Não foi possível consultar o calendário da turma" actionLabel="Tentar novamente" onAction={calendar.retry} />;
  }

  const date = resolveMonthlyAttendanceEntryDate(month, load.weekdays, calendar, load.recordedDates, toLocalDateKey(new Date()));
  return date
    ? <Redirect href={buildClassAttendanceWorkspaceHref(classId, date)} />
    : <ListEmptyState title="Sem aulas neste mês" />;
}

function OpenAttendanceOrganization({ classId, organizationId, isAdmin }: { classId: string; organizationId: string; isAdmin: boolean }) {
  const { setActiveOrganizationId } = useOrganization();
  const [failure, setFailure] = useState<"forbidden" | "unavailable" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const identity = getSessionIdentity();
    const isCurrent = () => active && isSessionIdentityCurrent(identity);
    async function openOrganization() {
      const allowed = isAdmin || (await getMyMemberPermissions(organizationId))
        .some(permission => permission.permissionKey === "classes" && permission.isAllowed);
      if (!isCurrent()) return;
      if (!allowed) {
        setFailure("forbidden");
        return;
      }
      const available = await hasReadableClassInOrganization(classId, organizationId);
      if (!isCurrent()) return;
      if (!available) {
        setFailure("unavailable");
        return;
      }
      await setActiveOrganizationId(organizationId, isCurrent);
    }
    void openOrganization().catch(() => { if (isCurrent()) setFailure("error"); });
    return () => { active = false; };
  }, [attempt, classId, isAdmin, organizationId, setActiveOrganizationId]);

  if (failure === "forbidden") return <ListEmptyState title="Chamada indisponível" description="Sua conta precisa de acesso às turmas desta instituição." />;
  if (failure === "unavailable") return <ListEmptyState title="Turma indisponível" description="Confira se sua conta tem acesso a esta turma." />;
  if (failure === "error") return <ListEmptyState title="Não foi possível abrir a instituição" actionLabel="Tentar novamente" onAction={() => {
    setFailure(null);
    setAttempt(value => value + 1);
  }} />;
  return <FullscreenLoadingState label="Abrindo chamada…" />;
}

export default function MonthlyAttendanceRoute() {
  markRender("screen.monthlyAttendance.render.entry");
  const { id: rawId, month: rawMonth, organizationId: rawOrganizationId } = useLocalSearchParams<{ id: string; month?: string; organizationId?: string }>();
  const id = parseMonthlyAttendanceClassId(rawId);
  const month = parseMonthlyAttendanceMonth(rawMonth);
  const organizationId = parseMonthlyAttendanceOrganizationId(rawOrganizationId);
  const focused = useIsFocused();
  const { session, loading } = useAuth();
  const { role, loading: roleLoading } = useRole();
  const biometricLock = useBiometricLock();
  const organization = useOrganization();
  const requestedOrganization = organization.organizations.find(item => item.id === organizationId);
  const canOpenClasses = organization.memberPermissions.classes === true ||
    hasOrganizationAdminAccess(organization.activeOrganizationId, organization.organizations);
  const biometricBlocked = Platform.OS !== "web" && !biometricLock.hasCredentialLoginBypass &&
    (!biometricLock.preferenceLoaded || (biometricLock.isEnabled && !biometricLock.isUnlocked));
  if (!focused) return null;
  if (loading || roleLoading || organization.isLoading || organization.permissionsLoading || (session && biometricBlocked)) {
    return <FullscreenLoadingState label="Abrindo chamada…" />;
  }
  if (!session || !hasVerifiedEmailAccess(session.user) || role !== "trainer" || !id || !month || !requestedOrganization) {
    return <ListEmptyState title="Chamada indisponível" description="Confira o código da folha e o acesso da sua conta." />;
  }
  const scope = JSON.stringify([session.user.id, getSessionIdentity().generation, requestedOrganization.id, id, month]);
  if (organization.activeOrganization?.id !== requestedOrganization.id) {
    return <OpenAttendanceOrganization key={scope} classId={id} organizationId={requestedOrganization.id}
      isAdmin={hasOrganizationAdminAccess(requestedOrganization.id, organization.organizations)} />;
  }
  if (!canOpenClasses) {
    return <ListEmptyState title="Chamada indisponível" description="Sua conta precisa de acesso às turmas desta instituição." />;
  }
  return <MonthlyAttendanceDestination key={scope} classId={id} organizationId={requestedOrganization.id} month={month} />;
}
