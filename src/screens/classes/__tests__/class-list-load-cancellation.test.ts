import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";

// Execute the route's actual callback, retaining its await/guard ordering.
const source = ts.createSourceFile("classes.tsx", readFileSync(resolve(__dirname, "../../../../app/classes/index.tsx"), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback: ts.ArrowFunction | undefined;
const visit = (node: ts.Node) => {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === "loadClasses" && node.initializer && ts.isCallExpression(node.initializer)) {
    const argument = node.initializer.arguments[0]; if (ts.isArrowFunction(argument)) callback = argument;
  }
  ts.forEachChild(node, visit);
};
visit(source);
if (!callback) throw new Error("Actual loadClasses callback not found");
const code = ts.transpileModule(`const load = ${callback.getText(source)}; return load;`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; };
const flush = async () => { for (let index = 0; index < 12; index++) await Promise.resolve(); };
function setup() {
  const classes = [{ id: "class-a", organizationId: "org-a" }];
  const students = [{ id: "student-a", name: "Atleta", classId: "class-a", organizationId: "org-a" }];
  const coverage = [{ classId: "class-a", sessionDate: "2026-10-26" }];
  const coverageSummary = { classLeadName: "Professor substituto" };
  const calls = { classes: jest.fn().mockResolvedValue(classes), students: jest.fn().mockResolvedValue(students),
    rules: jest.fn().mockResolvedValue([]),
    heads: jest.fn().mockResolvedValue([]), staff: jest.fn().mockResolvedValue([]), members: jest.fn().mockResolvedValue([]),
    coverage: jest.fn().mockResolvedValue(coverage), publishClasses: jest.fn(), publishStudents: jest.fn(),
    publishRules: jest.fn(), publishStaff: jest.fn(), publishCoverage: jest.fn(),
    loading: jest.fn(), failure: jest.fn(), setLoadedScope: jest.fn(),
    setAuxiliaryScope: jest.fn(), setAuxiliaryFailure: jest.fn() };
  const scope = { classOrganizationId: "org-a", isCoordinationScope: true, setLoading: calls.loading,
    classFocused: true, classLoadScope: "scope-a", classLoadScopeRef: { current: "scope-a" }, classLoadRequestRef: { current: 0 },
    classDataScope: "data-a", loadedClassDataScopeRef: { current: null as string | null },
    loadedClassIdsRef: { current: null as string | null },
    classIdentity: { userId: "user-a", generation: 1 }, classCacheGeneration: 1,
    getSessionIdentity: () => ({ userId: "user-a", generation: 1 }), getReadCacheGeneration: () => 1,
    getClasses: calls.classes, getTrainingIntegrationRules: calls.rules, getClassStudentRecords: calls.students,
    measureAsync: (_label: string, run: () => Promise<unknown>) => run(), listClassHeadsByClassIds: calls.heads,
    listClassStaffIdentitiesByClassIds: calls.staff, listOrgStaffCandidates: calls.members,
    mergeOrgStaffCandidates: () => [], applyMemberNamesToClassResponsibles: () => [], applyMemberIdentitiesToClassStaff: () => [],
    reconcileClassResponsiblesWithStaff: () => [], listUpcomingClassSessionCoverages: calls.coverage,
    toLocalDateKey: () => "2026-10-25", getCoverageSummary: () => coverageSummary,
    setClasses: calls.publishClasses, setIntegrationRules: calls.publishRules, setStudents: calls.publishStudents,
    setOrganizationMembers: calls.publishStaff, setClassHeadsById: calls.publishStaff, setClassStaffById: calls.publishStaff,
    setClassCoverageSummariesByClassId: calls.publishCoverage, setFailedClassDataScope: calls.failure, setLoadedClassDataScope: calls.setLoadedScope,
    setAuxiliaryClassDataScope: calls.setAuxiliaryScope, setFailedAuxiliaryClassDataScope: calls.setAuxiliaryFailure };
  const load = new Function(...Object.keys(scope), code)(...Object.values(scope)) as (alive?: { current: boolean }) => Promise<void>;
  return { calls, load, scope, classes, students, coverage, coverageSummary };
}

test("blur during the shared base read keeps late results from publishing or starting identity reads", async () => {
  const { calls, load, classes } = setup();
  const gate = deferred<typeof classes>();
  calls.classes.mockReturnValue(gate.promise);
  const alive = { current: true };
  const pending = load(alive);
  alive.current = false;
  gate.resolve(classes);
  await pending;
  expect(calls.heads).not.toHaveBeenCalled();
  expect(calls.staff).not.toHaveBeenCalled();
  expect(calls.coverage).not.toHaveBeenCalled();
  expect(calls.publishClasses).not.toHaveBeenCalled();
  expect(calls.setLoadedScope).not.toHaveBeenCalled();
});

test("blur during enrichment discards late staff and coverage results", async () => {
  const { calls, load, classes, coverage, coverageSummary } = setup();
  const staffGate = deferred<unknown[]>();
  const coverageGate = deferred<typeof coverage>();
  calls.heads.mockReturnValue(staffGate.promise);
  calls.coverage.mockReturnValue(coverageGate.promise);
  const alive = { current: true };
  const pending = load(alive);
  await flush();
  expect(calls.heads).toHaveBeenCalledTimes(1);
  expect(calls.coverage).toHaveBeenCalledTimes(1);
  expect(calls.publishClasses).toHaveBeenCalledWith(classes);
  alive.current = false;
  staffGate.resolve([]);
  coverageGate.resolve(coverage);
  await pending;
  expect(calls.publishStaff).not.toHaveBeenCalled();
  expect(calls.publishCoverage).not.toHaveBeenCalledWith({ "class-a": coverageSummary });
  expect(calls.setAuxiliaryScope).not.toHaveBeenCalledWith("data-a");
});

test("a focused load shows the class list while students, rules, staff and coverages are pending", async () => {
  const { calls, load, classes, students, coverage, coverageSummary } = setup();
  const studentsGate = deferred<typeof students>();
  const enrichmentGate = deferred<unknown[]>();
  const coverageGate = deferred<typeof coverage>();
  calls.students.mockReturnValue(studentsGate.promise);
  calls.coverage.mockReturnValue(coverageGate.promise);
  for (const read of [calls.rules, calls.heads, calls.staff, calls.members]) {
    read.mockReturnValue(enrichmentGate.promise);
  }

  const pending = load({ current: true });
  await flush();
  expect(calls.publishClasses).toHaveBeenCalledWith(classes);
  expect(calls.classes).toHaveBeenCalledWith({ organizationId: "org-a", includePedagogicalProfiles: false });
  expect(calls.setLoadedScope).toHaveBeenCalledWith("data-a");
  expect(calls.loading).toHaveBeenLastCalledWith(false);
  expect(calls.students).toHaveBeenCalledWith({ organizationId: "org-a" });
  expect(calls.coverage).toHaveBeenCalledTimes(1);
  for (const publish of [calls.publishStudents, calls.publishRules, calls.publishStaff]) {
    expect(publish).not.toHaveBeenCalled();
  }
  expect(calls.publishCoverage).not.toHaveBeenCalledWith({ "class-a": coverageSummary });
  expect(calls.setAuxiliaryScope).not.toHaveBeenCalledWith("data-a");

  studentsGate.resolve(students);
  enrichmentGate.resolve([]);
  await flush();
  expect(calls.publishStudents).toHaveBeenCalledWith(students);
  expect(calls.publishRules).toHaveBeenCalledWith([]);
  expect(calls.publishStaff).toHaveBeenCalled();
  expect(calls.setAuxiliaryScope).toHaveBeenCalledWith("data-a");
  expect(calls.publishCoverage).not.toHaveBeenCalledWith({ "class-a": coverageSummary });

  coverageGate.resolve(coverage);
  await pending;
  expect(calls.publishCoverage).toHaveBeenCalledWith({ "class-a": coverageSummary });
});

test("manual refresh without an alive object cannot publish after its workspace context changes", async () => {
  const { calls, load, scope } = setup();
  const gate = deferred<unknown[]>();
  calls.heads.mockReturnValue(gate.promise);
  const pending = load();
  await flush();
  scope.classLoadScopeRef.current = "scope-b";
  gate.resolve([]);
  await pending;
  expect(calls.publishStaff).not.toHaveBeenCalled();
  expect(calls.setAuxiliaryScope).not.toHaveBeenCalledWith("data-a");
});

test("a later refresh supersedes an auxiliary response from the same workspace", async () => {
  const { calls, load, students } = setup();
  const gate = deferred<typeof students>();
  calls.students.mockReturnValueOnce(gate.promise);
  const older = load();
  await flush();
  await load();
  expect(calls.publishStudents).toHaveBeenCalledTimes(1);
  expect(calls.publishStudents).toHaveBeenLastCalledWith(students);

  gate.resolve([]);
  await older;
  expect(calls.publishStudents).toHaveBeenCalledTimes(1);
  expect(calls.setAuxiliaryScope.mock.calls.filter(([scope]) => scope === "data-a")).toHaveLength(1);
});

test("an old caller invoked only after the workspace switch cannot begin I/O or invalidate a current load", async () => {
  const { calls, load, scope } = setup(); scope.classLoadScopeRef.current = "scope-b";
  await load();
  expect(scope.classLoadRequestRef.current).toBe(0);
  for (const call of [calls.classes, calls.students, calls.heads, calls.coverage, calls.loading]) expect(call).not.toHaveBeenCalled();
});


test("retained list revalidates without replacing its loaded content with a shimmer", async () => {
  const { calls, load, scope, students } = setup();
  await load({ current: true });
  expect(calls.loading).toHaveBeenNthCalledWith(1, true);
  expect(scope.loadedClassDataScopeRef.current).toBe("data-a");
  expect(calls.setLoadedScope).toHaveBeenCalledWith("data-a");
  expect(calls.setAuxiliaryScope).toHaveBeenCalledWith("data-a");
  calls.loading.mockClear();
  calls.setAuxiliaryScope.mockClear();
  calls.publishStudents.mockClear();
  const gate = deferred<typeof students>();
  calls.students.mockReturnValue(gate.promise);
  const pending = load({ current: true });
  await flush();
  expect(calls.classes).toHaveBeenCalledTimes(2);
  expect(calls.loading).not.toHaveBeenCalledWith(true);
  expect(calls.setAuxiliaryScope).not.toHaveBeenCalled();
  expect(calls.publishStudents).not.toHaveBeenCalled();
  expect(calls.publishClasses).toHaveBeenCalledTimes(2);
  gate.resolve(students);
  await pending;
  expect(calls.setAuxiliaryScope).toHaveBeenCalledWith("data-a");
});

test("refresh with new class IDs shows the new list and invalidates the old auxiliary snapshot", async () => {
  const { calls, load, students } = setup();
  await load();
  expect(calls.setAuxiliaryScope).toHaveBeenLastCalledWith("data-a");

  calls.setAuxiliaryScope.mockClear();
  calls.publishStudents.mockClear();
  calls.publishCoverage.mockClear();
  calls.loading.mockClear();
  const newClasses = [{ id: "class-b", organizationId: "org-a" }];
  const newStudents = [{ ...students[0]!, classId: "class-b" }];
  const gate = deferred<typeof students>();
  calls.classes.mockResolvedValueOnce(newClasses);
  calls.students.mockReturnValueOnce(gate.promise);
  calls.coverage.mockResolvedValueOnce([]);

  const pending = load();
  await flush();
  expect(calls.publishClasses).toHaveBeenLastCalledWith(newClasses);
  expect(calls.loading).not.toHaveBeenCalledWith(true);
  expect(calls.setAuxiliaryScope.mock.calls).toEqual([[null]]);
  expect(calls.publishCoverage).toHaveBeenNthCalledWith(1, {});
  expect(calls.publishStudents).not.toHaveBeenCalled();
  expect(calls.staff).toHaveBeenLastCalledWith({ organizationId: "org-a", classIds: ["class-b"] });

  gate.resolve(newStudents);
  await pending;
  expect(calls.publishStudents).toHaveBeenLastCalledWith(newStudents);
  expect(calls.setAuxiliaryScope).toHaveBeenLastCalledWith("data-a");
});

test("a different authorization scope cannot reuse the prior loaded list", async () => {
  const { calls, load, scope } = setup();
  scope.loadedClassDataScopeRef.current = "other-user-org-permissions";
  await load({ current: true });
  expect(calls.loading).toHaveBeenNthCalledWith(1, true);
});

test("a failed refresh keeps the last list in its scope and a successful retry clears the error", async () => {
  const { calls, load, scope } = setup();
  await load({ current: true });
  calls.publishClasses.mockClear();
  calls.classes.mockRejectedValueOnce(new Error("Falha de rede"));

  await expect(load({ current: true })).rejects.toThrow("Falha de rede");
  expect(calls.failure).toHaveBeenLastCalledWith("data-a");
  expect(calls.publishClasses).not.toHaveBeenCalled();
  expect(scope.loadedClassDataScopeRef.current).toBe("data-a");
  expect(calls.setLoadedScope).toHaveBeenCalledWith("data-a");

  await load({ current: true });
  expect(calls.failure).toHaveBeenLastCalledWith(null);
  expect(calls.publishClasses).toHaveBeenCalled();
});

test("an auxiliary failure leaves the base visible and a retry can complete the auxiliary snapshot", async () => {
  const { calls, load, classes, students, coverageSummary } = setup();
  calls.students.mockRejectedValueOnce(new Error("Falha ao carregar alunos"));

  await load({ current: true });
  expect(calls.publishClasses).toHaveBeenCalledWith(classes);
  expect(calls.setLoadedScope).toHaveBeenCalledWith("data-a");
  expect(calls.failure).toHaveBeenLastCalledWith(null);
  expect(calls.setAuxiliaryFailure).toHaveBeenLastCalledWith("data-a");
  expect(calls.setAuxiliaryScope).not.toHaveBeenCalledWith("data-a");
  expect(calls.publishStudents).not.toHaveBeenCalled();
  expect(calls.publishCoverage).toHaveBeenCalledWith({ "class-a": coverageSummary });

  await load({ current: true });
  expect(calls.setAuxiliaryFailure).toHaveBeenLastCalledWith(null);
  expect(calls.setAuxiliaryScope).toHaveBeenCalledWith("data-a");
  expect(calls.publishStudents).toHaveBeenCalledWith(students);
});
