import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { buildXlsx, excelColumn } from '../src/xlsx.ts';
assert.equal(excelColumn(25),'Z'); assert.equal(excelColumn(26),'AA'); assert.equal(excelColumn(16383),'XFD');
assert.throws(()=>buildXlsx([],[]),/количество/);
assert.throws(()=>buildXlsx(['x'],[['a'.repeat(32768)]]),/лимит/);
const bytes=buildXlsx(['Артикул','Цена','Текст','Bool','Пусто'],[
    ['000123',-42.5,'=2+2',true,null],
    ['WB&<>"',10,'новая\nстрока',false,'тест'],
]);
assert.equal(new DataView(bytes.buffer).getUint32(0,true),0x04034b50);
if(process.argv[2]) writeFileSync(process.argv[2],bytes);
console.log('xlsx: workbook generated');
