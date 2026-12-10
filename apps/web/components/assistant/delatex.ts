/** Comandos LaTeX frecuentes en respuestas de modelos → símbolos legibles. */
const LATEX: Record<string, string> = {
  rightarrow: '→',
  Rightarrow: '⇒',
  to: '→',
  leftarrow: '←',
  Leftarrow: '⇐',
  leftrightarrow: '↔',
  times: '×',
  cdot: '·',
  div: '÷',
  pm: '±',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  infty: '∞',
  sum: 'Σ',
  in: '∈',
  checkmark: '✓',
  ldots: '…',
  dots: '…',
  quad: ' ',
  qquad: ' ',
  '%': '%',
};

/** Quita la notación matemática LaTeX ($…$, \(…\), \text{…}) y deja texto plano. */
export function delatex(text: string): string {
  const conv = (math: string) =>
    math
      .replace(/\\(?:text|mathrm|textbf|mathbf|operatorname)\{([^}]*)\}/g, '$1')
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1 / $2')
      .replace(/\\([A-Za-z]+|%)/g, (m, c: string) => LATEX[c] ?? m)
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m: string) => conv(m))
    .replace(/\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g, (_, a?: string, b?: string) =>
      conv(a ?? b ?? ''),
    )
    .replace(/\$([^$\n]+?)\$/g, (m, inner: string) => (/\\|\^|_|\{/.test(inner) ? conv(inner) : m))
    .replace(
      /\\(rightarrow|Rightarrow|leftarrow|times|leq|geq|neq|approx|cdot)\b/g,
      (_, c: string) => LATEX[c]!,
    );
}
