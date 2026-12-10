'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, FieldError, Input, Label, Select } from '@atalaya/ui';
import { createOrganizationAction, type SetupState } from './actions';

const TIMEZONES = [
  'America/Santiago',
  'America/Mexico_City',
  'America/Bogota',
  'America/Lima',
  'America/Buenos_Aires',
  'America/Montevideo',
  'America/Guayaquil',
  'America/Caracas',
  'Europe/Madrid',
  'UTC',
];

export function SetupForm() {
  const t = useTranslations('setup');
  const [state, action, pending] = useActionState<SetupState, FormData>(
    createOrganizationAction,
    {},
  );
  const guess =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : 'America/Santiago';
  const zones = TIMEZONES.includes(guess) ? TIMEZONES : [guess, ...TIMEZONES];
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="name">{t('name')}</Label>
        <Input
          id="name"
          name="name"
          required
          minLength={2}
          maxLength={120}
          aria-describedby="name-error"
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="timezone">{t('timezone')}</Label>
        <Select id="timezone" name="timezone" defaultValue={guess}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="allowedDomains">{t('domains')}</Label>
        <Input
          id="allowedDomains"
          name="allowedDomains"
          placeholder="empresa.cl, empresa.com"
          aria-describedby="domains-help"
        />
        <p id="domains-help" className="text-xs text-muted">
          {t('domainsHelp')}
        </p>
      </div>
      <FieldError id="name-error">{state.error}</FieldError>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        {t('submit')}
      </Button>
    </form>
  );
}
