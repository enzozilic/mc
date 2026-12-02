import { riskLevel, type RiskMatrixConfig } from '@atalaya/core';

const CELL: Record<string, string> = {
  low: 'bg-success/25',
  medium: 'bg-warning/30',
  high: 'bg-danger/35',
  critical: 'bg-danger/70 text-white',
};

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
  labels: { impact: string; probability: string; unrated: (n: number) => string };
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
                    className={`h-12 rounded p-1 align-top ${CELL[level]}`}
                    title={here.map((r) => `${r.code} ${r.name}`).join('\n') || undefined}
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
