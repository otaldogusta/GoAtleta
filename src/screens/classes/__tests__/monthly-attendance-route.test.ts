import { createElement } from "react";
import { render, screen, waitFor } from "@testing-library/react-native";
import MonthlyAttendanceRoute from "../../../../app/class/[id]/attendance-month";
import { buildLoginRedirectHref } from "../../../auth/post-login-redirect";
import { buildMonthlyAttendanceUrl, monthlyAttendanceRouteTarget } from "../application/monthly-attendance-route";
import { isPromoonAttendanceClass } from "../application/promoon-attendance";

const mockClassId = "c_1790092237536";
const mockOrgId = "e8622a02-1c6c-49a1-a2c9-b2a5fb9ee934";
const mockPromoon = { id: mockOrgId, name: "Promoon", role_level: 30 };
const mockOtherOrganization = { id: "other-org", name: "Outra instituição", role_level: 30 };
const mockReplace = jest.fn();
const mockSetOrganization = jest.fn(async () => {});
const mockGetPermissions = jest.fn(async (_id: string) => [{ permissionKey: "classes", isAllowed: true }]);
const mockGetClass = jest.fn(async (_id: string, _scope: unknown): Promise<null | { organizationId: string; name: string; daysOfWeek: number[] }> => ({
  name: "Turma Sábado Angels 3", daysOfWeek: [6], organizationId: mockOrgId,
}));
const mockGetRecords = jest.fn(async (_scope: unknown) => [{ date: "2026-10-01" }, { date: "2026-10-17" }]);
let mockParams: { id: string; month: string; organizationId: string };
let mockOrganizations: (typeof mockPromoon)[];
let mockActiveOrganization: typeof mockPromoon;
let mockCanOpenClasses: boolean;

jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: unknown }) => { mockReplace(href); return null; },
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
}));
jest.mock("../../../api/members", () => ({ getMyMemberPermissions: (id: string) => mockGetPermissions(id) }));
jest.mock("../../../auth/auth", () => ({
  useAuth: () => ({ session: { user: { id: "qa-prof", app_metadata: { provider: "google" } } }, loading: false }),
}));
jest.mock("../../../auth/role", () => ({ useRole: () => ({ role: "trainer", loading: false }) }));
jest.mock("../../../auth/session", () => ({
  getSessionIdentity: () => ({ userId: "qa-prof", generation: 0 }),
  isSessionIdentityCurrent: () => true,
}));
jest.mock("../../../providers/organization-context", () => ({
  useOrganization: () => ({
    organizations: mockOrganizations, activeOrganization: mockActiveOrganization, activeOrganizationId: mockActiveOrganization.id,
    memberPermissions: { classes: mockCanOpenClasses }, setActiveOrganizationId: mockSetOrganization,
  }),
}));
jest.mock("../../../security/biometric-lock", () => ({ useBiometricLock: () => ({ preferenceLoaded: true, isEnabled: false }) }));
jest.mock("../../../db/classes", () => ({
  getClassById: (id: string, scope: unknown) => mockGetClass(id, scope),
}));
jest.mock("../../../db/students", () => ({ getAttendanceExportRecords: (scope: unknown) => mockGetRecords(scope) }));
jest.mock("../use-class-lesson-calendar", () => ({
  useClassLessonCalendar: () => ({
    status: "ready",
    makeupDates: ["2026-10-19", "2026-11-02"],
    paused: new Map([["2026-10-17", "Feriado"], ["2026-10-24", "Pausa"]]),
  }),
}));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../components/ui/FullscreenLoadingState", () => ({ FullscreenLoadingState: () => null }));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: mockClassId, month: "2026-10", organizationId: mockOrgId };
  mockActiveOrganization = mockPromoon;
  mockOrganizations = [mockPromoon];
  mockCanOpenClasses = true;
});

afterEach(() => jest.useRealTimers());

test("the printed address targets the pilot's class and month and survives login", () => {
  expect(isPromoonAttendanceClass(mockClassId, mockOrgId)).toBe(true);
  expect(isPromoonAttendanceClass("c_1790092134222", mockOrgId)).toBe(false);
  expect(isPromoonAttendanceClass(mockClassId, "other-org")).toBe(false);

  const url = new URL(buildMonthlyAttendanceUrl(mockClassId, mockOrgId, "2026-10"));
  expect(url.origin).toBe("https://goatleta.com");
  const target = monthlyAttendanceRouteTarget(url.pathname, url.searchParams.get("month"), url.searchParams.get("organizationId"));
  expect(target).toBe(url.pathname + url.search);
  expect(new URL(buildLoginRedirectHref(target), url.origin).searchParams.get("next")).toBe(target);
  expect(monthlyAttendanceRouteTarget(url.pathname, "2026-13", mockOrgId)).toBeNull();
  expect(monthlyAttendanceRouteTarget("/class/c_1/attendance", "2026-10", mockOrgId)).toBeNull();
});

test("opens the existing editor directly on the most recent available lesson from the printed month", async () => {
  jest.useFakeTimers({ now: new Date(2026, 9, 25, 12) });
  render(createElement(MonthlyAttendanceRoute));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
    pathname: "/class/[id]", params: { id: mockClassId, section: "attendance", date: "2026-10-19" },
  }));
  expect(screen.queryByRole("button")).toBeNull();
  expect(mockGetClass).toHaveBeenCalledWith(mockClassId, { organizationId: mockOrgId });
  expect(mockGetRecords).toHaveBeenCalledWith({
    organizationId: mockOrgId, classIds: [mockClassId], startIso: "2026-10-01", endIso: "2026-11-01",
  });

});

test("switches to the authorized institution automatically before fetching the class", async () => {
  mockOrganizations = [mockOtherOrganization, mockPromoon];
  mockActiveOrganization = mockOtherOrganization;
  mockCanOpenClasses = false;
  const rendered = render(createElement(MonthlyAttendanceRoute));
  expect(mockGetClass).not.toHaveBeenCalled();
  await waitFor(() => expect(mockSetOrganization).toHaveBeenCalledWith(mockOrgId));
  expect(mockGetPermissions).toHaveBeenCalledWith(mockOrgId);
  expect(mockGetClass).not.toHaveBeenCalled();

  mockActiveOrganization = mockPromoon;
  mockCanOpenClasses = true;
  rendered.rerender(createElement(MonthlyAttendanceRoute));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
});

test("does not switch the organization if the account cannot open its classes", async () => {
  mockOrganizations = [mockOtherOrganization, mockPromoon];
  mockActiveOrganization = mockOtherOrganization;
  mockGetPermissions.mockResolvedValueOnce([{ permissionKey: "classes", isAllowed: false }]);
  render(createElement(MonthlyAttendanceRoute));
  expect(await screen.findByText("Chamada indisponível")).toBeTruthy();
  expect(mockSetOrganization).not.toHaveBeenCalled();
  expect(mockGetClass).not.toHaveBeenCalled();
});

test("rejects organizations outside the account and invalid months before making class requests", () => {
  mockParams = { ...mockParams, organizationId: mockOtherOrganization.id };
  const { rerender } = render(createElement(MonthlyAttendanceRoute));
  expect(screen.getByText("Chamada indisponível")).toBeTruthy();
  mockParams = { ...mockParams, organizationId: mockOrgId, month: "2026-00" };
  rerender(createElement(MonthlyAttendanceRoute));
  expect(screen.getByText("Chamada indisponível")).toBeTruthy();
  expect(mockGetClass).not.toHaveBeenCalled();
  expect(mockGetRecords).not.toHaveBeenCalled();
  expect(mockSetOrganization).not.toHaveBeenCalled();
});
