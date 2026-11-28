import { classifyAthleteDocument, prepareDocumentRows } from "./documents.ts";

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("Unexpected document classification");
}

Deno.test("identifica RG e CPF, preserva zeros e separa revisão por formato", () => {
  equal(classifyAthleteDocument(" 529.982.247-25 "), "cpf");
  equal(classifyAthleteDocument("012.345.678-90"), "cpf");
  equal(classifyAthleteDocument("1234567890"), "review"); // Could be truncated; no automatic padding.
  equal(classifyAthleteDocument("529.982.247-24"), "review");
  equal(classifyAthleteDocument("111.111.111-11"), "review");
  equal(classifyAthleteDocument("123456789012"), "review");
  equal(classifyAthleteDocument("00.875.634-X"), "rg");
  equal(classifyAthleteDocument(""), "empty");
});

Deno.test("separa o CPF do atleta do responsável e retém conflitos na prévia", async () => {
  const [ok, typed, collision, mismatch, ambiguous, noDoc, numeric] = await prepareDocumentRows([
    { athleteDocument: "52998224725", guardianCpf: "11144477735", sourceRowNumber: 18 },
    { athleteDocument: "00875634X", athleteCpf: "52998224725" },
    { athleteDocument: "52998224725", guardianCpf: "52998224725" },
    { athleteDocument: "52998224725", athleteCpf: "11144477735" },
    { athleteDocument: "52998224724" }, { name: "A" }, { athleteDocument: 52998224725 },
  ], "fixture-key");
  equal([ok.n, ok.flag, ok.cpf, ok.rg], [18, null, "52998224725", null]);
  equal(ok.guardian_hmac?.length, 64);
  equal(ok.guardian_hmac === ok.athlete_as_guardian_hmac, false);
  equal([typed.cpf, typed.rg], ["52998224725", "00875634X"]);
  equal([collision.flag, mismatch.flag, ambiguous.flag, noDoc.flag, numeric.flag],
    ["DOCUMENT_ROLE_CONFLICT", "DOCUMENT_VALUE_CONFLICT", "DOCUMENT_INVALID", "NO_DOCUMENT", "DOCUMENT_INVALID"]);
  equal([collision.cpf, collision.guardian_cpf, collision.guardian_hmac], [null, null, null]);
});
