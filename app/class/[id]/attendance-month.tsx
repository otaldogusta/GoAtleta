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
import { getClassById } from "../../../src/db/classes";
import { getAttendanceExportRecords } from "../../../src/db/students";
import { markRender, measureAsync } from "../../../src/observability/perf";
import { useOrganization } from "../../../src/providers/organization-context";
import { resolveMonthlyAttendanceEntryDate, rosterMonthBounds } from "../../../src/screens/classes/application/class-roster-pdf-month";
import { toLocalDateKey } from "../../../src/screens/classes/application/class-session-coverage";
import { parseMonthlyAttendanceMonth } from "../../../src/screens/classes/application/monthly-attendance-route";
import { isPromoonAttendanceClass } from "../../../src/screens/classes/application/promoon-attendance";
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
    void measureAsync("screen.monthlyAttendance.load.classAndRecords", async () => {
      const cls = await getClassById(classId, { organizationId });
      if (!active) return;
      if (!cls || cls.organizationId !== organizationId) {
        setLoad("unavailable");
        return;
      }
      const details = { weekdays: cls.daysOfWeek };
      setLoad(details);
      const { first, next } = rosterMonthBounds(month);
      const records = await getAttendanceExportRecords({ organizationId, classIds: [classId], startIso: first, endIso: next });
      if (active) setLoad({
        ...details,
        recordedDates: Array.from(new Set(records.map(record => record.date))),
      });
    }).catch(() => {
      if (active) setLoad("error");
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

function OpenInPromoon({ organizationId, isAdmin }: { organizationId: string; isAdmin: boolean }) {
  const { setActiveOrganizationId } = useOrganization();
  const [failure, setFailure] = useState<"forbidden" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const identity = getSessionIdentity();
    async function openOrganization() {
      const allowed = isAdmin || (await getMyMemberPermissions(organizationId))
        .some(permission => permission.permissionKey === "classes" && permission.isAllowed);
      if (!active || !isSessionIdentityCurrent(identity)) return;
      if (!allowed) {
        setFailure("forbidden");
        return;
      }
      await setActiveOrganizationId(organizationId);
    }
    void openOrganization().catch(() => { if (active) setFailure("error"); });
    return () => { active = false; };
  }, [attempt, isAdmin, organizationId, setActiveOrganizationId]);

  if (failure === "forbidden") return <ListEmptyState title="Chamada indisponível" description="Sua conta precisa de acesso às turmas desta instituição." />;
  if (failure === "error") return <ListEmptyState title="Não foi possível abrir a instituição" actionLabel="Tentar novamente" onAction={() => {
    setFailure(null);
    setAttempt(value => value + 1);
  }} />;
  return <FullscreenLoadingState label="Abrindo chamada…" />;
}

export default function MonthlyAttendanceRoute() {
  markRender("screen.monthlyAttendance.render.entry");
  const { id, month: rawMonth, organizationId } = useLocalSearchParams<{ id: string; month?: string; organizationId?: string }>();
  const month = parseMonthlyAttendanceMonth(rawMonth);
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
  if (!session || !hasVerifiedEmailAccess(session.user) || role !== "trainer" || !id || !month ||
      !requestedOrganization || !isPromoonAttendanceClass(id, requestedOrganization.id)) {
    return <ListEmptyState title="Chamada indisponível" description="Confira o código da folha e o acesso da sua conta." />;
  }
  const scope = `${session.user.id}:${requestedOrganization.id}:${id}:${month}`;
  if (organization.activeOrganization?.id !== requestedOrganization.id) {
    return <OpenInPromoon key={scope} organizationId={requestedOrganization.id} isAdmin={requestedOrganization.role_level >= 50} />;
  }
  if (!canOpenClasses) {
    return <ListEmptyState title="Chamada indisponível" description="Sua conta precisa de acesso às turmas desta instituição." />;
  }
  return <MonthlyAttendanceDestination key={scope} classId={id} organizationId={requestedOrganization.id} month={month} />;
}
