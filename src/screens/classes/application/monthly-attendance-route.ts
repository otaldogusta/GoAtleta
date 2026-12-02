const publicOrigin = "https://goatleta.com";

export function isMonthlyAttendancePath(pathname: string) {
  return /^\/class\/[\w%-]+\/attendance-month\/?$/.test(pathname);
}

export function parseMonthlyAttendanceMonth(value: unknown): string | null {
  return typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value) ? value : null;
}

export function monthlyAttendanceRouteTarget(pathname: string, month: unknown, organizationId: unknown): string | null {
  const validMonth = parseMonthlyAttendanceMonth(month);
  if (!isMonthlyAttendancePath(pathname) || !validMonth ||
      typeof organizationId !== "string" || !/^[\w-]+$/.test(organizationId)) return null;
  return `${pathname}?month=${validMonth}&organizationId=${encodeURIComponent(organizationId)}`;
}

export function buildMonthlyAttendanceUrl(classId: string, organizationId: string, month: string): string {
  const path = monthlyAttendanceRouteTarget(`/class/${encodeURIComponent(classId)}/attendance-month`, month, organizationId);
  if (!path) throw new Error("Turma ou mês inválido para a folha de chamada.");
  return `${publicOrigin}${path}`;
}
