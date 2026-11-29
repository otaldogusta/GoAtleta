import React from "react";
import { fireEvent, render } from "@testing-library/react-native";

import type { FamilyOverview, FamilyStudentContext } from "../../../api/family-access";
import { useRole } from "../../../auth/role";
import { FamilyHomeScreen } from "../FamilyHomeScreen";
import { useFamilyOverview } from "../useFamilyOverview";

const mockPush = jest.fn();
const trainingName = "Vôlei de teste";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("../../../auth/auth", () => ({ useAuth: () => ({ session: { user: { id: "guardian" } } }) }));
jest.mock("../../../auth/role", () => ({ useRole: jest.fn() }));
jest.mock("../../../observability/perf", () => ({ markRender: jest.fn() }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));
jest.mock("../../home/components/HomeShortcutSearch", () => ({ HomeShortcutSearch: () => null }));
jest.mock("../FamilyScreenShell", () => ({
  FamilyScreenShell: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("../FamilyStudentSwitcher", () => ({ FamilyStudentSwitcher: () => null }));
jest.mock("../useFamilyOverview", () => ({ useFamilyOverview: jest.fn() }));

const context: FamilyStudentContext = {
  relationshipId: "relationship-a",
  relationshipType: "guardian",
  relationshipLabel: "Responsável",
  studentId: "student-a",
  studentName: "Atleta de teste",
  studentPhotoUrl: null,
  organizationId: "organization-a",
  organizationName: "Instituição de teste",
  classId: "class-a",
  className: trainingName,
  isFinancialResponsible: false,
  canViewAgenda: true,
  canViewAttendance: false,
  canViewProgress: false,
  canViewFinance: false,
  canPay: false,
};

const overview: FamilyOverview = {
  relationshipId: context.relationshipId,
  organizationId: context.organizationId,
  organizationName: context.organizationName,
  studentId: context.studentId,
  studentName: context.studentName,
  classId: context.classId,
  className: context.className,
  canViewSchedule: true,
  canViewAttendance: false,
  canViewProgress: false,
  nextSchedule: [{
    id: "session-a",
    classId: context.classId,
    className: context.className,
    startsAt: new Date(2026, 10, 28, 14, 0).toISOString(),
    endsAt: new Date(2026, 10, 28, 15, 0).toISOString(),
    sessionType: "training",
  }],
  attendance: {
    available: true,
    reason: null,
    total: 1,
    present: 1,
    absent: 0,
    attendanceRatePercent: 100,
    lastRecordedOn: "2026-11-25",
    history: [],
  },
  progress: { available: false, reason: null },
};

function renderHome(canViewAgenda = true, canViewSchedule = true) {
  jest.mocked(useRole).mockReturnValue({
    role: "family",
    selectedFamilyStudent: { ...context, canViewAgenda },
  } as ReturnType<typeof useRole>);
  jest.mocked(useFamilyOverview).mockReturnValue({
    overview: { ...overview, canViewSchedule },
    loading: false,
    failed: false,
    refresh: jest.fn(),
  });
  return render(React.createElement(FamilyHomeScreen));
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(new Date(2026, 10, 27, 12, 0));
});

afterEach(() => jest.useRealTimers());

test.each([[false, true], [true, false]])(
  "withholds schedule when either family capability disallows it (%s, %s)",
  (canViewAgenda, canViewSchedule) => {
    const screen = renderHome(canViewAgenda, canViewSchedule);
    expect(screen.queryByText(trainingName)).toBeNull();
    expect(screen.queryByRole("button", { name: /dia 28|agenda/i })).toBeNull();
    expect(screen.queryByText("Frequência")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  },
);

test("shows the authorized activity on the week and opens only the family agenda", () => {
  const screen = renderHome();
  expect(screen.getByText(trainingName)).toBeTruthy();
  expect(screen.getByText("Próximo treino")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: /^Sex, dia 27$/i }));
  expect(screen.getByText("Nenhuma atividade disponível para este dia")).toBeTruthy();
  expect(screen.queryByText(trainingName)).toBeNull();
  const saturday = screen.getByRole("button", { name: /^Sáb, dia 28$/i });
  fireEvent.press(saturday);
  expect(screen.getByRole("button", { name: /^Sáb, dia 28$/i, selected: true })).toBeTruthy();
  expect(screen.getByText("Treino do dia")).toBeTruthy();
  expect(screen.getByText(trainingName)).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Ver agenda" }));
  expect(mockPush.mock.calls).toEqual([["/family/agenda"]]);
  expect(screen.queryByRole("button", { name: /Editar|Adicionar plano|Conquistas/ })).toBeNull();
});
