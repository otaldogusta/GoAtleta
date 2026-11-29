import { View } from "react-native";
import type { StudentImportPlannedRow, StudentImportRow } from "../../../api/student-import";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { useAppTheme } from "../../../ui/app-theme";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { documentReviewReasons, proposedChanges, reviewLabels } from "./document-preview-details";

export function DocumentConferenceRow({ row, source, expanded, compact, onToggle }: {
  row: StudentImportPlannedRow; source?: StudentImportRow; expanded: boolean; compact: boolean; onToggle: () => void;
}) {
  const { colors } = useAppTheme();
  const update = row.action === "update";
  const changes = update ? proposedChanges(row, source) : [];
  const title = source?.name || "Atleta sem nome informado";
  const statusColor = update ? colors.successText : colors.warningText;
  const labels = update ? changes.map((change) => change.label) : row.flags.map((flag) => reviewLabels[flag] ?? "Conferência manual");
  const status = update ? "Identificado" : "Pendente";
  const text = { color: colors.text, fontSize: 13, lineHeight: 18 };
  const muted = { color: colors.muted, fontSize: 12, lineHeight: 16 };
  const detail = labels.join(" · ") || (update ? "Campo não detalhado" : "Motivo não detalhado");
  return (
    <View style={{ borderBottomWidth: 1, borderColor: colors.borderSubtle }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Conferir ${title}, registro ${row.rowNumber}`}
        accessibilityState={{ expanded }} disableWebPressScale onPress={onToggle}
        style={{ minHeight: 55, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 6 }}>
        <View style={{ flex: 1.4, gap: 2, minWidth: 0 }}>
          <Text style={{ ...text, fontWeight: "700" }}>{title}</Text>
          <Text style={muted}>Registro {row.rowNumber}{compact ? ` · ${detail}` : ""}</Text>
        </View>
        {!compact && <Text style={{ ...text, flex: 1.25 }}>{detail}</Text>}
        <View style={{ flex: compact ? undefined : 0.72, flexDirection: "row", alignItems: "center", gap: 4 }}>
          <GoAtletaIcon name={update ? "success" : "time"} color={statusColor} size={14} />
          <Text style={{ ...muted, color: statusColor }}>{status}</Text>
        </View>
        <GoAtletaIcon name={expanded ? "chevronUp" : "chevronDown"} size={14} color={colors.muted} />
      </Pressable>
      {expanded && (
        <View style={{ backgroundColor: colors.surfaceElevated, padding: 12, borderRadius: 8, gap: 8, marginBottom: 8 }}>
          <Text style={{ ...text, fontWeight: "700" }}>{update ? "Alteração proposta" : "Motivo da revisão"}</Text>
          {update ? <>
            {changes.map((change) => (
              <View key={change.label} style={{ gap: 4 }}>
                <Text style={{ ...muted, color: colors.text }}>{change.label}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 96 }}><Text style={muted}>Cadastro atual</Text><Text style={text}>{change.before}</Text></View>
                  <View style={{ flex: 1, minWidth: 96 }}><Text style={muted}>Após atualização</Text><Text style={{ ...text, color: statusColor }}>{change.after}</Text></View>
                </View>
              </View>
            ))}
            {!changes.length && <Text style={muted}>A prévia não detalhou os campos desta ficha.</Text>}
            <View style={{ paddingTop: 7, borderTopWidth: 1, borderColor: colors.borderSubtle, gap: 2 }}>
              <Text style={{ ...muted, fontWeight: "700" }}>Motivo da correspondência</Text>
              <Text style={text}>{row.matchedBy === "document_identity"
                ? "O cruzamento identificou uma única ficha e confirmou o nome do atleta." +
                  (row.fields?.includes("guardian") ? " O nome do responsável também confere com o cadastro." : "")
                : "A prévia não detalhou o critério de identificação."}</Text>
            </View>
          </> : <>
            {row.flags.length ? row.flags.map((flag) => <Text key={flag} style={text}>{documentReviewReasons[flag] ?? "Confira os dados desta ficha na planilha de origem."}</Text>)
              : <Text style={text}>A prévia não detalhou o motivo. Confira a ficha de origem.</Text>}
            <Text style={muted}>Esta ficha fica pendente. Após corrigir a planilha ou o cadastro, gere uma nova prévia.</Text>
          </>}
        </View>
      )}
    </View>
  );
}
