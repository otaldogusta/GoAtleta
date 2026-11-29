import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, corsPreflight } from "../_shared/cors.ts";
import { getBearerToken } from "../_shared/middlewares/auth.ts";
import { computeGuardianCpfHmac } from "../students-import/engine/normalize.ts";
import { isValidDocumentCpf } from "../students-import/engine/documents.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return corsPreflight(request);
  const json = (status: number, body: unknown) => Response.json(body, {
    status, headers: { ...buildCorsHeaders(request), "Cache-Control": "no-store" },
  });
  const invalid = () => json(400, { code: "22023", error: "Confira o nome completo e o CPF." });
  const denied = () => json(403, { code: "42501", error: "Sem permissão para este cadastro." });
  const unavailable = () => json(500, { code: "INTERNAL_ERROR", error: "Não foi possível salvar o responsável." });
  if (request.method !== "POST") return json(405, { error: "Método inválido." });
  const token = getBearerToken(request);
  if (!token) return denied();
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secret = Deno.env.get("STUDENT_IMPORT_HMAC_SECRET")?.trim();
  if (!url || !key || !secret) return unavailable();
  try {
    const service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await service.auth.getUser(token);
    if (authError || !user) return denied();
    const row = await request.json().catch(() => null);
    if (typeof row?.organizationId !== "string" || typeof row.studentId !== "string"
        || !row.studentId.trim() || typeof row.name !== "string" || typeof row.cpf !== "string") return invalid();
    const name = row.name.trim().replace(/\s+/g, " ");
    const cpf = row.cpf.trim().replace(/[.-]/g, "");
    if (name.length > 160 || !name.includes(" ") || !isValidDocumentCpf(cpf)) return invalid();
    if (row.athleteName !== undefined || row.birthDate !== undefined) {
      if (typeof row.athleteName !== "string" || !row.athleteName.trim() ||
          typeof row.birthDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.birthDate)) return invalid();
    }
    const { data, error } = await service.rpc("add_student_additional_guardian", {
      p_organization_id: row.organizationId, p_student_id: row.studentId, p_actor: user.id,
      p_name: name, p_cpf: cpf, p_guardian_hmac: await computeGuardianCpfHmac(cpf, secret),
      p_athlete_name: row.athleteName ?? null, p_birth_date: row.birthDate ?? null,
    });
    if (!error) return json(200, data);
    if (error.code === "23505") return json(409, { code: "23505", error: "Confira o titular. O nome ou CPF já consta nesta ficha." });
    if (error.code === "40001") return json(409, { code: "40001", error: "Confira o nome e o nascimento do atleta na ficha." });
    if (error.code === "42501") return denied();
    if (["22023", "22008", "22007", "22P02"].includes(error.code)) return invalid();
    return unavailable();
  } catch {
    return unavailable();
  }
});
