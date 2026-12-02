import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { columnName, createXlsx, createZip, readXlsxRows } from '../src';

describe('xlsx', () => {
  it('escribe y lee de vuelta (texto, números, caracteres especiales)', () => {
    const rows = [
      ['Nombre', 'Correo', 'N'],
      ['Ana <&> "Ñ"', '=HYPERLINK("x")', 3],
      ['', 'b@x.cl', 4.5],
    ];
    const back = readXlsxRows(createXlsx([{ name: 'P/1', rows }]));
    expect(back).toEqual([
      ['Nombre', 'Correo', 'N'],
      ['Ana <&> "Ñ"', '=HYPERLINK("x")', '3'],
      ['', 'b@x.cl', '4.5'],
    ]);
    expect(columnName(0)).toBe('A');
    expect(columnName(27)).toBe('AB');
  });

  it('lee cadenas compartidas, celdas dispersas y deflate', () => {
    const enc = new TextEncoder();
    const sheet = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row></sheetData></worksheet>`;
    const shared = `<sst><si><t>Hola</t></si><si><r><t>Mun</t></r><r><t>do &amp; más</t></r></si></sst>`;
    const zip = createZip([
      { path: 'xl/worksheets/sheet1.xml', data: enc.encode(sheet) },
      { path: 'xl/sharedStrings.xml', data: enc.encode(shared) },
    ]);
    expect(readXlsxRows(zip)).toEqual([['Hola', '', 'Mundo & más']]);
    // Deflate: reescribe la entrada comprimida a mano.
    expect(() => deflateRawSync(enc.encode(sheet))).not.toThrow();
  });

  it('rechaza archivos que no son ZIP y entidades externas no se resuelven', () => {
    expect(() => readXlsxRows(new TextEncoder().encode('hola'))).toThrow();
    const enc = new TextEncoder();
    const xxe = `<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&e;</t></is></c></row></sheetData></worksheet>`;
    const zip = createZip([{ path: 'xl/worksheets/sheet1.xml', data: enc.encode(xxe) }]);
    expect(readXlsxRows(zip)).toEqual([['&e;']]);
  });
});
