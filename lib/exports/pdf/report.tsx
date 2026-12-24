import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10, fontFamily: "Helvetica" },
  title: { fontSize: 16, marginBottom: 8 },
  meta: { marginBottom: 12, color: "#444" },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#ddd", paddingVertical: 4 },
  cell: { flex: 1, paddingRight: 6 },
});

export function ReportDocument(props: {
  title: string;
  subtitle: string;
  columns: string[];
  rows: string[][];
}) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{props.title}</Text>
        <Text style={styles.meta}>{props.subtitle}</Text>
        <View style={styles.row}>
          {props.columns.map((col) => (
            <Text key={col} style={styles.cell}>
              {col}
            </Text>
          ))}
        </View>
        {props.rows.map((row, idx) => (
          <View key={idx} style={styles.row}>
            {row.map((cell, cidx) => (
              <Text key={cidx} style={styles.cell}>
                {cell}
              </Text>
            ))}
          </View>
        ))}
      </Page>
    </Document>
  );
}
