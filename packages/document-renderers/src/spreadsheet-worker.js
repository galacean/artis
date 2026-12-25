/* global self */
import ExcelJS from 'exceljs';
import JSZip from 'jszip';

let workbook;

self.onmessage = async (event) => {
  try {
    if (event.data.bytes) {
      if (event.data.bytes.byteLength > 16 * 1024 * 1024) {throw new Error('工作簿过大，请下载原文件查看。');}
      const zip = await JSZip.loadAsync(event.data.bytes);
      const sizes = Object.values(zip.files).map(file => file._data?.uncompressedSize ?? 0);

      if (sizes.length > 2000 || sizes.reduce((sum, size) => sum + size, 0) > 64 * 1024 * 1024) {throw new Error('工作簿展开后过大，请下载原文件查看。');}
      workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(event.data.bytes);
    }
    if (!workbook) {throw new Error('工作簿未加载');}
    const sheets = workbook.worksheets.filter(sheet => sheet.state === 'visible');
    const index = event.data.sheet ?? 0;
    const sheet = sheets[index];

    if (!sheet) {throw new Error('没有可显示的工作表');}
    const start = Math.max(1, event.data.start ?? 1);
    const rows = [];
    const columns = Math.min(50, sheet.columnCount);

    for (let rowNumber = start; rowNumber <= Math.min(start + 99, sheet.rowCount); rowNumber++) {
      const row = sheet.getRow(rowNumber);
      const cells = [];

      for (let column = 1; column <= columns; column++) {
        const cell = row.getCell(column);
        const value = cell.value;
        let display = cell.text;
        const numeric = typeof value === 'number' ? value : value && typeof value === 'object' && 'result' in value && typeof value.result === 'number' ? value.result : undefined;

        if (value instanceof Date) {display = value.toISOString().slice(0, 10);}
        if (numeric !== undefined && cell.numFmt) {
          const decimals = /\.([0#]+)/.exec(cell.numFmt)?.[1].length ?? 0;

          display = new Intl.NumberFormat('zh-CN', { useGrouping: cell.numFmt.includes(','), minimumFractionDigits: Math.min(decimals, 8), maximumFractionDigits: Math.min(decimals, 8) }).format(numeric * (cell.numFmt.includes('%') ? 100 : 1)) + (cell.numFmt.includes('%') ? '%' : '');
          if (cell.numFmt.includes('$')) {display = `$${display}`;}
        }
        const fill = cell.fill?.type === 'pattern' ? cell.fill.fgColor?.argb : undefined;
        const color = cell.font?.color?.argb;

        cells.push({ text: cell.isMerged && cell.master.address !== cell.address ? '' : display, bold: cell.font?.bold === true,
          color: typeof color === 'string' && /^[A-Fa-f0-9]{8}$/.test(color) ? `#${color.slice(2)}` : undefined,
          background: typeof fill === 'string' && /^[A-Fa-f0-9]{8}$/.test(fill) ? `#${fill.slice(2)}` : undefined,
          align: ['left', 'right', 'center'].includes(cell.alignment?.horizontal ?? '') ? cell.alignment.horizontal : undefined });
      }
      rows.push({ number: rowNumber, cells });
    }
    self.postMessage({ sheets: sheets.map(value => value.name), sheet: index, start, total: sheet.rowCount, columns, rows });
  } catch (error) { self.postMessage({ error: error instanceof Error ? error.message : '工作簿读取失败' }); }
};
