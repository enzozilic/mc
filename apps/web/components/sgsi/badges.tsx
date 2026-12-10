import { Badge } from '@atalaya/ui';

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'primary' | 'info';

export const ACTIVITY_TONE: Record<string, Tone> = {
  not_started: 'neutral',
  drafting: 'primary',
  in_consultant_review: 'primary',
  changes_requested: 'warning',
  in_approval: 'primary',
  awaiting_final_upload: 'warning',
  communicating: 'primary',
  done: 'success',
};

export const DOC_TONE: Record<string, Tone> = {
  draft: 'neutral',
  approved: 'success',
  expiring: 'warning',
  expired: 'danger',
};

export const CONTROL_TONE: Record<string, Tone> = {
  compliant: 'success',
  partial: 'warning',
  non_compliant: 'danger',
  not_applicable: 'neutral',
};

export function ToneBadge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  // El punto acompaña al color para que el estado no dependa solo del tono.
  return (
    <Badge tone={tone} dot={tone !== 'neutral'}>
      {children}
    </Badge>
  );
}

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={label}
      className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
    >
      <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
    </div>
  );
}
