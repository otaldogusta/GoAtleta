import { useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import { getAttendanceResumeTarget } from "../db/attendance-resume";
import { matchesNativeAttendanceEntry } from "./offline-attendance-target";

export function useNativeAttendanceRecovery(
  userId: string | undefined, pathname: string, section: unknown, date: unknown,
  authorizedOrg: string | null, retryRole: () => Promise<void>, retryOrganizations?: () => Promise<void>,
) {
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof getAttendanceResumeTarget>>>(null);
  const [checked, setChecked] = useState("");
  const entry = JSON.stringify([userId, pathname, section, date]);
  useEffect(() => {
    let current = true;
    setSaved(previous => previous?.origin.userId === userId &&
      (!authorizedOrg || previous?.origin.organizationId === authorizedOrg) ? previous : null);
    if (!userId) return;
    void Promise.all([getAttendanceResumeTarget(userId), Linking.getInitialURL()]).then(([target, url]) => {
      if (current) setSaved(target && matchesNativeAttendanceEntry(target, pathname, section, date, url) ? target : null);
    }).catch(() => { if (current) setSaved(null); }).finally(() => { if (current) setChecked(entry); });
    return () => { current = false; };
  }, [date, pathname, section, userId, authorizedOrg, entry]);

  // The backend may return while the phone stays connected to the same network.
  useEffect(() => {
    if (!userId) return;
    let busy = false;
    const retry = async () => {
      if (busy || AppState.currentState !== "active") return;
      busy = true;
      try {
        await Promise.allSettled([retryOrganizations?.(), retryRole()]);
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void retry(), 15000);
    const foreground = AppState.addEventListener("change", state => { if (state === "active") void retry(); });
    return () => { clearInterval(timer); foreground.remove(); };
  }, [retryOrganizations, retryRole, userId]);
  const target = userId && saved?.origin.userId === userId &&
    (!authorizedOrg || authorizedOrg === saved.origin.organizationId) &&
    matchesNativeAttendanceEntry(saved, pathname, section, date, null) ? saved : null;
  return { target, checking: Boolean(userId && checked !== entry) };
}
