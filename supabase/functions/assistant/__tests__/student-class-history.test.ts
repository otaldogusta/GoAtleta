import { parseStudentHistoryQuestion, resolveStudentClassHistory } from "../student-class-history";

const students = [
  { id: "a", name: "Ana Silva", membership_status: "active", classid: "sub", organization_id: "org" },
  { id: "b", name: "Ana Silva", membership_status: "inactive", classid: null, organization_id: "org" },
  { id: "c", name: "Ana Silva", membership_status: "active", classid: "other", organization_id: "other" },
];
const previous = { student_id: "a", class_id: "old", status: "inactive", organization_id: "org" };
const current = { ...previous, class_id: "sub", status: "active" };
const classes = [
  { id: "sub", name: "Sub 15", organization_id: "org" },
  { id: "old", name: "Raposas", organization_id: "org" },
];

function client(enrollments = [previous, current]) {
  const tables: Record<string, Record<string, unknown>[]> = { students, classes, student_class_enrollments: enrollments };
  return { from(table: string) {
    let rows = tables[table];
    return {
      select() { return this; },
      eq(key: string, value: string) { rows = rows.filter(row => row[key] === value); return this; },
      ilike() { return this; },
      limit(n: number) { return { data: rows.slice(0, n) }; },
      in(key: string, values: string[]) { return { data: rows.filter(row => values.includes(String(row[key]))) }; },
    };
  } };
}

test("reconhece pergunta por primeiro nome e qualificação de turma", () => {
  expect(parseStudentHistoryQuestion("Por quais turmas a Ana já passou?")).toEqual({ name: "Ana" });
  expect(parseStudentHistoryQuestion("Qual a trajetória da atleta Ana Silva da turma Sub 15?"))
    .toEqual({ name: "Ana Silva", currentClass: "Sub 15" });
  expect(parseStudentHistoryQuestion("Crie um exercício para a turma Sub 15")).toBeNull();
  expect(parseStudentHistoryQuestion("Histórico de faltas do aluno")).toBeNull();
  expect(parseStudentHistoryQuestion("Histórico de aulas da turma")).toBeNull();
});

test("distingue matrícula atual e anterior da mesma pessoa, mesmo com cadastro arquivado vazio", async () => {
  expect(await resolveStudentClassHistory(client(), "org", { name: "Ana" }))
    .toBe("Ana Silva\nTurmas atuais: Sub 15\nTurmas anteriores: Raposas");
});

test("dois históricos com o mesmo nome exigem identificação; qualificar a turma seleciona só um", async () => {
  const db = client([previous, current, { ...previous, student_id: "b" }]);
  expect(await resolveStudentClassHistory(db, "org", { name: "Ana" })).toContain("mais de um cadastro");
  expect(await resolveStudentClassHistory(db, "org", { name: "Ana", currentClass: "Sub 15" })).toContain("Turmas anteriores: Raposas");
});

test("exclui turmas históricas sem nome visível pela sessão", async () => {
  const db = client([{ ...previous, class_id: "invisivel" }, current]);
  expect(await resolveStudentClassHistory(db, "org", { name: "Ana" })).toContain("nenhuma matrícula anterior visível");
});
