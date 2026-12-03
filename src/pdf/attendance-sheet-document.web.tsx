import { Document, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer/lib/react-pdf.browser";

import { attendanceSheetGrid, attendanceSheetQrBox } from "../core/attendance-sheet";
import { attendanceFontFamily } from "./attendance-font.web";
import type { AttendanceSheetPdfOptions, ClassRosterPdfData } from "./templates/class-roster";
import { attendanceSheetFooterNote, buildAttendanceSheet } from "./templates/attendance-sheet";

const styles = StyleSheet.create({
  page: { paddingTop: attendanceSheetQrBox.y, paddingHorizontal: attendanceSheetGrid.left, paddingBottom: 12, fontFamily: attendanceFontFamily, fontSize: 8 },
  header: { height: attendanceSheetGrid.top - attendanceSheetQrBox.y, alignItems: "center", paddingTop: 8, color: "#142439" },
  brand: { fontSize: 17, fontWeight: 700 },
  title: { fontSize: 14, fontWeight: 700, maxWidth: "75%", maxLines: 1, textOverflow: "ellipsis", marginTop: 8, marginBottom: 6 },
  meta: { flexDirection: "row", gap: 19, textAlign: "center", height: 12, maxWidth: "75%" },
  metaItem: { flexShrink: 1, maxLines: 1, textOverflow: "ellipsis" },
  month: { flexShrink: 0 },
  pageLabel: { marginTop: 5 },
  qr: { position: "absolute", left: attendanceSheetQrBox.x - attendanceSheetGrid.left, top: 0, width: attendanceSheetQrBox.size },
  table: { borderTopWidth: 0.85, borderLeftWidth: 0.85, borderColor: "#000" },
  row: { flexDirection: "row", height: attendanceSheetGrid.rowHeight },
  tableHeader: { backgroundColor: "#edf1f5", fontWeight: 700 },
  cell: { borderRightWidth: 0.85, borderBottomWidth: 0.85, borderColor: "#000", paddingTop: 2, maxLines: 1, textOverflow: "ellipsis", textAlign: "center" },
  name: { textAlign: "left", paddingHorizontal: 4 },
  footer: { marginTop: 18, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", fontSize: 7 },
  signature: { borderTopWidth: 0.55, borderColor: "#000", width: 232, paddingTop: 3, textAlign: "center" },
});

export function AttendanceSheetDocument({ data, options }: { data: ClassRosterPdfData; options: AttendanceSheetPdfOptions }) {
  const sheet = buildAttendanceSheet(data, options);
  const cellStyle = (index: number) => [
    styles.cell,
    ...(index === 1 ? [styles.name] : []),
    { width: `${sheet.columns[index].width}%` },
  ];

  return (
    <Document title={sheet.title} author="Go Atleta">
      {sheet.pages.map(({ rows, registrationMarks, label }, pageIndex) => (
        <Page key={pageIndex} size="A4" orientation="landscape" style={styles.page}>
          {registrationMarks.map(({ x, y, size, fill }) => (
            <View key={`${x}-${y}-${size}`} style={{ position: "absolute", left: x, top: y, width: size, height: size, backgroundColor: fill }} />
          ))}
          <View style={styles.header}>
            <Text style={styles.brand}>Go Atleta</Text>
            <Text style={styles.title}>{sheet.title}</Text>
            <View style={styles.meta}>
              <Text style={styles.metaItem}>{sheet.classLabel}</Text>
              <Text style={styles.month}>{sheet.monthLabel}</Text>
            </View>
            <View style={styles.meta}>
              {[sheet.institutionLabel, sheet.unitLabel].filter(Boolean).map(value => (
                <Text key={value} style={styles.metaItem}>{value}</Text>
              ))}
            </View>
            {label ? <Text style={styles.pageLabel}>{label}</Text> : null}
            <View style={styles.qr}>
              <Svg width={attendanceSheetQrBox.size} height={attendanceSheetQrBox.size} viewBox={sheet.qr.viewBox}>
                <Path d={sheet.qr.path} fill="#000" />
              </Svg>
            </View>
          </View>
          <View style={styles.table}>
            <View style={[styles.row, styles.tableHeader]}>
              {sheet.columns.map(({ label }, index) => <Text key={label} style={cellStyle(index)}>{label.toLocaleUpperCase("pt-BR")}</Text>)}
            </View>
            {rows.map(row => (
              <View key={row[0]} style={styles.row}>
                {row.map((value, index) => <Text key={index} style={cellStyle(index)}>{value}</Text>)}
              </View>
            ))}
          </View>
          <View style={[styles.footer, ...(registrationMarks.length ? [{ marginHorizontal: 12 }] : [])]}>
            <Text>{attendanceSheetFooterNote}</Text>
            <Text style={styles.signature}>Assinatura do professor</Text>
          </View>
        </Page>
      ))}
    </Document>
  );
}
