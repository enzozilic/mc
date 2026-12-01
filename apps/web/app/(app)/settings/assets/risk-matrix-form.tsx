'use client';

import { useState } from 'react';
import { ExplainedButton, FieldError, Input, Label } from '@atalaya/ui';
import { useApi } from '@/components/sgsi/client';

/** La configuración de la matriz es un objeto anidado; este formulario arma el JSON. */
export function RiskMatrixForm(props: {
  size: number;
  low: number;
  medium: number;
  high: number;
  disabledReason: string | null;
  labels: { size: string; low: string; medium: string; high: string; save: string };
}) {
  const { call, pending, error } = useApi();
  const [v, setV] = useState({
    size: props.size,
    low: props.low,
    medium: props.medium,
    high: props.high,
  });
  const fields = ['size', 'low', 'medium', 'high'] as const;
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        call('PATCH', '/api/v1/settings/registers', {
          riskMatrixConfig: {
            size: v.size,
            thresholds: { low: v.low, medium: v.medium, high: v.high },
          },
        });
      }}
    >
      {fields.map((f) => (
        <div key={f} className="space-y-1">
          <Label htmlFor={`rm-${f}`}>{props.labels[f]}</Label>
          <Input
            id={`rm-${f}`}
            type="number"
            min={1}
            className="w-28"
            value={v[f]}
            onChange={(e) => setV((s) => ({ ...s, [f]: Number(e.target.value) }))}
          />
        </div>
      ))}
      <ExplainedButton type="submit" disabled={pending} disabledReason={props.disabledReason}>
        {props.labels.save}
      </ExplainedButton>
      <FieldError>{error}</FieldError>
    </form>
  );
}
