import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10, fontFamily: "Helvetica" },
  title: { fontSize: 16, marginBottom: 12 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#ddd", paddingVertical: 4 },
  cell: { flex: 1, paddingRight: 6 },
});

export async function renderTablePdf(input: {
  title: string;
  columns: string[];
  rows: string[][];
}): Promise<Buffer> {
  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{input.title}</Text>
        <View style={styles.row}>
          {input.columns.map((column) => (
            <Text key={column} style={styles.cell}>
              {column}
            </Text>
          ))}
        </View>
        {input.rows.map((row, index) => (
          <View key={index} style={styles.row}>
            {row.map((cell, cellIndex) => (
              <Text key={cellIndex} style={styles.cell}>
                {cell}
              </Text>
            ))}
          </View>
        ))}
      </Page>
    </Document>
  );
  const buffer = await renderToBuffer(doc);
  return Buffer.from(buffer);
}
