export const monthlyAttendanceOrigin = "https://goatleta.com";

export function parseMonthlyAttendanceClassId(value: unknown): string | null {
  return typeof value === "string" && value.trim() && value !== "." && value !== ".." &&
    !/[\/\\?#\p{Cc}]/u.test(value) ? value : null;
}

export function readMonthlyAttendanceClassId(pathname: string) {
  const match = /^\/class\/([^/]+)\/attendance-month\/?$/.exec(pathname);
  if (!match) return null;
  try {
    return parseMonthlyAttendanceClassId(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

export function isMonthlyAttendancePath(pathname: string) {
  return readMonthlyAttendanceClassId(pathname) !== null;
}

export function parseMonthlyAttendanceOrganizationId(value: unknown): string | null {
  return typeof value === "string" && /^[\w-]+$/.test(value) ? value : null;
}

export function parseMonthlyAttendanceMonth(value: unknown): string | null {
  return typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value) ? value : null;
}

export function monthlyAttendanceRouteTarget(classId: unknown, month: unknown, organizationId: unknown): string | null {
  const validClassId = parseMonthlyAttendanceClassId(classId);
  const validMonth = parseMonthlyAttendanceMonth(month);
  const validOrganizationId = parseMonthlyAttendanceOrganizationId(organizationId);
  if (!validClassId || !validMonth || !validOrganizationId) return null;
  return `/class/${encodeURIComponent(validClassId)}/attendance-month?month=${validMonth}&organizationId=${encodeURIComponent(validOrganizationId)}`;
}

export function buildMonthlyAttendanceUrl(classId: string, organizationId: string, month: string, sheet?: string | null): string {
  const path = monthlyAttendanceRouteTarget(classId, month, organizationId);
  if (!path) throw new Error("Turma ou mês inválido para a folha de chamada.");
  return `${monthlyAttendanceOrigin}${path}${sheet ? `&sheet=${encodeURIComponent(sheet)}` : ""}`;
}
