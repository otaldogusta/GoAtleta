type Student = { id: string; name: string; classid: string | null; membership_status: string | null };
type Enrollment = { student_id: string; class_id: string; status: string };
type Class = { id: string; name: string };

const normalize = (text: string) => text.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function parseStudentHistoryQuestion(message: string) {
  const text = message.trim().replace(/[?!.]+$/, "").trim();
  const match = text.match(/(?:\btrajet[óo]ria|\bhist[óo]rico (?:das?|de) turmas|\bturmas anteriores) d[oea] (.+)$/iu)
    ?? text.match(/\bhist[óo]rico d[oa] (?:alun[oa]|atleta) (.+)$/iu)
    ?? text.match(/(?:por|em) quais turmas (?:[oa] )?(.+?) (?:já )?(?:passou|treinou|estudou)$/iu);
  if (!match) return null;
  const [rawName, currentClass] = match[1].split(/,?\s+(?:da|na) turma\s+/iu);
  const name = rawName.replace(/^(?:alun[oa]|atleta)\s+/iu, "").trim();
  if (!/^[\p{L}][\p{L}\p{M} '\u2019-]{0,99}$/u.test(name)) return null;
  return { name, currentClass: currentClass?.trim() };
}

export async function resolveStudentClassHistory(
  supabase: any, organizationId: string, request: { name: string; currentClass?: string },
) {
  // The caller's JWT/RLS determines which people, enrollments and class labels are visible.
  const { data, error } = await supabase.from("students").select("id,name,classid,membership_status")
    .eq("organization_id", organizationId).ilike("name", request.name + "%").limit(11);
  if (error) throw error;
  const ambiguous = "Encontrei mais de um cadastro possível. Informe o nome completo e a turma atual, por exemplo “trajetória de Ana Silva da turma Sub 15”.";
  if (data.length >= 11) return ambiguous;
  const prefix = normalize(request.name);
  const students = (data as Student[]).filter(student =>
    normalize(student.name) === prefix || normalize(student.name).startsWith(prefix + " "));
  if (!students.length) return "Nenhum atleta com esse nome foi encontrado nas turmas acessíveis.";
  const { data: rows, error: enrollmentError } = await supabase.from("student_class_enrollments")
    .select("student_id,class_id,status").eq("organization_id", organizationId).in("student_id", students.map(s => s.id));
  if (enrollmentError) throw enrollmentError;
  const enrollments = rows as Enrollment[];
  const ids = new Set(enrollments.map(row => row.class_id));
  for (const student of students) if (student.classid) ids.add(student.classid);
  const classes = new Map<string, string>();
  if (ids.size) {
    const { data: labels, error: classError } = await supabase.from("classes").select("id,name")
      .eq("organization_id", organizationId).in("id", [...ids]);
    if (classError) throw classError;
    for (const row of labels as Class[]) classes.set(row.id, row.name);
  }
  const histories = students.map(student => {
    const active = new Set<string>();
    const previous = new Set<string>();
    const links = enrollments.filter(e => e.student_id === student.id);
    for (const row of links) {
      if (row.status === "active" && student.membership_status !== "inactive") active.add(row.class_id);
      if (row.status === "inactive") previous.add(row.class_id);
    }
    if (student.classid && student.membership_status !== "inactive" && !previous.has(student.classid)) active.add(student.classid);
    const names = (ids: Set<string>) => [...ids].map(id => classes.get(id))
      .filter((name): name is string => !!name).sort((a, b) => a.localeCompare(b, "pt-BR"));
    const archivedWithoutLinks = student.membership_status === "inactive" && !student.classid && !links.length;
    return { name: student.name, archivedWithoutLinks, active: names(active), previous: names(previous) };
  }).filter(history => {
    const className = request.currentClass;
    if (className) return history.active.some(name => normalize(name) === normalize(className));
    return students.length === 1 || !history.archivedWithoutLinks;
  });
  if (!histories.length && !request.currentClass) return "Nenhuma matrícula visível para os cadastros encontrados.";
  if (!histories.length) return "Nenhum atleta com esse nome e turma atual foi encontrado nas turmas acessíveis.";
  if (histories.length > 1) return ambiguous;
  const history = histories[0];
  return [history.name, "Turmas atuais: " + (history.active.join(", ") || "nenhuma matrícula ativa visível"),
    "Turmas anteriores: " + (history.previous.join(", ") || "nenhuma matrícula anterior visível")].join("\n");
}
