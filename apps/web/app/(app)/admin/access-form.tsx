'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, FieldError, Input, Select } from '@atalaya/ui';
import { saveAccessAction, type AccessState } from './actions';

export function AccessForm({
  organizationId,
  name,
  domains,
  role,
  roles,
}: {
  organizationId: string;
  name: string;
  domains: string[];
  role: string;
  roles: { value: string; label: string }[];
}) {
  const t = useTranslations('admin');
  const [state, action, pending] = useActionState<AccessState, FormData>(saveAccessAction, {});
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <input type="hidden" name="organizationId" value={organizationId} />
      <span className="flex min-w-56 flex-1 flex-col gap-1">
        <Input
          name="allowedDomains"
          defaultValue={domains.join(', ')}
          placeholder="empresa.cl"
          aria-label={t('domainsOf', { name })}
          className="h-8"
        />
        <FieldError>{state.error}</FieldError>
        {state.ok ? <span className="text-xs text-success">{t('saved')}</span> : null}
      </span>
      <Select
        name="domainRole"
        defaultValue={role}
        aria-label={t('roleOf', { name })}
        className="h-8 w-40"
      >
        {roles.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </Select>
      <Button type="submit" size="sm" variant="secondary" loading={pending}>
        {t('save')}
      </Button>
    </form>
  );
}
