import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { Student } from "../../../core/models";
import { getAttendanceSignalRecords } from "../../../db/seed";
import { formatClassRosterFrequency, selectRosterActionTargets, useClassRosterFilters } from "../hooks/use-class-roster-filters";

jest.mock("expo-router", () => ({ useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]) }));
jest.mock("../../../db/seed", () => ({ getAttendanceSignalRecords: jest.fn() }));

const students = ["Ana", "Bia", "Caio", "Davi"].map(name => ({
  id: name, name, membershipStatus: name === "Davi" ? "inactive" : "active",
})) as Student[];
const props = { classId: "turma", organizationId: "org", students, enabled: true };
const read = jest.mocked(getAttendanceSignalRecords);
beforeEach(() => jest.useFakeTimers({ now: new Date("2026-11-26T12:00:00") }));
afterEach(() => { jest.useRealTimers(); jest.resetAllMocks(); });

test("applies the frequency selector to the existing roster, excluding inactive rows from counts", async () => {
  read.mockResolvedValue(["Ana", "Bia", "Davi"].map(studentId => ({
    id: studentId, classId: "turma", studentId, date: "2026-11-25", createdAt: "2026-11-25T14:00:00Z",
    status: studentId === "Ana" ? "presente" : "faltou",
  })));
  const { result } = renderHook(() => useClassRosterFilters(props));
  const visible = () => students.filter(result.current.matches).map(student => student.name);
  expect(read).not.toHaveBeenCalled();
  expect(visible()).toHaveLength(4);
  act(() => result.current.openModal());
  await waitFor(() => expect(result.current.frequencyStatus).toBe("ready"));
  expect(read).toHaveBeenCalledWith({ organizationId: "org", classId: "turma", startIso: "2026-10-28", endIso: "2026-11-27" });
  expect(result.current.frequencyOptions.map(option => option.label)).toEqual([
    "Todos", "Acompanhar faltas (1)", "Com presença (1)", "Sem chamada (1)",
  ]);
  act(() => result.current.selectFrequency("follow_up"));
  expect(visible()).toHaveLength(4);
  expect(result.current.draft.membership).toEqual(["active"]);
  act(() => result.current.apply());
  expect(visible()).toEqual(["Bia"]);
  expect(formatClassRosterFrequency(result.current.frequencyFor("Bia")!)).toContain("1 falta em 1 chamada");
  act(() => result.current.openModal());
  act(() => result.current.selectFrequency("present"));
  act(() => result.current.apply());
  expect(visible()).toEqual(["Ana"]);
  expect(formatClassRosterFrequency(result.current.frequencyFor("Ana")!)).toContain("Última presença em 25/11/2026");
  act(() => result.current.openModal());
  act(() => result.current.selectFrequency("no_records"));
  act(() => result.current.apply());
  expect(visible()).toEqual(["Caio"]);
  expect(formatClassRosterFrequency(result.current.frequencyFor("Caio")!)).toBe("Sem chamada nos últimos 30 dias");
});

test("cancel discards a draft and clearing or including inactive students removes the frequency constraint", async () => {
  read.mockResolvedValue([]);
  const { result } = renderHook(() => useClassRosterFilters(props));
  act(() => result.current.openModal());
  await waitFor(() => expect(result.current.frequencyStatus).toBe("ready"));
  act(() => result.current.selectFrequency("no_records"));
  act(() => result.current.closeModal());
  act(() => result.current.openModal());
  expect(result.current.draft).toEqual({ membership: ["active", "inactive"], frequency: "all" });
  act(() => result.current.selectFrequency("no_records"));
  act(() => result.current.apply());
  await waitFor(() => expect(result.current.frequencyStatus).toBe("ready"));
  act(() => result.current.openModal());
  act(() => result.current.toggleMembership("inactive"));
  expect(result.current.draft.frequency).toBe("all");
  act(() => result.current.clear());
  expect(result.current.applied.frequency).toBe("no_records");
  act(() => result.current.apply());
  expect(students.filter(result.current.matches)).toEqual(students);
});

test("bulk actions keep only selected students still visible after search, frequency changes or reload", async () => {
  read.mockResolvedValue([{ id: "a", classId: "turma", studentId: "Ana", date: "2026-11-25", status: "presente", createdAt: "2026-11-25" }]);
  const { result } = renderHook(() => useClassRosterFilters(props));
  const selected = ["Ana", "Bia"];
  const targets = (search = "") => selectRosterActionTargets(
    students.filter(student => result.current.matches(student) && student.name.startsWith(search)), selected,
  ).map(student => student.id);
  expect(targets("An")).toEqual(["Ana"]);
  act(() => result.current.openModal());
  await waitFor(() => expect(result.current.frequencyStatus).toBe("ready"));
  act(() => result.current.closeModal());
  expect(targets()).toEqual(selected);
  act(() => result.current.openModal());
  act(() => result.current.selectFrequency("present"));
  act(() => result.current.apply());
  await waitFor(() => expect(targets()).toEqual(["Ana"]));
  read.mockRejectedValueOnce(new Error("indisponível"));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.frequencyStatus).toBe("error"));
  expect(targets()).toEqual([]);
});

test("failed or pending reads never label an active roster as unmarked and can be retried", async () => {
  read.mockRejectedValueOnce(new Error("indisponível")).mockResolvedValueOnce([]);
  const { result } = renderHook(() => useClassRosterFilters(props));
  act(() => result.current.openModal());
  act(() => result.current.selectFrequency("no_records"));
  act(() => result.current.apply());
  expect(students.filter(result.current.matches)).toHaveLength(0);
  await waitFor(() => expect(result.current.frequencyStatus).toBe("error"));
  expect(result.current.frequencyFor("Caio")).toBeNull();
  act(() => result.current.retry());
  await waitFor(() => expect(students.filter(result.current.matches)).toHaveLength(3));
});
