import { normalizeUnitKey } from "./unit-key";

const UNIT_CANONICAL: Record<string, string> = {
  "rede esperanca": "Rede Esperan\u00E7a",
  "pinhais": "Pinhais",
  "rede esportes pinhais": "Pinhais",
  "rede esportes pinhas": "Pinhais",
};

export const canonicalizeUnitLabel = (value: string | null) => {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const key = normalizeUnitKey(trimmed);
  return UNIT_CANONICAL[key] ?? trimmed;
};
