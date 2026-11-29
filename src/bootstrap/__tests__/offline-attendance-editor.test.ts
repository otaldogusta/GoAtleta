import React from "react";
import { AppState, Platform } from "react-native";
import TestRenderer, { act } from "react-test-renderer";

import { getCachedAttendanceEditor } from "../../db/students";
import { useEmbeddedClassAttendance } from "../../screens/attendance/use-embedded-class-attendance";
import { ClassAttendanceWorkspacePanel } from "../../screens/classes/components/ClassAttendanceWorkspacePanel";
import OfflineAttendanceEditor from "../OfflineAttendanceEditor";

jest.mock("../../db/students", () => ({ getCachedAttendanceEditor: jest.fn() }));
jest.mock("../../screens/attendance/use-embedded-class-attendance", () => ({
  useEmbeddedClassAttendance: jest.fn(),
}));
jest.mock("../../screens/classes/components/ClassAttendanceWorkspacePanel", () => ({
  ClassAttendanceWorkspacePanel: () => null,
}));
jest.mock("../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../ui/use-responsive-layout", () => ({
  useResponsiveLayout: () => ({ isMobile: true, density: { pageTitleFontSize: 16 } }),
}));

const startTime = Date.UTC(2026, 10, 12, 12);
const expiresAt = startTime / 1000 + 60;
const date = "2026-11-12";
const setStudentStatus = jest.fn();
const setStudentDetails = jest.fn();
const targets = { document: new EventTarget(), window: new EventTarget() };
const globals = ["document", "window"] as const;
const originalDescriptors = globals.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
let tree: TestRenderer.ReactTestRenderer | undefined;

const originalPlatform = Platform.OS;

beforeEach(() => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
  jest.useFakeTimers();
  jest.setSystemTime(startTime);
  setStudentStatus.mockClear();
  setStudentDetails.mockClear();
  for (const name of globals) {
    Object.defineProperty(globalThis, name, { configurable: true, value: targets[name] });
  }
  jest.mocked(getCachedAttendanceEditor).mockResolvedValue({
    date, students: [], records: [], origin: { userId: "user-a", organizationId: "org-a" },
    assertCurrent: jest.fn(),
  });
  jest.mocked(useEmbeddedClassAttendance).mockReturnValue({
    setStudentStatus, setStudentDetails,
  } as ReturnType<typeof useEmbeddedClassAttendance>);
});

afterEach(() => {
  if (tree) act(() => tree?.unmount());
  tree = undefined;
  Object.defineProperty(Platform, "OS", { configurable: true, value: originalPlatform });
  jest.restoreAllMocks();
  jest.useRealTimers();
  globals.forEach((name, index) => {
    const descriptor = originalDescriptors[index];
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  });
});

async function renderEditor(expectedOrigin?: { userId: string; organizationId: string }) {
  await act(async () => {
    tree = TestRenderer.create(React.createElement(OfflineAttendanceEditor, {
      classId: "class-a", date, expiresAt, expectedOrigin, fallback: React.createElement("span", null, "Conecte-se"),
    }));
  });
  return tree!.root;
}

test("blocks attendance marks after expiry even while the tab's timer is suspended", async () => {
  const root = await renderEditor();
  const mark = root.findByType(ClassAttendanceWorkspacePanel).props.onSetStatus;
  act(() => mark("student-a", "presente"));
  expect(setStudentStatus).toHaveBeenCalledWith("student-a", "presente");
  setStudentStatus.mockClear();

  jest.setSystemTime(expiresAt * 1000 + 1);
  expect(root.findAllByType(ClassAttendanceWorkspacePanel)).toHaveLength(1);
  act(() => mark("student-a", "faltou"));
  expect(setStudentStatus).not.toHaveBeenCalled();
});

test.each([
  ["document", "visibilitychange"],
  ["window", "pageshow"],
] as const)("replaces an expired editor with the fallback on %s %s", async (target, event) => {
  const root = await renderEditor();
  jest.setSystemTime(expiresAt * 1000 + 1);
  expect(root.findAllByType(ClassAttendanceWorkspacePanel)).toHaveLength(1);

  act(() => { targets[target].dispatchEvent(new Event(event)); });

  expect(root.findAllByType(ClassAttendanceWorkspacePanel)).toHaveLength(0);
  expect(root.findByType("span").children).toEqual(["Conecte-se"]);
});
test.each([
  { userId: "other", organizationId: "org-a" },
  { userId: "user-a", organizationId: "other" },
])("hides a snapshot outside the expected origin %j", async (origin) => {
  const root = await renderEditor(origin);
  expect(root.findAllByType(ClassAttendanceWorkspacePanel)).toHaveLength(0);
});

test("Android resumes the cached roll without browser globals and hides it after the session expires in background", async () => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
  for (const name of globals) Reflect.deleteProperty(globalThis, name);
  const remove = jest.fn();
  const lifecycle = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove });
  const root = await renderEditor();
  expect(root.findByType(ClassAttendanceWorkspacePanel).props.localDraftOnly).toBe(true);
  const setDetails = root.findByType(ClassAttendanceWorkspacePanel).props.onSetDetails;
  act(() => setDetails("student-a", "primeira nota"));
  expect(setStudentDetails).toHaveBeenCalledTimes(1);
  const registration = lifecycle.mock.calls.find(([event]) => event === "change");
  expect(registration).toBeDefined();
  jest.setSystemTime(expiresAt * 1000 + 1);
  act(() => setDetails("student-a", "fora da sessão"));
  expect(setStudentDetails).toHaveBeenCalledTimes(1);
  act(() => registration![1]("active"));
  expect(root.findAllByType(ClassAttendanceWorkspacePanel)).toHaveLength(0);
  act(() => tree!.unmount());
  tree = undefined;
  expect(remove).toHaveBeenCalled();
});
