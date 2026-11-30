import { useMemo, useRef, useState } from "react";
import { FlatList, View, useWindowDimensions } from "react-native";
import { TextInput } from "../../../ui/KeyboardAwareFields";
import type { StudentImportFunctionResult, StudentImportPlannedRow, StudentImportRow } from "../../../api/student-import";
import { Button } from "../../../ui/Button";
import { CompactSelect } from "../../../ui/CompactSelect";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { useAppTheme } from "../../../ui/app-theme";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { resolveResponsiveLayout } from "../../../ui/responsive-layout";
import { DocumentConferenceRow } from "./DocumentConferenceRow";
import { documentFieldLabels, reviewLabels } from "./document-preview-details";

type Group = "update" | "review";
const searchKey = (name: string) => name.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
const rowKey = (row: StudentImportPlannedRow) => String(row.rowNumber);
const percent = (count: number, total: number) => ((total ? count / total : 0) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";

export function StudentDocumentPreview({ result, sourceRowsByNumber, fileName, onReplace }: {
  result: StudentImportFunctionResult;
  sourceRowsByNumber: ReadonlyMap<number, StudentImportRow>;
  fileName: string;
  onReplace: () => void;
}) {
  const { colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const { isMobile, density } = resolveResponsiveLayout(width);
  const scrollSummary = isMobile || height < 720;
  const { updates, review } = useMemo(() => ({
    updates: result.rows.filter((row) => row.action === "update"),
    review: result.rows.filter((row) => row.action === "conflict" || row.action === "error"),
  }), [result.rows]);
  const [group, setGroup] = useState<Group>(updates.length || !review.length ? "update" : "review");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const list = useRef<FlatList<StudentImportPlannedRow>>(null);
  const updateGroup = group === "update";
  const rows = updateGroup ? updates : review;
  const options = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      for (const key of new Set(updateGroup ? row.fields : row.flags)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const labels = updateGroup ? documentFieldLabels : reviewLabels;
    return [
      { value: "", label: updateGroup ? "Todos os campos" : "Todos os motivos" },
      ...Array.from(counts, ([value, count]) => ({ value, label: (labels[value] ?? "Outro") + " (" + count + ")" })),
    ];
  }, [rows, updateGroup]);
  const visible = useMemo(() => {
    const search = searchKey(query);
    return rows.filter((row) => (
      (!filter || (updateGroup ? row.fields : row.flags)?.includes(filter)) &&
      (!search || searchKey(sourceRowsByNumber.get(row.rowNumber)?.name ?? "").includes(search))
    ));
  }, [rows, query, filter, updateGroup, sourceRowsByNumber]);
  const total = result.rows.length;
  const remaining = total - updates.length - review.length;
  const body = { color: colors.text, fontSize: density.bodyFontSize + 1, lineHeight: 18 };
  const meta = { color: colors.muted, fontSize: density.metadataFontSize + 1, lineHeight: 16 };
  const kpis = [
    { label: "Registros analisados", value: total, detail: "Total da planilha", color: colors.text },
    { label: "Prontos para atualizar", value: updates.length, detail: percent(updates.length, total) + " dos registros", color: colors.successText },
    { label: "Precisam de revisão", value: review.length, detail: percent(review.length, total) + " dos registros", color: colors.warningText },
  ];
  const resetDetails = () => {
    setExpanded(null);
    if (!scrollSummary) list.current?.scrollToOffset({ offset: 0, animated: false });
  };
  const header = (
    <View style={{ gap: 9, paddingBottom: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1, borderColor: colors.border, borderRadius: 9 }}>
        <GoAtletaIcon name="document" size={19} color={colors.successText} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ ...body, fontWeight: "700" }}>{fileName}</Text>
          <Text style={meta}>{total} registros · Análise concluída</Text>
        </View>
        <Button label="Trocar arquivo" variant="ghost" onPress={onReplace} />
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {kpis.map((kpi) => (
          <View key={kpi.label} style={{ flex: 1, minWidth: 0, gap: 3, padding: isMobile ? 7 : 11, borderWidth: 1, borderColor: colors.border, borderRadius: 8 }}>
            <Text style={{ ...meta, color: colors.textSecondary }}>{kpi.label}</Text>
            <Text style={{ color: kpi.color, fontSize: isMobile ? 20 : 24, fontWeight: "800" }}>{kpi.value}</Text>
            <Text style={meta}>{kpi.detail}</Text>
          </View>
        ))}
      </View>
      <View style={{ height: 5, flexDirection: "row", borderRadius: 3, overflow: "hidden", backgroundColor: colors.border }}>
        {updates.length > 0 && <View style={{ flex: updates.length, backgroundColor: colors.success }} />}
        {review.length > 0 && <View style={{ flex: review.length, backgroundColor: colors.warning }} />}
        {remaining > 0 && <View style={{ flex: remaining }} />}
      </View>
      {!!result.summary.skip && <Text style={meta}>{result.summary.skip} sem alteração</Text>}
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 16, borderBottomWidth: 1, borderColor: colors.border }}>
        {([{ id: "update", label: "Atualizações", count: updates.length }, { id: "review", label: "Revisão", count: review.length }] as const).map((tab) => (
          <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected: tab.id === group }}
            accessibilityLabel={tab.label + " (" + tab.count + ")"} suppressWebHoverFeedback
            onPress={() => { if (group !== tab.id) { setGroup(tab.id); setFilter(""); resetDetails(); } }}
            style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5, borderBottomWidth: 2, borderBottomColor: group === tab.id ? colors.primary : "transparent" }}>
            <Text style={{ ...body, color: tab.id === group ? colors.text : colors.muted, fontWeight: "700" }}>{tab.label}</Text>
            <Text style={{ ...meta, color: colors.textSecondary, backgroundColor: colors.secondaryBg, paddingHorizontal: 5, borderRadius: 4 }}>{tab.count}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <View style={{ minHeight: 40, flex: 1, minWidth: 125, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 9, backgroundColor: colors.inputBg }}>
          <GoAtletaIcon name="search" color={colors.muted} size={16} />
          <TextInput accessibilityLabel="Buscar atleta" placeholder="Buscar atleta" value={query}
            onChangeText={(value) => { setQuery(value); resetDetails(); }} placeholderTextColor={colors.placeholder}
            style={{ color: colors.text, flex: 1, minWidth: 0, paddingVertical: 6, fontSize: body.fontSize }} />
        </View>
        <View style={{ paddingHorizontal: 8, borderColor: colors.border, borderWidth: 1, borderRadius: 9, minWidth: 145, maxWidth: "100%" }}>
          <CompactSelect label={updateGroup ? "Campo" : "Motivo"} value={filter} options={options}
            onChange={(value) => { setFilter(value); resetDetails(); }} />
        </View>
      </View>
      {(query || filter) ? <Text accessibilityLiveRegion="polite" style={meta}>{visible.length} de {rows.length} registros</Text> : null}
      {!isMobile && <View style={{ flexDirection: "row", paddingHorizontal: 8, paddingVertical: 6, alignItems: "center", gap: 8, borderRadius: 6, backgroundColor: colors.secondaryBg }}>
        <Text style={{ ...meta, flex: 1.4 }}>Atleta / Cadastro</Text>
        <Text style={{ ...meta, flex: 1.25 }}>{updateGroup ? "Campo identificado" : "Motivo da revisão"}</Text>
        <Text style={{ ...meta, flex: 0.72 }}>Status</Text>
        <View style={{ width: 14 }} />
      </View>}
    </View>
  );
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {!scrollSummary && header}
      <FlatList ref={list} style={{ flex: 1, minHeight: 0 }} data={visible} keyExtractor={rowKey}
        ListHeaderComponent={scrollSummary ? header : null} extraData={expanded}
        initialNumToRender={12} maxToRenderPerBatch={14} windowSize={5} keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <DocumentConferenceRow row={item} source={sourceRowsByNumber.get(item.rowNumber)} compact={isMobile}
          expanded={expanded === item.rowNumber} onToggle={() => setExpanded(expanded === item.rowNumber ? null : item.rowNumber)} />}
        ListEmptyComponent={<Text style={{ ...meta, padding: 12 }}>{query || filter ? "Nenhum cadastro corresponde aos filtros." : updateGroup ? "Nenhuma ficha precisa de atualização." : "Nenhuma ficha pendente."}</Text>}
      />
    </View>
  );
}
