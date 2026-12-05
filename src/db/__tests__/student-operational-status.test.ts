const mockSupabasePatch = jest.fn();
jest.mock("../student-financial-read", () => ({ readStudentFinancialStatuses: async () => null }));
const mockSupabaseGet = jest.fn();
const mockSupabasePost = jest.fn();
const mockGetSessionUserId = jest.fn();
const mockReadCache = jest.fn();
const mockWriteCache = jest.fn();
const mockIsNetworkError = jest.fn();

jest.mock("@sentry/react-native", () => ({
  captureException: jest.fn(),
  addBreadcrumb: jest.fn(),
}));

jest.mock("../client", () => ({
  CACHE_KEYS: {
    attendanceRecords: "attendance",
    students: "students",
  },
  getActiveOrganizationId: jest.fn(() => Promise.resolve("org-1")),
  getReadCacheGeneration: () => 1,
  getScopedOrganizationId: jest.fn((value: string | null | undefined) =>
    Promise.resolve(value ?? "org-1"),
  ),
  isAuthError: jest.fn(() => false),
  isMissingColumnInSchemaCache: jest.fn(() => false),
  isMissingRelation: jest.fn(() => false),
  isNetworkError: (...args: unknown[]) => mockIsNetworkError(...args),
  readCache: (...args: unknown[]) => mockReadCache(...args),
  supabaseDelete: jest.fn(),
  supabaseGet: (...args: unknown[]) => mockSupabaseGet(...args),
  supabasePatch: (...args: unknown[]) => mockSupabasePatch(...args),
  supabasePost: (...args: unknown[]) => mockSupabasePost(...args),
  writeCache: (...args: unknown[]) => mockWriteCache(...args),
}));

jest.mock("../../auth/session", () => ({
  getSessionUserId: () => mockGetSessionUserId(),
  getSessionIdentity: () => ({ userId: "user-1", generation: 1 }),
  getAccessToken: () => "fixture-token",
  assertSessionIdentity: jest.fn(),
  SessionIdentityChangedError: class extends Error {},
}));

// eslint-disable-next-line import/first -- load the module only after its Jest dependencies are mocked
import { getActiveOrganizationId } from "../client";
// eslint-disable-next-line import/first -- load the module only after its Jest dependencies are mocked
import {
  getStudents,
  inactivateStudents,
  reactivateStudents,
  saveStudent,
  updateStudent,
  updateStudentOperationalStatus,
} from "../students";

const inactiveStudentRow = {
  id: "student-1",
  name: "Aluno Teste",
  organization_id: "org-1",
  classid: "class-1",
  age: 12,
  phone: "",
  login_email: "",
  guardian_name: "",
  guardian_phone: "",
  guardian_relation: "",
  health_issue: false,
  medication_use: false,
  membership_status: "inactive",
  financial_status: "regular",
  inactivated_at: "2026-08-14T12:00:00.000Z",
  inactivated_by: "user-1",
  inactivation_reason: "Mudança de cidade",
  createdat: "2026-01-01T12:00:00.000Z",
};

describe("updateStudentOperationalStatus", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSessionUserId.mockResolvedValue("user-1");
    mockSupabasePatch.mockResolvedValue([inactiveStudentRow]);
    mockSupabaseGet.mockResolvedValue([]);
    mockSupabasePost.mockResolvedValue([]);
    mockReadCache.mockResolvedValue(null);
    mockWriteCache.mockResolvedValue(undefined);
    mockIsNetworkError.mockReturnValue(false);
  });

  it("returns only a status confirmed by Supabase", async () => {
    const updated = await updateStudentOperationalStatus(
      "student-1",
      {
        membershipStatus: "inactive",
        inactivationReason: "Mudança de cidade",
      },
      { organizationId: "org-1" },
    );

    expect(mockSupabasePatch).toHaveBeenCalledWith(
      "/students?id=eq.student-1&organization_id=eq.org-1",
      expect.objectContaining({
        membership_status: "inactive",
        inactivated_by: "user-1",
        inactivation_reason: "Mudança de cidade",
      }),
      { Prefer: "return=representation" },
    );
    expect(updated.membershipStatus).toBe("inactive");
    expect(updated.inactivatedAt).toBe("2026-08-14T12:00:00.000Z");
  });

  it("reactivates the membership within the organization and clears the current inactivation fields", async () => {
    const changes = {
      membership_status: "active",
      inactivated_at: null,
      inactivated_by: null,
      inactivation_reason: null,
    };
    mockSupabasePatch.mockResolvedValue([{ ...inactiveStudentRow, ...changes }]);

    const student = await updateStudentOperationalStatus(
      "student-1",
      { membershipStatus: "active" },
      { organizationId: "org-1" },
    );

    expect(mockSupabasePatch).toHaveBeenCalledWith(
      "/students?id=eq.student-1&organization_id=eq.org-1",
      changes,
      { Prefer: "return=representation" },
    );
    expect(student.membershipStatus).toBe("active");
  });

  it("rejects a successful HTTP response that updated no row", async () => {
    mockSupabasePatch.mockResolvedValue([]);

    await expect(
      updateStudentOperationalStatus(
        "student-1",
        { membershipStatus: "inactive", inactivationReason: "Pausa" },
        { organizationId: "org-1" },
      ),
    ).rejects.toThrow("não foi atualizada");
  });

  it("rejects a response that does not confirm the requested status", async () => {
    mockSupabasePatch.mockResolvedValue([
      { ...inactiveStudentRow, membership_status: "active", inactivated_at: null },
    ]);

    await expect(
      updateStudentOperationalStatus(
        "student-1",
        { membershipStatus: "inactive", inactivationReason: "Pausa" },
        { organizationId: "org-1" },
      ),
    ).rejects.toThrow("não confirmou");
  });

  it("requires a reason before sending an inactivation", async () => {
    await expect(
      updateStudentOperationalStatus(
        "student-1",
        { membershipStatus: "inactive", inactivationReason: "  " },
        { organizationId: "org-1" },
      ),
    ).rejects.toThrow("Informe o motivo da inativação");
    expect(mockSupabasePatch).not.toHaveBeenCalled();
  });

  it("preserves an unknown financial state instead of coercing it to regular", async () => {
    mockSupabasePost.mockResolvedValue([
      {
        student_id: "student-1",
        organization_id: "org-1",
        status: "unknown",
        updated_at: "2026-08-14T12:00:00.000Z",
        updated_by: "user-1",
      },
    ]);
    mockSupabaseGet.mockResolvedValue([
      { ...inactiveStudentRow, financial_status: "unknown" },
    ]);

    await expect(
      updateStudentOperationalStatus(
        "student-1",
        { financialStatus: "unknown" },
        { organizationId: "org-1" },
      ),
    ).resolves.toEqual(expect.objectContaining({ financialStatus: "unknown" }));
    expect(mockSupabasePatch).not.toHaveBeenCalled();
    expect(mockSupabasePost).toHaveBeenCalledWith(
      "/rpc/set_student_financial_status",
      {
        p_org_id: "org-1",
        p_student_id: "student-1",
        p_status: "unknown",
      },
    );
  });
});

describe("inactivateStudents", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSessionUserId.mockResolvedValue("user-1");
  });

  it("inactivates a unique batch with one server-confirmed update", async () => {
    mockSupabasePatch.mockResolvedValue([
      {
        ...inactiveStudentRow,
        inactivation_reason: "Encerramento do vínculo",
      },
      {
        ...inactiveStudentRow,
        id: "student-2",
        name: "Segundo Aluno",
        inactivation_reason: "Encerramento do vínculo",
      },
    ]);

    const updated = await inactivateStudents(
      ["student-1", "student-2", "student-1"],
      "  Encerramento do vínculo  ",
      { organizationId: "org-1" },
    );

    expect(mockSupabasePatch).toHaveBeenCalledTimes(1);
    expect(mockSupabasePatch).toHaveBeenCalledWith(
      "/students?organization_id=eq.org-1&id=in.(student-1,student-2)",
      expect.objectContaining({
        membership_status: "inactive",
        inactivated_by: "user-1",
        inactivation_reason: "Encerramento do vínculo",
      }),
      { Prefer: "return=representation" },
    );
    expect(updated).toHaveLength(2);
    expect(updated.every((student) => student.membershipStatus === "inactive")).toBe(true);
  });

  it("keeps the request unsent when the reason is blank", async () => {
    await expect(
      inactivateStudents(["student-1"], "   ", { organizationId: "org-1" }),
    ).rejects.toThrow("Informe o motivo da inativação");
    expect(mockSupabasePatch).not.toHaveBeenCalled();
  });

  it("rejects a partial server receipt", async () => {
    mockSupabasePatch.mockResolvedValue([inactiveStudentRow]);

    await expect(
      inactivateStudents(
        ["student-1", "student-2"],
        "Pausa solicitada",
        { organizationId: "org-1" },
      ),
    ).rejects.toThrow("não confirmou a inativação de todos");
  });
});

describe("reactivateStudents", () => {
  const active = {
    id: "student-1", organization_id: "org-1", membership_status: "active",
    inactivated_at: null, inactivated_by: null, inactivation_reason: null,
  };
  const scope = { organizationId: "org-1" };
  beforeEach(() => { jest.clearAllMocks(); });

  it("updates only inactive rows in the current organization in a single authenticated write", async () => {
    const secondId = "student,2";
    mockSupabasePatch.mockResolvedValue([active, { ...active, id: secondId }]);
    const result = await reactivateStudents(["student-1", secondId, "student-1"], scope);

    expect(mockSupabasePatch).toHaveBeenCalledTimes(1);
    expect(mockSupabasePatch).toHaveBeenCalledWith(
      "/students?organization_id=eq.org-1&membership_status=eq.inactive&id=in.(%22student-1%22,%22student%2C2%22)&select=id,organization_id,membership_status,inactivated_at,inactivated_by,inactivation_reason",
      { membership_status: "active", inactivated_at: null, inactivated_by: null, inactivation_reason: null },
      { Prefer: "return=representation" },
      { userId: "user-1", generation: 1 },
    );
    expect(result).toEqual([{ id: "student-1" }, { id: secondId }]);
    expect(mockSupabaseGet).not.toHaveBeenCalled();
  });

  it("rejects empty selections and an organization outside the current workspace before sending", async () => {
    await expect(reactivateStudents([], scope)).rejects.toThrow("Selecione os alunos");
    await expect(reactivateStudents(["student-1", " "], scope)).rejects.toThrow("Selecione os alunos");
    await expect(reactivateStudents(["student-1"], { organizationId: "org-2" })).rejects.toThrow("organização");
    expect(mockSupabasePatch).not.toHaveBeenCalled();
  });

  it.each([
    ["partial", [active]],
    ["duplicated", [active, active]],
    ["unselected", [active, { ...active, id: "student-3" }]],
    ["foreign", [active, { ...active, id: "student-2", organization_id: "org-2" }]],
    ["inactive", [active, { ...active, id: "student-2", membership_status: "inactive" }]],
    ["uncleared", [active, { ...active, id: "student-2", inactivation_reason: "Pausa" }]],
  ])("rejects invalid receipts (%s)", async (_label, rows) => {
    mockSupabasePatch.mockResolvedValue(rows);
    await expect(reactivateStudents(["student-1", "student-2"], scope)).rejects.toThrow("não confirmou");
  });

  it("discards a completed write after the active organization changes", async () => {
    const getOrganization = jest.mocked(getActiveOrganizationId);
    mockSupabasePatch.mockImplementationOnce(async () => {
      getOrganization.mockResolvedValue("org-2");
      return [active];
    });
    try {
      await expect(reactivateStudents(["student-1"], scope)).rejects.toThrow();
      expect(mockWriteCache).not.toHaveBeenCalled();
    } finally {
      getOrganization.mockResolvedValue("org-1");
    }
  });
});

describe("student financial hydration", () => {
  const baseline = {
    id: "student-1",
    name: "Aluno Teste",
    organizationId: "org-1",
    classId: "class-1",
    age: 12,
    phone: "",
    loginEmail: "",
    guardianName: "",
    guardianPhone: "",
    guardianRelation: "",
    birthDate: "",
    healthIssue: false,
    healthIssueNotes: "",
    medicationUse: true,
    medicationNotes: "Observação fictícia",
    healthObservations: "",
    positionPrimary: "indefinido",
    positionSecondary: "indefinido",
    athleteObjective: "base",
    learningStyle: "misto",
    createdAt: "2026-01-01T12:00:00.000Z",
  } as const;

  beforeEach(() => {
    jest.clearAllMocks();
    mockReadCache.mockResolvedValue(null);
    mockWriteCache.mockResolvedValue(undefined);
    mockIsNetworkError.mockReturnValue(false);
  });

  it("sends only the health groups that changed in a scoped profile edit", async () => {
    await updateStudent({ ...baseline, name: "Nome atualizado" }, baseline);
    const [path, namePatch] = mockSupabasePatch.mock.calls[0];
    expect(path).toBe("/students?id=eq.student-1&organization_id=eq.org-1");
    expect(namePatch.name).toBe("Nome atualizado");
    expect(Object.keys(namePatch).filter((key) => /^(health|medication)_/.test(key))).toEqual([]);

    await updateStudent({ ...baseline, medicationUse: false }, baseline);
    const [, healthPatch] = mockSupabasePatch.mock.calls[1];
    expect(healthPatch).toMatchObject({ medication_use: false, medication_notes: null });
    expect(healthPatch).not.toHaveProperty("health_issue");
  });

  it.each([
    { label: "returns no row", rows: [], confirmed: false, fallback: false },
    { label: "returns the edited student ID", rows: [{ id: baseline.id }], confirmed: true, fallback: false },
    { label: "returns no row after the schema fallback", rows: [], confirmed: false, fallback: true },
  ])("requires a row from the scoped profile edit when it $label", async ({ rows, confirmed, fallback }) => {
    if (fallback) {
      const client = jest.requireMock<typeof import("../client")>("../client");
      jest.mocked(client.isMissingColumnInSchemaCache).mockReturnValueOnce(true);
      mockSupabasePatch.mockRejectedValueOnce(new Error("college_course missing"));
    }
    mockSupabasePatch.mockResolvedValueOnce(rows);

    const save = updateStudent({ ...baseline, genderIdentity: "Mulher" }, baseline, { requireWriteConfirmation: true });
    if (confirmed) {
      await expect(save).resolves.toBeUndefined();
    } else {
      await expect(save).rejects.toThrow("A coordenação pode atualizar esses dados.");
      expect(mockWriteCache).not.toHaveBeenCalled();
    }

    expect(mockSupabasePatch).toHaveBeenLastCalledWith(
      "/students?id=eq.student-1&organization_id=eq.org-1&select=id",
      expect.objectContaining({ gender_identity: "Mulher" }),
      { Prefer: "return=representation" },
      expect.objectContaining({ userId: "user-1" }),
    );
    if (fallback) expect(mockSupabasePatch.mock.calls[1][1]).not.toHaveProperty("college_course");
  });

  it("omits CPF and gender already confirmed by the personal profile write", async () => {
    mockSupabasePatch.mockResolvedValueOnce([{ id: baseline.id }]);

    await updateStudent(
      { ...baseline, cpfMasked: null, genderIdentity: "Mulher", rg: "123456" },
      baseline,
      { requireWriteConfirmation: true, preserveCpfAndGender: true },
    );

    const payload = mockSupabasePatch.mock.calls[0][1];
    expect(payload).toHaveProperty("rg", "123456");
    expect(payload).not.toHaveProperty("cpf_input");
    expect(payload).not.toHaveProperty("gender_identity");
  });

  it("creates every athlete with a protected initial status of unknown", async () => {
    mockSupabasePost.mockResolvedValue(undefined);

    await saveStudent({
      id: "student-new",
      name: "Novo Aluno",
      organizationId: "org-1",
      classId: "class-1",
      age: 12,
      phone: "",
      loginEmail: "",
      guardianName: "",
      guardianPhone: "",
      guardianRelation: "",
      birthDate: "",
      healthIssue: false,
      healthIssueNotes: "",
      medicationUse: false,
      medicationNotes: "",
      healthObservations: "",
      positionPrimary: "indefinido",
      positionSecondary: "indefinido",
      athleteObjective: "base",
      learningStyle: "misto",
      membershipStatus: "active",
      financialStatus: "delinquent",
      createdAt: "2026-08-25T12:00:00.000Z",
    });

    expect(mockSupabasePost).toHaveBeenCalledWith(
      "/students",
      [expect.objectContaining({ financial_status: "unknown" })],
    );
  });

  it("hydrates an authorized status without writing it to the shared cache", async () => {
    mockSupabaseGet.mockImplementation((path: string) => {
      if (path.startsWith("/student_financial_statuses")) {
        return Promise.resolve([
          { student_id: "student-1", status: "delinquent" },
        ]);
      }
      return Promise.resolve([
        ...(!new URL(path, "https://example.test").searchParams.has("or")
          ? [{ ...inactiveStudentRow, financial_status: "regular" }]
          : []),
      ]);
    });

    const students = await getStudents({ organizationId: "org-1" });

    expect(students[0]?.financialStatus).toBe("delinquent");
    expect(mockWriteCache).toHaveBeenCalledWith(
      "students_org-1",
      [expect.objectContaining({ financialStatus: "unknown" })],
    );
  });

  it("never falls back to the sensitive legacy column when RLS returns no row", async () => {
    mockSupabaseGet.mockImplementation((path: string) => {
      if (path.startsWith("/student_financial_statuses")) {
        return Promise.resolve([]);
      }
      return Promise.resolve([
        ...(!new URL(path, "https://example.test").searchParams.has("or")
          ? [{ ...inactiveStudentRow, financial_status: "delinquent" }]
          : []),
      ]);
    });

    const students = await getStudents({ organizationId: "org-1" });

    expect(students[0]?.financialStatus).toBe("unknown");
  });

  it("sanitizes financial values left by an older app in the offline cache", async () => {
    mockSupabaseGet.mockRejectedValue(new Error("offline"));
    mockIsNetworkError.mockReturnValue(true);
    mockReadCache.mockResolvedValue([
      {
        id: "student-1",
        name: "Aluno Teste",
        organizationId: "org-1",
        classId: "class-1",
        age: 12,
        phone: "",
        loginEmail: "",
        guardianName: "",
        guardianPhone: "",
        guardianRelation: "",
        birthDate: "",
        membershipStatus: "active",
        financialStatus: "delinquent",
        createdAt: "2026-01-01T12:00:00.000Z",
      },
    ]);

    const students = await getStudents({ organizationId: "org-1" });

    expect(students[0]?.financialStatus).toBe("unknown");
    expect(mockWriteCache).toHaveBeenCalledWith(
      "students_org-1",
      [expect.objectContaining({ financialStatus: "unknown" })],
    );
  });
});
