import { Document, Image, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer/lib/react-pdf.browser";

import type { ClassRosterPdfData, PromoonAttendancePdfOptions } from "./templates/class-roster";
import { buildPromoonAttendanceSheet, promoonFooterNote } from "./templates/promoon-attendance-sheet";

const styles = StyleSheet.create({
  page: { paddingTop: 21, paddingHorizontal: 17, paddingBottom: 12, fontFamily: "Helvetica", fontSize: 8 },
  header: { height: 111, alignItems: "center" },
  logo: { width: 198, height: 61.56 },
  title: { color: "#008785", fontSize: 14, fontWeight: 700, maxWidth: "75%", maxLines: 1, textOverflow: "ellipsis", marginVertical: 2 },
  meta: { flexDirection: "row", gap: 19, textAlign: "center", height: 12 },
  qr: { position: "absolute", right: 8, top: 0, width: 70, fontSize: 7, alignItems: "center" },
  table: { borderTopWidth: 0.85, borderLeftWidth: 0.85, borderColor: "#000" },
  row: { flexDirection: "row", height: 13.55 },
  tableHeader: { backgroundColor: "#d2eceb", fontWeight: 700 },
  cell: { borderRightWidth: 0.85, borderBottomWidth: 0.85, borderColor: "#000", paddingTop: 2, maxLines: 1, textOverflow: "ellipsis", textAlign: "center" },
  name: { textAlign: "left", paddingHorizontal: 4 },
  footer: { marginTop: 18, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", fontSize: 7 },
  signature: { borderTopWidth: 0.55, borderColor: "#000", width: 232, paddingTop: 3, textAlign: "center" },
});

export function PromoonAttendanceDocument({ data, options }: { data: ClassRosterPdfData; options: PromoonAttendancePdfOptions }) {
  const sheet = buildPromoonAttendanceSheet(data, options);
  const cellStyle = (index: number) => [
    styles.cell,
    ...(index === 1 ? [styles.name] : []),
    { width: `${sheet.columns[index].width}%` },
  ];

  return (
    <Document title={sheet.title}>
      {sheet.pages.map((rows, pageIndex) => (
        <Page key={pageIndex} size="A4" orientation="landscape" style={styles.page}>
          <View style={styles.header}>
            <Image src={options.logoSource} style={styles.logo} />
            <Text style={styles.title}>{sheet.title}</Text>
            <View style={styles.meta}>
              <Text>{sheet.classLabel}</Text>
              <Text>{sheet.monthLabel}</Text>
            </View>
            <View style={styles.meta}>
              <Text>{sheet.institution}</Text>
              <Text>{sheet.location}</Text>
            </View>
            {pageIndex === 0 ? (
              <View style={styles.qr}>
                <Svg width={70} height={70} viewBox={sheet.qr.viewBox}>
                  <Path d={sheet.qr.path} fill="#000" />
                </Svg>
                <Text>Abrir chamada</Text>
              </View>
            ) : null}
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
          <View style={styles.footer}>
            <Text>{promoonFooterNote}</Text>
            <Text style={styles.signature}>Assinatura do professor</Text>
          </View>
        </Page>
      ))}
    </Document>
  );
}
