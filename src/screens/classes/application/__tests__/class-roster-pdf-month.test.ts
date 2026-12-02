import { resolveMonthlyAttendanceEntryDate, rosterMonthBounds, rosterPdfAttendance, rosterPdfMonthEntries } from "../class-roster-pdf-month";

test("inclui os dias previstos sem chamada, a reposição e datas registradas fora da grade", () => {
  const calendar = {
    paused: new Map([["2026-11-07", "Reposição"], ["2026-11-14", "Pausa"]]),
    makeupDates: ["2026-11-09", "2026-11-14"],
  };
  const entries = rosterPdfMonthEntries("2026-11", [6], calendar, ["2026-11-05", "2026-11-21", "2026-12-01"]);
  expect(entries.map(entry => entry.day)).toEqual([5, 9, 21, 28]);
  expect(entries[1]).toEqual({ dateKey: "2026-11-09", day: 9, weekday: 1 });
  expect(rosterPdfAttendance([5, 9, 21, 28], { 5: "F", 21: "P" })).toEqual({
    attendance: { 5: "F", 9: "-", 21: "P", 28: "-" }, total: 1,
  });
});

test("um mês futuro inteiro sem chamadas mantém a grade e zero presenças", () => {
  const entries = rosterPdfMonthEntries("2099-12", [1], { paused: new Map(), makeupDates: [] });
  expect(rosterPdfAttendance(entries.map(entry => entry.day))).toEqual({
    attendance: { 7: "-", 14: "-", 21: "-", 28: "-" }, total: 0,
  });
  expect(rosterMonthBounds("2099-12").next).toBe("2100-01-01");
});

test("o QR abre a primeira aula de um mês futuro e não escolhe datas fora do mês", () => {
  const calendar = { paused: new Map([["2026-12-05", "Pausa"]]), makeupDates: [] };
  expect(resolveMonthlyAttendanceEntryDate("2026-12", [6], calendar, [], "2026-11-20")).toBe("2026-12-12");
  expect(resolveMonthlyAttendanceEntryDate("2026-12", [], calendar, ["2026-12-05", "2026-11-28"], "2026-12-31")).toBeNull();
});
