import * as XLSX from 'xlsx';

/**
 * Download an Excel workbook.
 * sheets: [{ name: 'Sheet', rows: [{col: value, ...}] }]
 */
export function downloadExcel(filename, sheets) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ Info: 'No data' }]);
    const cols = Object.keys(s.rows[0] || { Info: 1 });
    ws['!cols'] = cols.map(c => ({ wch: Math.min(40, Math.max(c.length, ...s.rows.map(r => String(r[c] ?? '').length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : filename + '.xlsx');
}

/** Read the first sheet of an uploaded .xlsx / .xls / .csv file into an array of row objects. */
export async function readSheet(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true, raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
}
