import type { GridValue } from './gridModel.js';

// Minimal OOXML workbook writer: one worksheet, typed numbers/booleans
// and inline strings. ZIP uses stored entries; no dependencies.
const encoder = new TextEncoder();
const xml = (s: string) => s
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
function crc32(bytes: Uint8Array) {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function zip(entries: readonly [string, string][]): Uint8Array {
    const files = entries.map(([name, text]) => ({
        name: encoder.encode(name), bytes: encoder.encode(text),
    }));
    const dataSize = files.reduce((n, f) => n + 30 + f.name.length + f.bytes.length, 0);
    const centralSize = files.reduce((n, f) => n + 46 + f.name.length, 0);
    if (dataSize + centralSize + 22 > 0xffffffff) throw new Error('Файл превышает лимит ZIP32');
    const result = new Uint8Array(dataSize + centralSize + 22);
    const view = new DataView(result.buffer);
    let at = 0, central = dataSize;
    for (const { name, bytes } of files) {
        const crc = crc32(bytes), offset = at;
        view.setUint32(at, 0x04034b50, true);
        view.setUint16(at + 4, 20, true);
        view.setUint16(at + 6, 0x0800, true);
        view.setUint16(at + 12, 0x21, true);
        view.setUint32(at + 14, crc, true);
        view.setUint32(at + 18, bytes.length, true);
        view.setUint32(at + 22, bytes.length, true);
        view.setUint16(at + 26, name.length, true);
        result.set(name, at + 30);
        result.set(bytes, at + 30 + name.length);
        at += 30 + name.length + bytes.length;
        view.setUint32(central, 0x02014b50, true);
        view.setUint16(central + 4, 20, true);
        view.setUint16(central + 6, 20, true);
        view.setUint16(central + 8, 0x0800, true);
        view.setUint16(central + 14, 0x21, true);
        view.setUint32(central + 16, crc, true);
        view.setUint32(central + 20, bytes.length, true);
        view.setUint32(central + 24, bytes.length, true);
        view.setUint16(central + 28, name.length, true);
        view.setUint32(central + 42, offset, true);
        result.set(name, central + 46);
        central += 46 + name.length;
    }
    view.setUint32(central, 0x06054b50, true);
    view.setUint16(central + 8, files.length, true);
    view.setUint16(central + 10, files.length, true);
    view.setUint32(central + 12, centralSize, true);
    view.setUint32(central + 16, dataSize, true);
    return result;
}

export function excelColumn(index: number) {
    let n = index + 1, out = '';
    while (n > 0) { n--; out = String.fromCharCode(65 + n % 26) + out; n = Math.floor(n / 26); }
    return out;
}

function cell(ref: string, value: GridValue): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
    if (typeof value === 'boolean') return `<c r="${ref}" t="b"><v>${Number(value)}</v></c>`;
    const text = value instanceof Date ? (Number.isNaN(value.getTime()) ? '' : value.toISOString()) : String(value);
    // Excel cells support up to 32767 characters. Inline strings never turn
    // user-controlled text beginning with '=' into an Excel formula.
    if (text.length > 32767) throw new Error('Ячейка превышает лимит Excel (32767 символов)');
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
}

export function buildXlsx(headers: readonly string[], rows: Iterable<readonly GridValue[]>): Uint8Array {
    if (!headers.length || headers.length > 16384) throw new Error('Недопустимое количество столбцов Excel');
    const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const refs = headers.map((_, i) => excelColumn(i));
    const sheet = [`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${ns}"><sheetData>`];
    let rowIndex = 0;
    function append(values: readonly GridValue[]) {
        rowIndex++;
        if (rowIndex > 1048576) throw new Error('Превышен лимит строк Excel');
        if (values.length > headers.length) throw new Error('Строка длиннее заголовка');
        sheet.push(`<row r="${rowIndex}">${values.map((value, i) => cell(refs[i] + rowIndex, value)).join('')}</row>`);
    }
    append(headers);
    for (const row of rows) append(row);
    sheet.push('</sheetData></worksheet>');
    return zip([
        ['[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
        ['_rels/.rels', `<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
        ['xl/workbook.xml', `<workbook xmlns="${ns}" xmlns:r="${office}"><sheets><sheet name="Данные" sheetId="1" r:id="rId1"/></sheets></workbook>`],
        ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
        ['xl/worksheets/sheet1.xml', sheet.join('')],
    ]);
}

export function downloadXlsx(filename: string, headers: readonly string[], rows: Iterable<readonly GridValue[]>) {
    const bytes = buildXlsx(headers, rows);
    // Use an ordinary ArrayBuffer for BlobPart compatibility in recent TS.
    const buffer = new ArrayBuffer(bytes.length);
    new Uint8Array(buffer).set(bytes);
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.toLowerCase().endsWith('.xlsx') ? filename : filename + '.xlsx';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
