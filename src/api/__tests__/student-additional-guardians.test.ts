import { addAdditionalGuardian, GuardianAccessDenied, GuardianAlreadyRegistered, listAdditionalGuardians } from "../student-additional-guardians";
import { getValidAccessToken } from "../../auth/session";
import { getActiveOrganizationId } from "../../db/client";
import { supabaseRestRequest } from "../rest";

jest.mock("../../auth/session", () => ({ getValidAccessToken: jest.fn() }));
jest.mock("../../db/client", () => ({ getActiveOrganizationId: jest.fn() }));
jest.mock("../config", () => ({ SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "public" }));
jest.mock("../rest", () => ({ supabaseRestRequest: jest.fn() }));

const scope = { organizationId: "org", studentId: "athlete" };
const guard = jest.fn();
const guardian = { id: "g", name: "Familiar Teste", cpf_last4: "4725" };
const fetchMock = jest.fn();
const originalFetch = global.fetch;
beforeEach(() => {
  jest.resetAllMocks();
  global.fetch = fetchMock;
  jest.mocked(getActiveOrganizationId).mockResolvedValue("org");
  jest.mocked(getValidAccessToken).mockResolvedValue("test-token");
});
afterAll(() => { global.fetch = originalFetch; });

it("lists in scope and accepts only the masked projection", async () => {
  jest.mocked(supabaseRestRequest).mockResolvedValueOnce([guardian]).mockResolvedValueOnce([{ ...guardian, cpf_last4: "52998224725" }]);
  await expect(listAdditionalGuardians(scope, guard)).resolves.toEqual([{ id: "g", name: "Familiar Teste", cpfSuffix: "4725" }]);
  expect(supabaseRestRequest).toHaveBeenCalledWith("/rpc/list_student_additional_guardians", {
    method: "POST", body: { p_organization_id: "org", p_student_id: "athlete" }, assertContextCurrent: guard,
  });
  await expect(listAdditionalGuardians(scope, guard)).rejects.toThrow();
});

it("writes to the additional guardian Edge scoped to the open athlete", async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => guardian });
  await expect(addAdditionalGuardian(scope, guardian.name, "529.982.247-25", guard)).resolves.toEqual({
    id: guardian.id, name: guardian.name, cpfSuffix: "4725",
  });
  const [url, payload] = fetchMock.mock.calls[0];
  expect(url).toBe("https://example.test/functions/v1/student-additional-guardian");
  expect(JSON.parse(payload.body)).toEqual({ ...scope, cpf: "52998224725", name: guardian.name });
  expect(supabaseRestRequest).not.toHaveBeenCalled();
});

it("rejects invalid documents and a changed org before sending and distinguishes write conflicts", async () => {
  await expect(addAdditionalGuardian(scope, guardian.name, "123", guard)).rejects.toThrow();
  jest.mocked(getActiveOrganizationId).mockResolvedValueOnce("other");
  await expect(addAdditionalGuardian(scope, guardian.name, "52998224725", guard)).rejects.toBeInstanceOf(GuardianAccessDenied);
  expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ code: "23505" }) });
  await expect(addAdditionalGuardian(scope, guardian.name, "52998224725", guard)).rejects.toBeInstanceOf(GuardianAlreadyRegistered);
});
