import ExcelJS from "exceljs";

export async function buildWorkbook(
  sheets: Array<{ name: string; columns: string[]; rows: Array<Array<string | number | null>> }>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Payment Callback Orchestrator";
  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name);
    ws.addRow(sheet.columns);
    for (const row of sheet.rows) ws.addRow(row);
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((col) => {
      col.width = 24;
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
