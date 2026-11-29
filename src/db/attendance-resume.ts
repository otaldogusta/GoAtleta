import AsyncStorage from "@react-native-async-storage/async-storage";
import { getSessionIdentity, isSessionIdentityCurrent } from "../auth/session";
import { CACHE_KEYS, getActiveOrganizationId, getReadCacheGeneration } from "./client";
import type { PendingWriteOrigin } from "./pending-write-identity";

// The read-cache prefix also clears this pointer on account/workspace changes.
const resumeKey = (userId: string) => CACHE_KEYS.attendanceRecords + "_resume_" + encodeURIComponent(userId);
let writes: Promise<void> = Promise.resolve();
function enqueue(change: () => Promise<void>) {
  const result = writes.then(change, change);
  writes = result.catch(() => undefined);
  return result;
}
type Target = { origin: PendingWriteOrigin; classId: string; date: string };

function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export async function rememberAttendanceResumeTarget(target: Target) {
  const identity = getSessionIdentity();
  const generation = getReadCacheGeneration();
  if (!target.classId || !validDay(target.date) || !identity.userId || identity.userId !== target.origin.userId) return;
  return enqueue(async () => {
    if (await getActiveOrganizationId() !== target.origin.organizationId ||
      !isSessionIdentityCurrent(identity) || generation !== getReadCacheGeneration()) return;
    await AsyncStorage.setItem(resumeKey(identity.userId), JSON.stringify(target));
    if (!isSessionIdentityCurrent(identity) || generation !== getReadCacheGeneration()) {
      await AsyncStorage.removeItem(resumeKey(identity.userId));
    }
  });
}

export function forgetAttendanceResumeTarget(userId: string, organizationId?: string) {
  return enqueue(async () => {
    const key = resumeKey(userId);
    if (organizationId) {
      const saved = JSON.parse(await AsyncStorage.getItem(key) ?? "null") as Target | null;
      if (saved?.origin?.organizationId !== organizationId) return;
    }
    await AsyncStorage.removeItem(key);
  });
}

export async function getAttendanceResumeTarget(userId: string): Promise<Target | null> {
  const identity = getSessionIdentity();
  const generation = getReadCacheGeneration();
  if (!userId || identity.userId !== userId) return null;
  await writes;
  let target: Target | null;
  try {
    target = JSON.parse(await AsyncStorage.getItem(resumeKey(userId)) ?? "null") as Target | null;
  } catch { return null; }
  if (!target?.origin?.organizationId || target.origin.userId !== userId ||
    typeof target.classId !== "string" || !target.classId || !validDay(target.date) ||
    target.origin.organizationId !== await getActiveOrganizationId() ||
    !isSessionIdentityCurrent(identity) || generation !== getReadCacheGeneration()) return null;
  return target;
}
