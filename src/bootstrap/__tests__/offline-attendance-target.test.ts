import { canRecoverNativeAttendance, matchesNativeAttendanceEntry } from "../offline-attendance-target";

const target = { classId: "class-a", date: "2026-11-23" };

test.each([
  // Both endpoints down, then either one can recover first.
  [true, false, "unavailable", null, false, true],
  [false, true, "unavailable", null, false, true],
  [true, false, "authorized", "org-a", false, true],
  // Both confirmed: return to the authenticated editor.
  [false, true, "authorized", "org-a", false, false],
  [false, true, "denied", null, false, false],
  [true, false, "authorized", null, false, false],
  [false, false, "unavailable", null, false, false],
  [true, false, "authorized", "org-a", true, false],
  [false, true, "unavailable", null, true, false],
] as const)("offline gates roleError=%s trainer=%s membership=%s org=%s classesDenied=%s",
  (transientRoleError, trainerConfirmed, membership, activeOrganizationId, permissionDenied, expected) => {
    expect(canRecoverNativeAttendance({
      transientRoleError, trainerConfirmed, membership, activeOrganizationId, permissionDenied,
    })).toBe(expected);
  });

test("the Android launcher and exact attendance links can reopen the saved day", () => {
  expect(matchesNativeAttendanceEntry(target, "/", undefined, undefined, null)).toBe(true);
  expect(matchesNativeAttendanceEntry(target, "/prof/home", undefined, undefined, null)).toBe(true);
  expect(matchesNativeAttendanceEntry(target, "/class/class-a", "attendance", target.date, null)).toBe(true);
  expect(matchesNativeAttendanceEntry(target, "/", undefined, undefined,
    "goatleta://class/class-a/attendance?date=2026-11-23")).toBe(true);
});

test.each([
  ["/class/class-a", "overview", target.date, null],
  ["/class/class-b", "attendance", target.date, null],
  ["/class/class-a/attendance", undefined, "2026-11-22", null],
  ["/class/%ZZ", "attendance", target.date, null],
  ["/login", undefined, undefined, null],
  ["/", undefined, undefined, "goatleta://class/class-b/attendance"],
  ["/", undefined, undefined, "goatleta://reset-password"],
  ["/", undefined, undefined, "goatleta://class/class-a?section=attendance&date=2026-11-22"],
] as const)("an unrelated entry cannot expose the previous attendance (%s, %s, %s, %s)", (path, section, date, url) => {
  expect(matchesNativeAttendanceEntry(target, path, section, date, url)).toBe(false);
});
