export function getAttendanceReceiptTarget(url: URL) {
  const path = /^\/class\/([^/]+)(?:\/attendance)?\/?$/.exec(url.pathname);
  const section = url.searchParams.get("section");
  const date = url.searchParams.get("date");
  if (!path || (section !== null && section !== "attendance") ||
    (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date))) return null;
  return { classId: path[1], date: date ?? undefined };
}

export const loadOfflineAttendanceEditor = () => import("./OfflineAttendanceEditor");

export function canRecoverNativeAttendance(params: {
  transientRoleError: boolean;
  trainerConfirmed: boolean;
  membership: "unavailable" | "authorized" | "denied" | undefined;
  activeOrganizationId: string | null;
  permissionDenied: boolean;
}) {
  if (params.permissionDenied) return false;
  return (params.membership === "unavailable" && (params.transientRoleError || params.trainerConfirmed)) ||
    (params.membership === "authorized" && Boolean(params.activeOrganizationId) && params.transientRoleError);
}

/** An app-icon launch may resume the last editor. An explicit link must match it. */
export function matchesNativeAttendanceEntry(
  target: { classId: string; date: string },
  pathname: string, section: unknown, date: unknown, launchUrl: string | null,
) {
  const matches = (path: string, requestedSection: unknown, requestedDate: unknown) => {
    if (path === "/" || path === "/index" || path === "/prof/home") return !requestedSection && !requestedDate;
    const match = /^\/class\/([^/]+)(\/attendance)?\/?$/.exec(path);
    return Boolean(match && decodeURIComponent(match[1]) === target.classId &&
      (requestedSection === "attendance" || (match[2] && requestedSection == null)) &&
      (requestedDate == null || requestedDate === target.date));
  };
  try {
    if (!matches(pathname, section, date)) return false;
    if (!launchUrl || (pathname !== "/" && pathname !== "/index" && pathname !== "/prof/home")) return true;
    const url = new URL(launchUrl);
    const path = url.protocol === "https:" || url.protocol === "http:" ? url.pathname :
      (url.hostname ? "/" + url.hostname : "") + url.pathname;
    return matches(path || "/", url.searchParams.get("section"), url.searchParams.get("date"));
  } catch {
    return false;
  }
}
