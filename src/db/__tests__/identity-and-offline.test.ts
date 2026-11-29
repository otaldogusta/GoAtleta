import type { AttendanceRecord, ScoutingLog } from "../../core/models";
import { resolveAttendanceStudentsForDate } from "../../screens/attendance/attendance-roster";
import type { PendingWrite } from "../pending-write-storage";

const mockValues = new Map<string, string>();
const mockBreadcrumbs: unknown[] = [];
const mockStorage = {
  getItem: jest.fn(async (key: string) => mockValues.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => { mockValues.set(key, value); }),
  removeItem: jest.fn(async (key: string) => { mockValues.delete(key); }),
  getAllKeys: jest.fn(async () => [...mockValues.keys()]),
  multiRemove: jest.fn(async (keys: string[]) => { keys.forEach((key) => mockValues.delete(key)); }),
};
const response = (data: unknown, status = 200) => ({
  ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(data),
}) as Response;
const sessionFor = (userId: string) => ({ access_token: `token-${userId}`, refresh_token: `refresh-${userId}`,
  expires_at: 9999999999, user: { id: userId, email: `${userId}@example.test`,
    app_metadata: { email_verified_hybrid_at: "2026-09-24T12:00:00.000Z" } } });
const log = (id: string): ScoutingLog => ({ id, classId: `class-${id}`, date: "2026-09-05", mode: "treino",
  serve0: 0, serve1: 0, serve2: 0, receive0: 0, receive1: 0, receive2: 0, set0: 0, set1: 0, set2: 0,
  attackSend0: 0, attackSend1: 0, attackSend2: 0, createdAt: "2026-09-05T12:00:00Z", unit: "" });

async function setup(os: "web" | "android" = "web", database: object = {}) {
  jest.resetModules();
  mockValues.clear(); mockBreadcrumbs.length = 0;
  jest.doMock("@react-native-async-storage/async-storage", () => mockStorage);
  jest.doMock("react-native", () => ({ Platform: { OS: os } }));
  jest.doMock("expo-secure-store", () => ({ getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
  jest.doMock("@sentry/react-native", () => ({ addBreadcrumb: (value: unknown) => mockBreadcrumbs.push(value), setContext: jest.fn() }));
  jest.doMock("../../api/config", () => ({ SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "dummy" }));
  jest.doMock("../sqlite", () => ({ db: database }));
  jest.doMock("../classes", () => ({ getClassById: async () => null }));
  jest.doMock("../training", () => ({ getTrainingPlans: async () => [] }));
  jest.doMock("../training-sessions", () => ({ resolveTrainingPlanForDate: () => null }));
  const auth = jest.requireActual<typeof import("../../auth/session")>("../../auth/session");
  const client = jest.requireActual<typeof import("../client")>("../client");
  const storage = jest.requireActual<typeof import("../pending-write-storage")>("../pending-write-storage");
  const sync = jest.requireActual<typeof import("../nfc-sync")>("../nfc-sync");
  await auth.saveSession(sessionFor("A"));
  mockValues.set("active-org-id", "org-A");
  return { auth, client, storage, sync };
}

afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

test("cache separates users in one organization and removes legacy read keys only", async () => {
  const { auth, client } = await setup();
  mockValues.set("cache_students_v1_org-A", "legacy-private");
  mockValues.set("pending_writes_v1", "durable-draft");
  await client.writeCache("cache_students_v1_org-A", [{ name: "private-A" }]);
  await auth.saveSession(sessionFor("B"));
  await expect(client.readCache("cache_students_v1_org-A")).resolves.toBeNull();
  await client.clearLocalReadCaches();
  expect([...mockValues.keys()].some((key) => key.includes("cache_students"))).toBe(false);
  expect(mockValues.get("pending_writes_v1")).toBe("durable-draft");
});

test("a response started in A is rejected after a workspace switch", async () => {
  const { client } = await setup();
  let resolveResponse!: (value: Response) => void;
  const fetchMock = jest.spyOn(global, "fetch").mockReturnValue(new Promise((resolve) => { resolveResponse = resolve; }));
  const request = client.supabaseGet("/students?organization_id=eq.org-A");
  for (let attempt = 0; attempt < 100 && !fetchMock.mock.calls.length; attempt += 1) await Promise.resolve();
  expect(fetchMock).toHaveBeenCalled();
  await client.clearLocalReadCaches();
  mockValues.set("active-org-id", "org-B");
  resolveResponse(response([{ name: "private-A" }]));
  await expect(request).rejects.toThrow("sessão mudou");
});

test("telemetry excludes response bodies and query parameters", async () => {
  const { client } = await setup();
  jest.spyOn(global, "fetch").mockResolvedValue(response([{ name: "private-name", phone: "private-phone" }]));
  await client.supabaseGet("/students?login_email=eq.private-email");
  const output = JSON.stringify(mockBreadcrumbs);
  expect(output).toContain("GET /students");
  expect(output).not.toMatch(/private-name|private-phone|private-email|response/);
  jest.mocked(global.fetch).mockResolvedValue(response({ code: "23505", message: "private-email", details: "private-phone" }, 409));
  await expect(client.supabaseGet("/students?phone=eq.private-phone")).rejects.toThrow("409 23505");
  expect(JSON.stringify(mockBreadcrumbs)).not.toMatch(/private-name|private-phone|private-email/);
});

test("request timeout has a typed network classification", async () => {
  const { client } = await setup();
  jest.useFakeTimers();
  jest.spyOn(global, "fetch").mockImplementation((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  }));
  const request = client.supabaseRequest("POST", "/attendance_logs", []);
  const rejected = expect(request).rejects.toBeInstanceOf(client.SupabaseRequestTimeoutError);
  await jest.advanceTimersByTimeAsync(20001);
  await rejected;
  expect(client.classifyPendingWriteError(new client.SupabaseRequestTimeoutError())).toBe("network");
});

test("legacy queue is preserved in quarantine without adoption or transmission", async () => {
  const { storage, sync } = await setup();
  mockValues.set("pending_writes_v1", JSON.stringify([{ id: "legacy", kind: "scouting_log", payload: log("1"), createdAt: "2026-09-05" }]));
  const fetchMock = jest.spyOn(global, "fetch");
  await expect(sync.flushPendingWrites()).resolves.toEqual({ flushed: 0, remaining: 0 });
  expect(fetchMock).not.toHaveBeenCalled();
  await expect(storage.getPendingWriteQuarantineSummary()).resolves.toEqual({ missingOrigin: 1 });
  await expect(sync.getPendingWritePayloadById("legacy")).resolves.toBeNull();
  expect(JSON.parse(mockValues.get("pending_writes_v1")!).length).toBe(1);
});

test("queue deduplication preserves another owner's write and the current org filter", async () => {
  const { storage, sync } = await setup();
  const draft = { id: "same-id", kind: "scouting_log" as const, payload: log("1"), createdAt: "2026-09-05" };
  await storage.enqueueWrite({ ...draft, origin: { userId: "A", organizationId: "org-A" } });
  await storage.enqueueWrite({ ...draft, origin: { userId: "B", organizationId: "org-A" } });
  mockValues.set("active-org-id", "org-B");
  const fetchMock = jest.spyOn(global, "fetch");
  await sync.flushPendingWrites();
  expect(fetchMock).not.toHaveBeenCalled();
  expect((await storage.readWriteQueue()).length).toBe(2);
});

test("editing a pending write while it is being sent preserves the newer payload", async () => {
  const { storage, sync } = await setup();
  const draft: PendingWrite = { id: "same-id", kind: "scouting_log", payload: log("1"), createdAt: "2026-09-05",
    origin: { userId: "A", organizationId: "org-A" } };
  await storage.enqueueWrite(draft);
  let release!: (value: Response) => void;
  const fetchMock = jest.spyOn(global, "fetch").mockReturnValue(new Promise((resolve) => { release = resolve; }));
  const flushing = sync.flushPendingWrites();
  for (let attempt = 0; attempt < 100 && !fetchMock.mock.calls.length; attempt += 1) await Promise.resolve();
  expect(fetchMock).toHaveBeenCalled();
  await storage.enqueueWrite({ ...draft, payload: { ...log("1"), serve0: 99 } });
  release(response([]));
  await flushing;
  const queue = await storage.readWriteQueue();
  expect(queue).toHaveLength(1);
  expect((queue[0].payload as ScoutingLog).serve0).toBe(99);
});

test("account switch mid-batch does not transmit the next write with the new token", async () => {
  const { storage, sync, auth } = await setup();
  for (const id of ["1", "2"]) await storage.enqueueWrite({ id, kind: "scouting_log", payload: log(id),
    createdAt: `2026-09-05T12:0${id}:00Z`, origin: { userId: "A", organizationId: "org-A" } });
  let release!: (value: Response) => void;
  const fetchMock = jest.spyOn(global, "fetch").mockReturnValue(new Promise((resolve) => { release = resolve; }));
  const flushing = sync.flushPendingWrites();
  for (let attempt = 0; attempt < 100 && !fetchMock.mock.calls.length; attempt += 1) await Promise.resolve();
  expect(fetchMock).toHaveBeenCalled();
  await auth.saveSession(sessionFor("B"));
  release(response([]));
  await expect(flushing).rejects.toThrow("SYNC_PAUSED_AUTH");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe("Bearer token-A");
  expect(await storage.readWriteQueue()).toHaveLength(2);
  await expect(sync.getPendingWritesCount()).resolves.toBe(0);
});

test("attendance calls only the atomic RPC and retains old data if it fails", async () => {
  await setup();
  const { saveAttendanceRecords } = jest.requireActual<typeof import("../students")>("../students");
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(response({ code: "22023", message: "Invalid records" }, 400));
  const record: AttendanceRecord = { id: "record-1", classId: "class-1", studentId: "student-1", date: "2026-09-05",
    status: "presente", note: "", painScore: 0, createdAt: "2026-09-05T12:00:00Z" };
  await expect(saveAttendanceRecords("class-1", record.date, [record])).rejects.toThrow("400");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toContain("/rpc/replace_attendance_records");
  expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
});

test("an offline attendance save fails when the device cannot persist its queue", async () => {
  const { storage } = await setup();
  const { saveAttendanceRecords } = jest.requireActual<typeof import("../students")>("../students");
  jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
  const writeToDevice = mockStorage.setItem.getMockImplementation()!;
  mockStorage.setItem.mockImplementation(async (key, value) => {
    if (key === "pending_writes_v1") throw new Error("Storage unavailable");
    await writeToDevice(key, value);
  });
  try {
    await expect(saveAttendanceRecords("class-1", "2026-09-05", [])).rejects.toThrow("Storage unavailable");
    expect(await storage.readWriteQueue()).toEqual([]);
  } finally {
    mockStorage.setItem.mockImplementation(writeToDevice);
  }
});

const attendanceClass = "class-1";
const attendanceDay = "2026-10-05";
const attendanceRecord: AttendanceRecord = {
  id: "record-1", classId: attendanceClass, studentId: "student-1", date: attendanceDay,
  status: "presente", note: "", painScore: 0, createdAt: "2026-10-05T12:00:00Z",
};
const attendanceRoster = (url: string) => {
  if (url.includes("/student_class_enrollments?")) return [{ student_id: "student-1" }];
  if (url.includes("/students?") && url.includes("id=in.")) return [{
    id: "student-1", name: "Student One", organization_id: "org-A", phone: "private-phone",
    photo_url: "https://example.test/private-photo",
  }];
  return [];
};
const getAttendanceEditor = () => {
  const { loadEmbeddedAttendance } = jest.requireActual<typeof import("../students")>("../students");
  return () => loadEmbeddedAttendance(attendanceClass, attendanceDay, resolveAttendanceStudentsForDate);
};

test("a new attendance includes an active student after four absent weeks and only requests the selected day", async () => {
  await setup();
  const datesRead: (string | null)[] = [];
  const history = ["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28"].map(date => ({
    id: date, classid: attendanceClass, studentid: "student-1", date, status: "faltou", createdat: date,
  }));
  jest.spyOn(global, "fetch").mockImplementation(async url => {
    const location = new URL(String(url));
    if (!location.pathname.endsWith("/attendance_logs")) return response(attendanceRoster(String(url)));
    const filter = location.searchParams.get("date");
    datesRead.push(filter);
    return response(filter ? history.filter(row => `eq.${row.date}` === filter) : history);
  });
  await expect(getAttendanceEditor()()).resolves.toMatchObject({ students: [{ id: "student-1" }], records: [] });
  expect(datesRead).toEqual([`eq.${attendanceDay}`]);
});

test.each(["photo_url", "membership_status"])("projects only attendance fields on a schema missing %s", async missing => {
  await setup();
  const selects: string[] = [];
  jest.spyOn(global, "fetch").mockImplementation(async url => {
    const location = new URL(String(url));
    if (!location.pathname.endsWith("/students")) return response(attendanceRoster(String(url)));
    expect(location.searchParams.get("organization_id")).toBe("eq.org-A");
    const select = location.searchParams.get("select")!;
    selects.push(select);
    if (select.split(",").includes(missing)) return response({ code: "42703", message: `column students.${missing} does not exist` }, 400);
    return response(location.searchParams.has("id") ? [{ id: "student-1", name: "Student One" }] : []);
  });
  await expect(getAttendanceEditor()()).resolves.toMatchObject({ students: [{ id: "student-1" }] });
  const projection = ["id", "name", "membership_status", "photo_url"];
  const legacy = projection.filter(column => column !== missing).join(",");
  expect(selects).toEqual([projection.join(","), legacy, legacy]);
});

test("the Android launcher resumes only the day explicitly opened by this account in the active organization", async () => {
  const { client, auth } = await setup("android");
  const { forgetAttendanceResumeTarget, getAttendanceResumeTarget, rememberAttendanceResumeTarget } = jest.requireActual<typeof import("../attendance-resume")>("../attendance-resume");
  const origin = { userId: "A", organizationId: "org-A" };
  const first = { classId: attendanceClass, date: attendanceDay, origin };
  const second = { classId: "class-2", date: "2026-10-12", origin };
  await expect(getAttendanceResumeTarget("A")).resolves.toBeNull();
  await rememberAttendanceResumeTarget(first);
  await rememberAttendanceResumeTarget(second);
  await rememberAttendanceResumeTarget({ ...first, date: "2026-02-31" });
  await rememberAttendanceResumeTarget({ ...first, origin: { userId: "B", organizationId: "org-A" } });
  await rememberAttendanceResumeTarget({ ...first, origin: { userId: "A", organizationId: "org-B" } });
  await expect(getAttendanceResumeTarget("A")).resolves.toMatchObject({ classId: second.classId, date: second.date });

  mockValues.set("active-org-id", "org-B");
  await expect(getAttendanceResumeTarget("A")).resolves.toBeNull();
  await forgetAttendanceResumeTarget("A");
  mockValues.set("active-org-id", "org-A");
  await expect(getAttendanceResumeTarget("A")).resolves.toBeNull();
  await rememberAttendanceResumeTarget(first);
  await expect(getAttendanceResumeTarget("A")).resolves.toMatchObject(first);
  await auth.saveSession(sessionFor("B"));
  await expect(getAttendanceResumeTarget("B")).resolves.toBeNull();
  await expect(getAttendanceResumeTarget("A")).resolves.toBeNull();
  await auth.saveSession(null);
  await expect(getAttendanceResumeTarget("A")).resolves.toBeNull();

  // Logout clears authorized reads while durable attendance drafts have their own lifecycle.
  await client.clearLocalReadCaches();
  await auth.saveSession(sessionFor("A"));
  await expect(getAttendanceResumeTarget("A")).resolves.toBeNull();
});

test("a denied secondary enrollment read fails the complete editor", async () => {
  await setup();
  jest.spyOn(global, "fetch").mockImplementation(async url => {
    if (String(url).includes("id=in.")) return response({ message: "permission denied" }, 403);
    return response(attendanceRoster(String(url)));
  });
  await expect(getAttendanceEditor()()).rejects.toThrow();
});

test("the class contact summary includes active secondary enrollments and requests only contact fields", async () => {
  await setup();
  const { getClassContactRoster } = jest.requireActual<typeof import("../students")>("../students");
  jest.spyOn(global, "fetch").mockImplementation(async url => {
    const location = new URL(String(url));
    if (!location.pathname.endsWith("/students")) return response([{ student_id: "extra" }]);
    expect(location.searchParams.get("organization_id")).toBe("eq.org-A");
    expect(location.searchParams.get("select")).toBe("id,name,membership_status,phone,guardian_phone");
    return response(location.searchParams.has("id")
      ? [{ id: "extra", name: "B", guardian_phone: "9999" }]
      : [{ id: "main", name: "A", phone: "8888" }, { id: "old", name: "C", membership_status: "inactive" }]);
  });
  await expect(getClassContactRoster(attendanceClass, "org-A")).resolves.toEqual([
    { phone: "8888", guardianPhone: "" }, { phone: "", guardianPhone: "9999" },
  ]);
});

test("reopens a locally saved attendance from a checked roster when the API is unreachable", async () => {
  const { auth } = await setup();
  const { getCachedAttendanceEditor, saveAttendanceRecords } = jest.requireActual<typeof import("../students")>("../students");
  const open = getAttendanceEditor();
  const fetchMock = jest.spyOn(global, "fetch").mockImplementation(async (url) => response(attendanceRoster(String(url))));
  await expect(open()).resolves.toMatchObject({ students: [{ id: "student-1" }], records: [] });
  await expect(getCachedAttendanceEditor(attendanceClass)).resolves.toMatchObject({
    date: attendanceDay, students: [{ id: "student-1", name: "Student One" }], records: [],
  });

  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(open()).resolves.toMatchObject({ offline: true, students: [{ id: "student-1" }], records: [] });
  await expect(saveAttendanceRecords(attendanceClass, attendanceDay, [attendanceRecord])).resolves.toEqual({ status: "queued" });
  await expect(open()).resolves.toMatchObject({
    students: [{ id: "student-1", name: "Student One" }], records: [attendanceRecord],
  });
  mockValues.set("active-org-id", "org-B");
  await expect(open()).rejects.toThrow("Failed to fetch");
  mockValues.set("active-org-id", "org-A");
  await auth.saveSession(sessionFor("B"));
  await expect(open()).rejects.toThrow("Failed to fetch");
});

test("a queued empty attendance wins over the server, but a 403 prevents reuse of the cached roster", async () => {
  const { storage } = await setup();
  const { saveAttendanceRecords } = jest.requireActual<typeof import("../students")>("../students");
  const open = getAttendanceEditor();
  const dayResponse = [{
    id: attendanceRecord.id, classid: attendanceClass, studentid: attendanceRecord.studentId,
    date: attendanceDay, status: "presente", createdat: attendanceRecord.createdAt,
  }];
  const fetchMock = jest.spyOn(global, "fetch").mockImplementation(async (url) => response(
    String(url).includes("date=eq.") ? dayResponse : attendanceRoster(String(url)),
  ));
  await expect(open()).resolves.toMatchObject({ records: [attendanceRecord] });
  const origin = { userId: "A", organizationId: "org-A" };
  await storage.enqueueWrite({
    id: "pending", kind: "attendance_records", origin,
    payload: { classId: attendanceClass, date: attendanceDay, records: [attendanceRecord] }, createdAt: attendanceRecord.createdAt,
  });
  fetchMock.mockClear();
  await expect(saveAttendanceRecords(attendanceClass, attendanceDay, [], { origin })).resolves.toEqual({ status: "queued" });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await storage.readWriteQueue()).toHaveLength(1);
  await expect(open()).resolves.toMatchObject({ records: [] });

  // A 200 with an empty roster after revocation must hide cached names.
  fetchMock.mockImplementation(async (url) => {
    if (String(url).includes("/attendance_logs?")) throw new TypeError("Failed to fetch");
    return response([]);
  });
  await expect(open()).resolves.toMatchObject({ students: [] });
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(open()).resolves.toMatchObject({ students: [] });

  fetchMock.mockImplementation(async (url) => {
    if (String(url).includes("/attendance_logs?")) return response({}, 403);
    throw new TypeError("Failed to fetch");
  });
  await expect(open()).rejects.toThrow("403");
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(open()).rejects.toThrow("Failed to fetch");
});

test("invalid queued data is durably archived without being reported as synchronized", async () => {
  const { storage, sync, auth } = await setup();
  await storage.enqueueWrite({ id: "invalid", kind: "scouting_log", payload: log("1"), createdAt: "2026-09-05",
    origin: { userId: "A", organizationId: "org-A" } });
  jest.spyOn(global, "fetch").mockResolvedValue(response({ code: "22023" }, 400));
  await expect(sync.flushPendingWrites()).resolves.toEqual({ flushed: 0, remaining: 0 });
  expect(await storage.readWriteQueue()).toHaveLength(0);
  expect(await storage.readArchivedPendingWrites()).toHaveLength(1);
  expect(await sync.listPendingWritesDeadLetter()).toHaveLength(1);
  await auth.saveSession(sessionFor("B"));
  expect(await sync.listPendingWritesDeadLetter()).toHaveLength(0);
});

test("native SQLite migration keeps legacy data and only acknowledges the exact sent version", async () => {
  const { DatabaseSync } = jest.requireActual<typeof import("node:sqlite")>("node:sqlite");
  const connection = new DatabaseSync(":memory:");
  try {
    connection.exec("CREATE TABLE pending_writes (id TEXT PRIMARY KEY, kind TEXT, payload TEXT, createdAt TEXT, retryCount INTEGER DEFAULT 0, lastError TEXT, dedupKey TEXT DEFAULT '')");
    connection.prepare("INSERT INTO pending_writes (id, kind, payload, createdAt) VALUES (?, ?, ?, ?)")
      .run("legacy-native", "scouting_log", JSON.stringify(log("legacy")), "2026-09-01");
    const database = {
      runAsync: async (sql: string, args: (string | number | null)[] = []) => { connection.prepare(sql).run(...args); },
      getAllAsync: async (sql: string, args: (string | number | null)[] = []) => connection.prepare(sql).all(...args),
    };
    const { storage } = await setup("android", database);
    const draft: PendingWrite = { id: "native-write", kind: "scouting_log", payload: log("1"), createdAt: "2026-09-05",
      origin: { userId: "A", organizationId: "org-A" } };
    await storage.enqueueWrite(draft);
    const sent = (await storage.readWriteQueue()).find((item) => item.origin)!;
    await storage.enqueueWrite({ ...draft, payload: { ...log("1"), serve0: 99 } });
    await storage.completePendingWrite(sent);
    const remaining = await storage.readWriteQueue();
    expect(remaining).toHaveLength(2);
    expect(remaining.find((item) => !item.origin)?.id).toBe("legacy-native");
    expect((remaining.find((item) => item.origin)?.payload as ScoutingLog).serve0).toBe(99);
  } finally { connection.close(); }
});
