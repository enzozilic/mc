import type { ReactNode } from 'react';
import { delatex } from './delatex';

/** Negritas, cursivas y código en línea. Solo genera elementos React (nunca HTML crudo). */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  // Cursiva puede contener negritas: *texto **clave** texto*.
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*(?!\*)(?:\*\*[^*]+\*\*|[^*\n])+?\*(?!\*))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**') || t.startsWith('__'))
      out.push(<strong key={m.index}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`'))
      out.push(
        <code key={m.index} className="rounded bg-surface-3 px-1 font-mono text-[12px]">
          {t.slice(1, -1)}
        </code>,
      );
    else out.push(<em key={m.index}>{inline(t.slice(1, -1))}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Item = { text: string; depth: number; ordered: boolean };

function renderList(items: Item[], key: number): ReactNode {
  // Agrupa por profundidad: los ítems más indentados cuelgan del anterior.
  const build = (start: number, depth: number): [ReactNode, number] => {
    const ordered = items[start]!.ordered;
    const lis: ReactNode[] = [];
    let i = start;
    while (i < items.length && items[i]!.depth >= depth) {
      if (items[i]!.depth > depth) {
        const [sub, next] = build(i, items[i]!.depth);
        lis[lis.length - 1] = (
          <li key={i - 1}>
            {inline(items[i - 1]!.text)}
            {sub}
          </li>
        );
        i = next;
        continue;
      }
      lis.push(<li key={i}>{inline(items[i]!.text)}</li>);
      i++;
    }
    const cls = `space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'} ${depth > 0 ? 'mt-1' : ''}`;
    return [ordered ? <ol className={cls}>{lis}</ol> : <ul className={cls}>{lis}</ul>, i];
  };
  return <div key={key}>{build(0, items[0]!.depth)[0]}</div>;
}

function renderTable(rows: string[], key: number): ReactNode {
  const cells = (r: string) =>
    r
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());
  const [head, , ...body] = rows;
  return (
    <div key={key} className="-mx-1 overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            {cells(head!).map((c, i) => (
              <th
                key={i}
                className="border-b border-border-strong px-2 py-1 text-left font-semibold"
              >
                {inline(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, i) => (
            <tr key={i}>
              {cells(r).map((c, j) => (
                <td key={j} className="border-b border-border px-2 py-1 align-top">
                  {inline(c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Markdown acotado para respuestas del asistente: párrafos, títulos, listas anidadas y tablas. */
export function Markdown({ text }: { text: string }) {
  const lines = delatex(text).split('\n');
  const blocks: ReactNode[] = [];
  let items: Item[] = [];
  const flush = () => {
    if (items.length) blocks.push(renderList(items, blocks.length));
    items = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.replace(/\s+$/, '');
    const li = /^(\s*)(?:([-*•+])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (li) {
      items.push({
        depth: Math.floor(li[1]!.replace(/\t/g, '  ').length / 2),
        ordered: !li[2],
        text: li[4]!,
      });
      continue;
    }
    // Tabla: fila con | seguida de separador |---|.
    if (line.includes('|') && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? '')) {
      flush();
      const rows = [line];
      while (i + 1 < lines.length && lines[i + 1]!.includes('|')) rows.push(lines[++i]!);
      blocks.push(renderTable(rows, blocks.length));
      continue;
    }
    if (!line.trim()) {
      // Un renglón vacío entre ítems no corta la lista.
      if (items.length && /^\s*(?:[-*•+]|\d+[.)])\s+/.test(lines[i + 1] ?? '')) continue;
      flush();
      continue;
    }
    flush();
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push(<hr key={blocks.length} className="border-border" />);
      continue;
    }
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    blocks.push(
      h ? (
        <p key={blocks.length} className="pt-1 font-semibold">
          {inline(h[1]!)}
        </p>
      ) : (
        <p key={blocks.length}>{inline(line.replace(/^>\s?/, ''))}</p>
      ),
    );
  }
  flush();
  return <div className="space-y-2 leading-relaxed break-words">{blocks}</div>;
}
