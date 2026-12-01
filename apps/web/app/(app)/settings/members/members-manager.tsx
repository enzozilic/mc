'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Clock, MailPlus } from 'lucide-react';
import type { Role } from '@atalaya/core/rbac';
import { Badge, Card, ExplainedButton, Input, Label, Select, Table, Td, Th } from '@atalaya/ui';

export interface MemberRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'disabled';
  isSelf: boolean;
  lastSeen: string | null;
  inactive90: boolean;
  expires: string | null;
  roleDisabledReason: string | null;
  statusDisabledReason: string | null;
}

export interface InvitationRow {
  id: string;
  email: string;
  role: Role;
  sentOn: string;
  expiresOn: string;
  expired: boolean;
}

interface Props {
  rows: MemberRow[];
  invitations: InvitationRow[];
  roleOptions: { value: Role; label: string; description: string }[];
  inviteDisabledReason: string | null;
}

async function api(method: string, url: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; details?: { reason?: string } };
    };
    throw new Error(data.error?.details?.reason ?? data.error?.code ?? 'error');
  }
  return res.json();
}

export function MembersManager({ rows, invitations, roleOptions, inviteDisabledReason }: Props) {
  const t = useTranslations('members');
  const tr = useTranslations('roles');
  const trules = useTranslations('rules');
  const tc = useTranslations('common');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [inviteRole, setInviteRole] = useState<Role>('editor');

  const errorText = (code: string) => (trules.has(code) ? trules(code) : tc('error'));

  const run = (fn: () => Promise<unknown>, success?: string) =>
    startTransition(async () => {
      try {
        await fn();
        setMessage(success ? { tone: 'success', text: success } : null);
        router.refresh();
      } catch (e) {
        setMessage({ tone: 'danger', text: errorText((e as Error).message) });
      }
    });

  const onInvite = (form: FormData) => {
    const email = String(form.get('email') ?? '');
    const expires = String(form.get('expiresAt') ?? '');
    run(
      () =>
        api('POST', '/api/v1/members', {
          email,
          role: inviteRole,
          expiresAt: expires ? `${expires}T23:59:59` : null,
        }),
      t('inviteSent', { email }),
    );
  };

  const roleDescription = roleOptions.find((r) => r.value === inviteRole)?.description;

  return (
    <div className="space-y-6">
      <div aria-live="polite" className="min-h-0">
        {message && (
          <p
            role={message.tone === 'danger' ? 'alert' : 'status'}
            className={
              message.tone === 'danger'
                ? 'rounded-md bg-danger/10 px-3 py-2 text-sm text-danger'
                : 'rounded-md bg-success/10 px-3 py-2 text-sm text-success'
            }
          >
            {message.text}
          </p>
        )}
      </div>

      <Card>
        <h2 className="mb-4 flex items-center gap-2 font-semibold">
          <MailPlus aria-hidden className="size-4 text-primary" />
          {t('invite')}
        </h2>
        <form action={onInvite} className="grid gap-4 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="invite-email">{t('email')}</Label>
            <Input
              id="invite-email"
              name="email"
              type="email"
              required
              placeholder="nombre@empresa.cl"
              disabled={Boolean(inviteDisabledReason)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invite-role">{t('role')}</Label>
            <Select
              id="invite-role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as Role)}
              disabled={Boolean(inviteDisabledReason)}
              aria-describedby="invite-role-desc"
            >
              {roleOptions.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invite-expires">{t('expiresAt')}</Label>
            <Input
              id="invite-expires"
              name="expiresAt"
              type="date"
              required={inviteRole === 'auditor'}
              disabled={Boolean(inviteDisabledReason)}
              aria-describedby="invite-expires-hint"
            />
          </div>
          <ExplainedButton type="submit" disabled={pending} disabledReason={inviteDisabledReason}>
            {t('sendInvite')}
          </ExplainedButton>
          <p id="invite-role-desc" className="text-xs text-muted md:col-span-2">
            {roleDescription}
          </p>
          <p id="invite-expires-hint" className="text-xs text-muted md:col-span-2">
            {t('expiresHint')}
          </p>
        </form>
      </Card>

      <section aria-labelledby="members-heading" className="space-y-3">
        <h2 id="members-heading" className="font-semibold">
          {t('title')} ({rows.length})
        </h2>
        <Table>
          <thead>
            <tr>
              <Th>{t('name')}</Th>
              <Th>{t('role')}</Th>
              <Th>{t('status')}</Th>
              <Th>{t('lastSeen')}</Th>
              <Th>
                <span className="sr-only">{tc('actions')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <Td>
                  <div className="font-medium">
                    {m.name}{' '}
                    {m.isSelf && (
                      <Badge tone="primary" className="ml-1">
                        {t('you')}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted">{m.email}</div>
                  {m.expires && (
                    <div className="text-xs text-warning">{t('expires', { date: m.expires })}</div>
                  )}
                </Td>
                <Td>
                  <RoleSelect
                    member={m}
                    options={roleOptions}
                    label={tr(m.role)}
                    disabled={pending}
                    onChange={(role) =>
                      run(() => api('PATCH', `/api/v1/members/${m.id}`, { role }))
                    }
                  />
                </Td>
                <Td>
                  <Badge tone={m.status === 'active' ? 'success' : 'neutral'}>
                    {m.status === 'active' ? t('active') : t('disabled')}
                  </Badge>
                </Td>
                <Td>
                  <span className="inline-flex items-center gap-1 text-sm">
                    {m.lastSeen ?? tc('never')}
                    {m.inactive90 && m.status === 'active' && (
                      <span title={t('inactive90')} className="text-warning">
                        <Clock aria-hidden className="size-4" />
                        <span className="sr-only">{t('inactive90')}</span>
                      </span>
                    )}
                  </span>
                </Td>
                <Td className="text-right">
                  <ExplainedButton
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    disabledReason={m.statusDisabledReason}
                    onClick={() =>
                      run(() =>
                        api('PATCH', `/api/v1/members/${m.id}`, {
                          status: m.status === 'active' ? 'disabled' : 'active',
                        }),
                      )
                    }
                  >
                    {m.status === 'active' ? t('disable') : t('enable')}
                  </ExplainedButton>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>

      <section aria-labelledby="invites-heading" className="space-y-3">
        <h2 id="invites-heading" className="font-semibold">
          {t('pending')} ({invitations.length})
        </h2>
        {invitations.length === 0 ? (
          <p className="text-sm text-muted">{t('emptyInvites')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="flex-1">
                  <div className="text-sm font-medium">{i.email}</div>
                  <div className="text-xs text-muted">
                    {tr(i.role)} · {t('invitedOn', { date: i.sentOn })} ·{' '}
                    <span className={i.expired ? 'text-danger' : ''}>
                      {t('expires', { date: i.expiresOn })}
                    </span>
                  </div>
                </div>
                <ExplainedButton
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  disabledReason={inviteDisabledReason}
                  onClick={() =>
                    run(
                      () => api('POST', `/api/v1/invitations/${i.id}`),
                      t('inviteSent', { email: i.email }),
                    )
                  }
                >
                  {t('resend')}
                </ExplainedButton>
                <ExplainedButton
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  disabledReason={inviteDisabledReason}
                  onClick={() => run(() => api('DELETE', `/api/v1/invitations/${i.id}`))}
                >
                  {t('revoke')}
                </ExplainedButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function RoleSelect({
  member,
  options,
  label,
  disabled,
  onChange,
}: {
  member: MemberRow;
  options: { value: Role; label: string }[];
  label: string;
  disabled: boolean;
  onChange: (role: Role) => void;
}) {
  if (member.roleDisabledReason) {
    return (
      <span
        title={member.roleDisabledReason}
        className="inline-flex items-center gap-1 text-sm"
        tabIndex={0}
        aria-label={`${label}. ${member.roleDisabledReason}`}
      >
        {label}
      </span>
    );
  }
  const list = options.some((o) => o.value === member.role)
    ? options
    : [{ value: member.role, label }, ...options];
  return (
    <Select
      aria-label={`Rol de ${member.name}`}
      value={member.role}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as Role)}
      className="h-8 w-44"
    >
      {list.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}
