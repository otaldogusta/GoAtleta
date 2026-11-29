import { act, renderHook } from "@testing-library/react-native";
import { AppState, Linking } from "react-native";
import { getAttendanceResumeTarget } from "../../db/attendance-resume";
import { useNativeAttendanceRecovery } from "../use-native-attendance-recovery";

jest.mock("../../db/attendance-resume", () => ({ getAttendanceResumeTarget: jest.fn() }));

test("a foreground phone retries a backend-only outage and stops when online authorization returns", async () => {
  jest.useFakeTimers();
  const state = Object.getOwnPropertyDescriptor(AppState, "currentState")!;
  Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
  const target = { origin: { userId: "teacher", organizationId: "org" }, classId: "class", date: "2026-11-23" };
  jest.mocked(getAttendanceResumeTarget).mockResolvedValue(target);
  jest.spyOn(Linking, "getInitialURL").mockResolvedValue(null);
  const retryRole = jest.fn().mockResolvedValue(undefined);
  const retryOrganizations = jest.fn().mockResolvedValue(undefined);
  try {
    const view = renderHook(({ recovering, org }: { recovering: boolean; org: string | null }) =>
      useNativeAttendanceRecovery(recovering ? "teacher" : undefined, "/", undefined, undefined,
        org, retryRole, retryOrganizations), { initialProps: { recovering: true, org: null } });
    await act(async () => {});
    expect(view.result.current.target).toEqual(target);
    await act(async () => { jest.advanceTimersByTime(15000); });
    expect(retryRole).toHaveBeenCalledTimes(1);
    expect(retryOrganizations).toHaveBeenCalledTimes(1);
    view.rerender({ recovering: true, org: "org" });
    await act(async () => {});
    expect(view.result.current.target).toEqual(target);
    await act(async () => { jest.advanceTimersByTime(15000); });
    expect(retryRole).toHaveBeenCalledTimes(2);
    view.rerender({ recovering: false, org: "org" });
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(view.result.current.target).toBeNull();
    expect(retryOrganizations).toHaveBeenCalledTimes(2);
    view.unmount();
  } finally {
    Object.defineProperty(AppState, "currentState", state);
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});
