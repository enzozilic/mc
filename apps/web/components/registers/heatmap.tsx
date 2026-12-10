import { riskLevel, type RiskMatrixConfig } from '@atalaya/core';

// Niveles con tonos semánticos que funcionan en claro y oscuro; la leyenda nombra cada uno.
const CELL: Record<string, string> = {
  low: 'bg-success-soft ring-1 ring-inset ring-success/30',
  medium: 'bg-warning-soft ring-1 ring-inset ring-warning/35',
  high: 'bg-danger-soft ring-1 ring-inset ring-danger/40',
  critical: 'bg-danger text-danger-fg',
};
const LEVELS = ['low', 'medium', 'high', 'critical'] as const;

export interface HeatmapRisk {
  id: string;
  code: string;
  name: string;
  impact: number | null;
  probability: number | null;
}

/** Mapa de calor probabilidad × impacto con los códigos de riesgo en cada celda. */
export function RiskHeatmap({
  title,
  risks,
  config,
  labels,
}: {
  title: string;
  risks: HeatmapRisk[];
  config: RiskMatrixConfig;
  labels: {
    impact: string;
    probability: string;
    unrated: (n: number) => string;
    levels?: Record<(typeof LEVELS)[number], string>;
  };
}) {
  const n = config.size;
  const levels = Array.from({ length: n }, (_, i) => i + 1);
  const rated = risks.filter((r) => r.impact && r.probability);
  return (
    <figure className="space-y-2">
      <table className="w-full table-fixed border-separate border-spacing-1 text-xs">
        <caption className="mb-1 text-left text-sm font-semibold">{title}</caption>
        <tbody>
          {[...levels].reverse().map((p) => (
            <tr key={p}>
              <th scope="row" className="w-8 text-right font-normal text-muted">
                {p}
              </th>
              {levels.map((i) => {
                const here = rated.filter((r) => r.probability === p && r.impact === i);
                const level = riskLevel(p * i, config)!;
                return (
                  <td
                    key={i}
                    className={`h-12 rounded-md p-1 align-top outline-none focus-visible:ring-2 focus-visible:ring-ring ${CELL[level]}`}
                    title={here.map((r) => `${r.code} ${r.name}`).join('\n') || undefined}
                    tabIndex={here.length > 0 ? 0 : undefined}
                    aria-label={
                      here.length > 0
                        ? `${labels.probability} ${p}, ${labels.impact} ${i}: ${here.map((r) => `${r.code} ${r.name}`).join('; ')}`
                        : undefined
                    }
                  >
                    {here.length > 0 ? (
                      <span className="flex flex-wrap gap-1">
                        {here.slice(0, 4).map((r) => (
                          <span
                            key={r.id}
                            className="rounded bg-surface/80 px-1 font-mono text-[10px] text-fg"
                          >
                            {r.code}
                          </span>
                        ))}
                        {here.length > 4 ? <span>+{here.length - 4}</span> : null}
                      </span>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr>
            <td />
            {levels.map((i) => (
              <th key={i} scope="col" className="font-normal text-muted">
                {i}
              </th>
            ))}
          </tr>
        </tbody>
      </table>
      {labels.levels ? (
        <ul className="flex flex-wrap gap-3 text-xs text-muted">
          {LEVELS.map((l) => (
            <li key={l} className="flex items-center gap-1.5">
              <span aria-hidden className={`size-3 rounded-sm ${CELL[l]}`} />
              {labels.levels![l]}
            </li>
          ))}
        </ul>
      ) : null}
      <figcaption className="flex justify-between text-xs text-muted">
        <span>
          ↑ {labels.probability} · → {labels.impact}
        </span>
        {risks.length > rated.length ? (
          <span>{labels.unrated(risks.length - rated.length)}</span>
        ) : null}
      </figcaption>
    </figure>
  );
}
