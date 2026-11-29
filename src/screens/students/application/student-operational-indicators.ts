import type { OrganizationInvoice } from "../../../api/finance";
import { buildAttendanceFrequencyByClass, type FrequencyRecord } from "./class-attendance-frequency";
import { getInvoiceOutstandingCents } from "../../../finance/application/finance-format";

export type StudentOperationalIndicatorTone =
  "success" | "warning" | "danger" | "neutral";

export type StudentOperationalIndicator = {
  label: string;
  detail: string;
  tone: StudentOperationalIndicatorTone;
};

export type StudentFinanceSummary = {
  outstandingCents: number;
  overdueCents: number;
  nextDueDate: string | null;
  latestInvoice: OrganizationInvoice | null;
  lastPaidAt: string | null;
};


const ACTIONABLE_INVOICE_STATUSES = new Set([
  "open",
  "awaiting_payment",
  "partially_paid",
  "overdue",
  "disputed",
]);

const parseLocalDate = (value: string) => {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T12:00:00`
    : value;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const startOfLocalDay = (value: Date) =>
  new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12);

const pluralize = (count: number, singular: string, plural: string) =>
  `${count} ${count === 1 ? singular : plural}`;

const isInvoiceOverdue = (invoice: OrganizationInvoice, today: Date) => {
  if (invoice.status === "overdue" || invoice.status === "disputed") return true;
  const dueDate = parseLocalDate(invoice.dueDate);
  return Boolean(dueDate && dueDate < today);
};

export const deriveStudentFinanceSummary = (
  invoices: OrganizationInvoice[],
  now = new Date(),
): StudentFinanceSummary => {
  const today = startOfLocalDay(now);
  let outstandingCents = 0;
  let overdueCents = 0;
  let nextDueDate: string | null = null;
  let latestInvoice: OrganizationInvoice | null = null;
  let lastPaidAt: string | null = null;

  for (const invoice of invoices) {
    if (!latestInvoice || invoice.createdAt > latestInvoice.createdAt) {
      latestInvoice = invoice;
    }
    if (invoice.status === "paid" && invoice.paidAt && parseLocalDate(invoice.paidAt)) {
      if (!lastPaidAt || new Date(invoice.paidAt) > new Date(lastPaidAt)) {
        lastPaidAt = invoice.paidAt;
      }
    }
    const outstanding = getInvoiceOutstandingCents(invoice.amountCents, invoice.paidCents);
    if (!ACTIONABLE_INVOICE_STATUSES.has(invoice.status) || outstanding === 0) continue;
    outstandingCents += outstanding;
    if (isInvoiceOverdue(invoice, today)) {
      overdueCents += outstanding;
    } else if (parseLocalDate(invoice.dueDate) && (!nextDueDate || invoice.dueDate < nextDueDate)) {
      nextDueDate = invoice.dueDate;
    }
  }

  return { outstandingCents, overdueCents, nextDueDate, latestInvoice, lastPaidAt };
};

export const deriveStudentFinanceIndicator = (
  invoices: OrganizationInvoice[],
  now = new Date(),
): StudentOperationalIndicator => {
  const today = startOfLocalDay(now);
  const actionable = invoices.filter(
    (invoice) =>
      ACTIONABLE_INVOICE_STATUSES.has(invoice.status) &&
      getInvoiceOutstandingCents(invoice.amountCents, invoice.paidCents) > 0,
  );
  const overdue = actionable.filter((invoice) => isInvoiceOverdue(invoice, today));

  if (overdue.length > 0) {
    return {
      label: "Em atraso",
      detail: pluralize(
        overdue.length,
        "cobrança vencida",
        "cobranças vencidas",
      ),
      tone: "danger",
    };
  }

  const partiallyPaid = actionable.filter(
    (invoice) => invoice.status === "partially_paid" || invoice.paidCents > 0,
  );
  if (partiallyPaid.length > 0) {
    return {
      label: "Pagamento parcial",
      detail: pluralize(
        partiallyPaid.length,
        "cobrança com saldo",
        "cobranças com saldo",
      ),
      tone: "warning",
    };
  }

  if (actionable.length > 0) {
    return {
      label: "Em aberto",
      detail: pluralize(
        actionable.length,
        "cobrança aguardando pagamento",
        "cobranças aguardando pagamento",
      ),
      tone: "warning",
    };
  }

  if (invoices.some((invoice) => invoice.status === "paid")) {
    return {
      label: "Em dia",
      detail: "Nenhuma cobrança pendente",
      tone: "success",
    };
  }

  return {
    label: "Sem cobrança",
    detail: "Nenhuma mensalidade encontrada",
    tone: "neutral",
  };
};

export const deriveStudentAttendanceIndicator = (
  records: readonly FrequencyRecord[],
  now = new Date(),
  classNames?: ReadonlyMap<string, { name: string }>,
  activeClassIds?: ReadonlySet<string>,
): StudentOperationalIndicator => {
  if (activeClassIds?.size === 0) {
    return { label: "Sem matrícula ativa", detail: "Sem turma ativa para acompanhamento", tone: "neutral" };
  }
  const currentRecords = activeClassIds ? records.filter(record => activeClassIds.has(record.classId)) : records;
  const summaries = buildAttendanceFrequencyByClass(currentRecords, now);
  const frequencies = [...summaries].flatMap(([classId, students]) =>
    [...students.values()].map(frequency => ({ classId, frequency })),
  );
  const alerts = frequencies.filter(({ frequency }) => frequency.group === "follow_up")
    .sort((a, b) => b.frequency.consecutiveAbsences - a.frequency.consecutiveAbsences);
  const relevant = alerts.length > 0 ? alerts : frequencies;
  const first = relevant[0]?.frequency;
  if (!first) return { label: "Sem chamada", detail: "Sem chamada nos últimos 30 dias", tone: "neutral" };

  const detail = relevant.map(({ classId, frequency }) => {
    const name = classNames?.get(classId)?.name;
    return name ? `${name} · ${frequency.detail}` : frequency.detail;
  }).join("\n");
  if (alerts.length) {
    return { label: "Acompanhar faltas", detail, tone: first.consecutiveAbsences >= 3 ? "danger" : "warning" };
  }
  return { label: "Com presença", detail, tone: "success" };
};

export const LOADING_FINANCE_INDICATOR: StudentOperationalIndicator = {
  label: "Verificando",
  detail: "Consultando cobranças",
  tone: "neutral",
};

export const LOADING_ATTENDANCE_INDICATOR: StudentOperationalIndicator = {
  label: "Verificando",
  detail: "Consultando frequência",
  tone: "neutral",
};

export const UNAVAILABLE_FINANCE_INDICATOR: StudentOperationalIndicator = {
  label: "Indisponível",
  detail: "Não foi possível consultar as cobranças",
  tone: "neutral",
};

export const UNAVAILABLE_ATTENDANCE_INDICATOR: StudentOperationalIndicator = {
  label: "Indisponível",
  detail: "Não foi possível consultar a frequência",
  tone: "neutral",
};
