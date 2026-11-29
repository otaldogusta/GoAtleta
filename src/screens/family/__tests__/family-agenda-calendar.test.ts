import React from "react";
import { fireEvent, render } from "@testing-library/react-native";

import { useRole } from "../../../auth/role";
import { FamilyAgendaScreen } from "../FamilyAgendaScreen";
import { useFamilyOverview } from "../useFamilyOverview";
import type { FamilyOverview, FamilyStudentContext } from "../../../api/family-access";

jest.mock("../../../auth/role", () => ({ useRole: jest.fn() }));
jest.mock("../../../observability/perf", () => ({ markRender: jest.fn() }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));
jest.mock("../FamilyScreenShell", () => ({
  FamilyScreenShell: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("../FamilyStudentSwitcher", () => ({ FamilyStudentSwitcher: () => null }));
jest.mock("../useFamilyOverview", () => ({ useFamilyOverview: jest.fn() }));
jest.mock("../../calendar/CalendarMonthPicker", () => ({ CalendarMonthPicker: () => null }));
jest.mock("../../calendar/CalendarFold", () => ({
  CalendarFold: ({ rows, selectedRow }: { rows: React.ReactNode[]; selectedRow: number }) => rows[selectedRow],
  CalendarFoldHandle: () => null,
  useCalendarFoldMotion: () => ({ progress: 0, panHandlers: {} }),
}));

const context = { canViewAgenda: true, canViewAttendance: false, relationshipId: "relationship" } as FamilyStudentContext;
const overview = {
  canViewSchedule: true,
  canViewAttendance: true,
  organizationName: "Clube de teste",
  attendance: { available: true, total: 1, present: 1 },
  nextSchedule: [{
    id: "event",
    className: "Vôlei publicado",
    startsAt: new Date(2026, 10, 28, 14).toISOString(),
    endsAt: new Date(2026, 10, 28, 15).toISOString(),
    sessionType: "training",
  }],
} as FamilyOverview;

function openAgenda(canViewAgenda: boolean, canViewSchedule: boolean) {
  jest.mocked(useRole).mockReturnValue({
    selectedFamilyStudent: { ...context, canViewAgenda },
  } as ReturnType<typeof useRole>);
  jest.mocked(useFamilyOverview).mockReturnValue({
    overview: { ...overview, canViewSchedule },
    loading: false,
    failed: false,
    refresh: jest.fn(),
  });
  return render(React.createElement(FamilyAgendaScreen));
}

beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 10, 27, 13)));
afterEach(() => jest.useRealTimers());

test.each([[false, true], [true, false]])("requires both schedule capabilities (%s, %s)", (contextAllowed, overviewAllowed) => {
  const screen = openAgenda(contextAllowed, overviewAllowed);
  expect(screen.getByText("Agenda restrita")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Escolher mês e ano" })).toBeNull();
  expect(screen.queryByText("Vôlei publicado")).toBeNull();
});

test("calendar days and search list only published activities from the active relationship", () => {
  const screen = openAgenda(true, true);
  expect(screen.getByText("Nenhuma atividade publicada disponível para este dia.")).toBeTruthy();
  expect(screen.queryByText("Frequência")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "28 de novembro, 1 atividade disponível" }));
  expect(screen.getByRole("button", { name: "Vôlei publicado, Treino, 14:00" })).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Próximo mês" }));
  expect(screen.queryByText("Vôlei publicado")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Hoje" }));
  fireEvent.press(screen.getByRole("button", { name: "Pesquisar na agenda" }));
  fireEvent.changeText(screen.getByLabelText("Pesquisar neste mês"), "volei");
  expect(screen.getByText("Vôlei publicado")).toBeTruthy();
});
