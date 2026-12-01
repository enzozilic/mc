'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, FieldError } from '@atalaya/ui';
import { useApi } from '@/components/sgsi/client';

export function EmailPreferencesForm({
  initial,
  labels,
  saveLabel,
}: {
  initial: Record<string, boolean>;
  labels: Record<string, string>;
  saveLabel: string;
}) {
  const t = useTranslations('notifications');
  const { call, pending, error } = useApi();
  const [prefs, setPrefs] = useState(initial);
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        call('PATCH', '/api/v1/notifications/preferences', prefs, () => setSaved(true));
      }}
    >
      {Object.keys(initial).map((k) => (
        <label key={k} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={prefs[k] ?? true}
            onChange={(e) => setPrefs((s) => ({ ...s, [k]: e.target.checked }))}
          />
          {labels[k] ?? k}
        </label>
      ))}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {saveLabel}
        </Button>
        {saved ? (
          <span role="status" className="text-xs text-success">
            {t('saved')}
          </span>
        ) : null}
      </div>
      <FieldError>{error}</FieldError>
    </form>
  );
}
