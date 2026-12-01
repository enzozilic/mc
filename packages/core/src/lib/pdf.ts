/**
 * PDF mínimo de una página (PDF 1.4, fuentes estándar Helvetica, codificación
 * WinAnsi) para certificados. Sin dependencias. Los textos se escriben en
 * Latin-1: los caracteres fuera de ese rango se reemplazan por "?".
 */

export interface PdfLine {
  text: string;
  /** Puntos desde el borde izquierdo; `center` centra en la página. */
  x: number | 'center';
  /** Puntos desde el borde inferior. */
  y: number;
  size: number;
  bold?: boolean;
}

const A4_LANDSCAPE = { w: 842, h: 595 };

/** Ancho aproximado de Helvetica (promedio 0,5 em; suficiente para centrar títulos). */
function approxWidth(text: string, size: number, bold: boolean) {
  return text.length * size * (bold ? 0.56 : 0.5);
}

function toLatin1(s: string): number[] {
  return Array.from(s.normalize('NFC'), (ch) => {
    const c = ch.codePointAt(0)!;
    return c < 32 ? 32 : c <= 255 ? c : 63;
  });
}

function escapePdf(bytes: number[]): number[] {
  const out: number[] = [];
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) out.push(0x5c);
    out.push(b);
  }
  return out;
}

export function createSimplePdf(
  lines: readonly PdfLine[],
  opts: { border?: boolean } = {},
): Uint8Array {
  const { w, h } = A4_LANDSCAPE;
  const content: number[] = [];
  const push = (s: string) => content.push(...Array.from(s, (c) => c.charCodeAt(0)));
  if (opts.border) push(`0.06 0.3 0.36 RG 3 w 30 30 ${w - 60} ${h - 60} re S\n`);
  for (const l of lines) {
    const bold = Boolean(l.bold);
    const x = l.x === 'center' ? Math.max(40, (w - approxWidth(l.text, l.size, bold)) / 2) : l.x;
    push(`BT /${bold ? 'F2' : 'F1'} ${l.size} Tf ${x.toFixed(1)} ${l.y} Td (`);
    content.push(...escapePdf(toLatin1(l.text)));
    push(') Tj ET\n');
  }
  const objects: (string | number[])[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>`,
    [
      ...Array.from(`<< /Length ${content.length} >>\nstream\n`, (c) => c.charCodeAt(0)),
      ...content,
      ...Array.from('\nendstream', (c) => c.charCodeAt(0)),
    ],
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const out: number[] = [];
  const write = (s: string | number[]) =>
    out.push(...(typeof s === 'string' ? Array.from(s, (c) => c.charCodeAt(0)) : s));
  write('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    write(`${i + 1} 0 obj\n`);
    write(o);
    write('\nendobj\n');
  });
  const xref = out.length;
  write(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) write(`${String(off).padStart(10, '0')} 00000 n \n`);
  write(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Uint8Array.from(out);
}

/** Certificado de capacitación aprobada. */
export function trainingCertificatePdf(p: {
  personName: string;
  trainingTitle: string;
  organizationName: string;
  score: number;
  completedOn: string;
  verificationCode: string;
}): Uint8Array {
  return createSimplePdf(
    [
      { text: 'CERTIFICADO DE CAPACITACIÓN', x: 'center', y: 470, size: 26, bold: true },
      { text: 'Se certifica que', x: 'center', y: 410, size: 14 },
      { text: p.personName, x: 'center', y: 370, size: 24, bold: true },
      { text: 'aprobó la capacitación', x: 'center', y: 330, size: 14 },
      { text: p.trainingTitle, x: 'center', y: 295, size: 18, bold: true },
      {
        text: `con un puntaje de ${p.score} %, el ${p.completedOn}.`,
        x: 'center',
        y: 255,
        size: 14,
      },
      { text: p.organizationName, x: 'center', y: 175, size: 14, bold: true },
      { text: `Código de verificación: ${p.verificationCode}`, x: 'center', y: 80, size: 10 },
    ],
    { border: true },
  );
}
