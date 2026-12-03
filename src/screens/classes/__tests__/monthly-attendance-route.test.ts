import { createElement } from "react";
import { act, render, screen, waitFor } from "@testing-library/react-native";
import MonthlyAttendanceRoute from "../../../../app/class/[id]/attendance-month";
import { buildLoginRedirectHref } from "../../../auth/post-login-redirect";
import { buildMonthlyAttendanceUrl, monthlyAttendanceRouteTarget, readMonthlyAttendanceClassId } from "../application/monthly-attendance-route";

const mockClassId = "c_turma_qa";
const mockOrgId = "org-qa";
const mockInstitution = { id: mockOrgId, name: "Instituição QA", role_level: 30 };
const mockOtherOrganization = { id: "other-org", name: "Outra instituição", role_level: 30 };
const mockReplace = jest.fn();
const mockSetOrganization = jest.fn(async () => {});
const mockGetPermissions = jest.fn(async (_id: string) => [{ permissionKey: "classes", isAllowed: true }]);
const mockHasReadableClass = jest.fn(async (_id: string, _orgId: string) => true);
const mockGetClass = jest.fn(async (id: string, _scope: unknown): Promise<null | { id: string; organizationId: string; daysOfWeek: number[] }> => ({
  id, daysOfWeek: [6], organizationId: mockOrgId,
}));
const mockGetRecords = jest.fn(async (_scope: unknown) => [{ date: "2026-10-01" }, { date: "2026-10-17" }]);
let mockParams: { id: string; month: string; organizationId: string };
let mockOrganizations: (typeof mockInstitution)[];
let mockActiveOrganization: typeof mockInstitution;
let mockCanOpenClasses: boolean;
let mockFocused: boolean;

jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: unknown }) => { mockReplace(href); return null; },
  useIsFocused: () => mockFocused,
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
  hasReadableClassInOrganization: (id: string, orgId: string) => mockHasReadableClass(id, orgId),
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
  mockActiveOrganization = mockInstitution;
  mockOrganizations = [mockInstitution];
  mockCanOpenClasses = true;
  mockFocused = true;
});

afterEach(() => jest.useRealTimers());

test("links to the selected class and month and preserves the address through login", () => {
  const url = new URL(buildMonthlyAttendanceUrl(mockClassId, mockOrgId, "2026-10"));
  expect(url.origin).toBe("https://goatleta.com");
  const target = monthlyAttendanceRouteTarget(readMonthlyAttendanceClassId(url.pathname), url.searchParams.get("month"), url.searchParams.get("organizationId"));
  expect(target).toBe(url.pathname + url.search);
  expect(new URL(buildLoginRedirectHref(target), url.origin).searchParams.get("next")).toBe(target);
  expect(monthlyAttendanceRouteTarget(mockClassId, "2026-13", mockOrgId)).toBeNull();
  expect(readMonthlyAttendanceClassId("/class/c_1/attendance")).toBeNull();
  expect(readMonthlyAttendanceClassId(new URL(buildMonthlyAttendanceUrl("c_turma região (100%)", mockOrgId, "2027-01")).pathname))
    .toBe("c_turma região (100%)");
  expect(readMonthlyAttendanceClassId("/class/c_1%2Foutra/attendance-month")).toBeNull();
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

test("checks the class in the authorized institution before switching and loading attendance", async () => {
  mockOrganizations = [mockOtherOrganization, mockInstitution];
  mockActiveOrganization = mockOtherOrganization;
  mockCanOpenClasses = false;
  const rendered = render(createElement(MonthlyAttendanceRoute));
  expect(mockGetClass).not.toHaveBeenCalled();
  await waitFor(() => expect(mockSetOrganization).toHaveBeenCalledWith(mockOrgId, expect.any(Function)));
  expect(mockGetPermissions).toHaveBeenCalledWith(mockOrgId);
  expect(mockHasReadableClass).toHaveBeenCalledWith(mockClassId, mockOrgId);
  expect(mockHasReadableClass.mock.invocationCallOrder[0]).toBeLessThan(mockSetOrganization.mock.invocationCallOrder[0]);
  expect(mockGetClass).not.toHaveBeenCalled();

  mockActiveOrganization = mockInstitution;
  mockCanOpenClasses = true;
  rendered.rerender(createElement(MonthlyAttendanceRoute));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
});

test("does not switch the organization if the account cannot open its classes", async () => {
  mockOrganizations = [mockOtherOrganization, mockInstitution];
  mockActiveOrganization = mockOtherOrganization;
  mockGetPermissions.mockResolvedValueOnce([{ permissionKey: "classes", isAllowed: false }]);
  render(createElement(MonthlyAttendanceRoute));
  expect(await screen.findByText("Chamada indisponível")).toBeTruthy();
  expect(mockSetOrganization).not.toHaveBeenCalled();
  expect(mockHasReadableClass).not.toHaveBeenCalled();
  expect(mockGetClass).not.toHaveBeenCalled();
});

test("rejects an inaccessible class before changing the active institution", async () => {
  mockOrganizations = [mockOtherOrganization, mockInstitution];
  mockActiveOrganization = mockOtherOrganization;
  mockHasReadableClass.mockResolvedValueOnce(false);
  render(createElement(MonthlyAttendanceRoute));
  expect(await screen.findByText("Turma indisponível")).toBeTruthy();
  expect(mockSetOrganization).not.toHaveBeenCalled();
  expect(mockGetRecords).not.toHaveBeenCalled();
});

test("aborts an organization switch when the route loses focus during class validation", async () => {
  mockOrganizations = [mockOtherOrganization, mockInstitution];
  mockActiveOrganization = mockOtherOrganization;
  let finish!: (readable: boolean) => void;
  mockHasReadableClass.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { rerender } = render(createElement(MonthlyAttendanceRoute));
  await waitFor(() => expect(mockHasReadableClass).toHaveBeenCalled());
  mockFocused = false;
  rerender(createElement(MonthlyAttendanceRoute));
  await act(async () => { finish(true); });
  expect(mockSetOrganization).not.toHaveBeenCalled();
  expect(mockGetRecords).not.toHaveBeenCalled();
});

test("rejects organizations outside the account and invalid months before making class requests", () => {
  mockParams = { ...mockParams, organizationId: mockOtherOrganization.id };
  const { rerender } = render(createElement(MonthlyAttendanceRoute));
  expect(screen.getByText("Chamada indisponível")).toBeTruthy();
  mockParams = { ...mockParams, organizationId: mockOrgId, month: "2026-00" };
  rerender(createElement(MonthlyAttendanceRoute));
  expect(screen.getByText("Chamada indisponível")).toBeTruthy();
  expect(mockGetClass).not.toHaveBeenCalled();
  expect(mockHasReadableClass).not.toHaveBeenCalled();
  expect(mockGetRecords).not.toHaveBeenCalled();
  expect(mockSetOrganization).not.toHaveBeenCalled();
});
