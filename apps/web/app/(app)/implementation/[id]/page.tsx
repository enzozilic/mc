import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import {
  ACTIVITY_STEPS,
  can,
  check,
  completedSteps,
  DomainError,
  formatDateTime,
  getActivity,
  listMembers,
  type ActivityState,
} from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { ACTIVITY_TONE, ToneBadge } from '@/components/sgsi/badges';
import { LinkForm, TransitionButtons, UploadForm } from '@/components/sgsi/client';
import { PatchSelect } from '@/components/registers/client';
import { CommentsSection } from '@/components/sgsi/comments-section';
import { getPageContext } from '@/lib/context';

export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="implementation" />;
  const activity = await getActivity(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === 'not_found') notFound();
    throw e;
  });
  const [t, ts, tst, ta, tr, trules] = await Promise.all([
    getTranslations('sgsi.ui'),
    getTranslations('sgsi.states'),
    getTranslations('sgsi.steps'),
    getTranslations('sgsi.actions'),
    getTranslations('roles'),
    getTranslations('rules'),
  ]);
  const tz = ctx.organization.timezone;
  const reasonFor = (perm: Parameters<typeof check>[1]) => {
    const c = check(ctx.membership.role, perm);
    return c.allowed
      ? null
      : trules('requiresRoles', { roles: c.requiredRoles.map((r) => tr(r)).join(', ') });
  };
  const writeReason = reasonFor('sgsi:write');
  const members = can(ctx.membership.role, 'members:read')
    ? (await listMembers(ctx)).members.filter((m) => m.status === 'active')
    : [];
  const done = completedSteps(activity.state);
  const tpl = activity.activityTemplate;

  return (
    <ModulePage moduleKey="implementation">
      <Link href="/implementation" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">
              {tpl.phase.number}. {tpl.phase.name}
            </p>
            <h2 className="text-xl font-semibold">{tpl.title}</h2>
            <p className="text-sm text-muted">{tpl.description}</p>
          </div>
          <ToneBadge tone={ACTIVITY_TONE[activity.state]!}>{ts(activity.state)}</ToneBadge>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted">{t('owner')}:</span>
          <PatchSelect
            url={`/api/v1/activities/${activity.id}/settings`}
            field="ownerMembershipId"
            value={activity.ownerMembershipId}
            label={t('owner')}
            emptyLabel={t('noOwner')}
            disabledReason={writeReason}
            options={members.map((m) => ({ value: m.id, label: m.user.name ?? m.user.email }))}
          />
        </div>
        <ol className="grid gap-2 sm:grid-cols-7" aria-label={t('history')}>
          {ACTIVITY_STEPS.map((s) => {
            const status =
              s.number <= done ? 'done' : s.number === activity.step ? 'current' : 'todo';
            return (
              <li
                key={s.key}
                aria-current={status === 'current' ? 'step' : undefined}
                className={`rounded-md border p-2 text-xs ${
                  status === 'done'
                    ? 'border-success/40 bg-success/10'
                    : status === 'current'
                      ? 'border-primary bg-primary/10 font-medium'
                      : 'border-border text-muted'
                }`}
              >
                {s.number}. {tst(s.key)}
              </li>
            );
          })}
        </ol>
        {activity.disabled ? (
          <p className="text-sm text-warning">
            {t('disabled')}: {activity.disabledReason}
          </p>
        ) : (
          <>
            <TransitionButtons
              activityId={activity.id}
              actions={activity.actions.map((a) => ({
                action: a.action,
                label: ta(a.action),
                allowed: a.allowed,
                requiresNote: a.requiresNote,
                disabledReason: a.allowed
                  ? null
                  : reasonFor(
                      a.action === 'approve' || a.action === 'reject' || a.action === 'reopen'
                        ? 'activities:approve'
                        : a.action === 'approve_review' || a.action === 'request_changes'
                          ? 'activities:review'
                          : 'sgsi:write',
                    ),
              }))}
            />
            {activity.state === 'awaiting_final_upload' ? (
              <UploadForm
                url={`/api/v1/activities/${activity.id}/final-document`}
                label={ta('upload_final')}
                disabledReason={writeReason}
              />
            ) : null}
          </>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="font-semibold">{t('links')}</h3>
          {activity.links.length === 0 ? (
            <p className="text-sm text-muted">{t('noLinks')}</p>
          ) : null}
          <ul className="space-y-1 text-sm">
            {activity.links.map((l) => (
              <li key={l.id}>
                <a
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  {l.title}
                </a>
              </li>
            ))}
          </ul>
          <LinkForm activityId={activity.id} disabledReason={writeReason} />
          {activity.documents.map((d) => (
            <p key={d.id} className="text-sm">
              {t('finalDocument')}:{' '}
              <Link href={`/documents/${d.id}`} className="text-primary hover:underline">
                {d.name} {d.currentVersion ? `v${d.currentVersion.versionLabel}` : ''}
              </Link>
            </p>
          ))}
        </Card>
        <Card className="space-y-3">
          <h3 className="font-semibold">{t('requirements')}</h3>
          <ul className="space-y-1 text-sm">
            {tpl.requirements.map(({ requirement: r }) => (
              <li key={r.id}>
                <span className="font-mono text-xs text-muted">{r.code}</span> {r.title}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="space-y-3">
        <h3 className="font-semibold">{t('history')}</h3>
        {activity.transitions.length === 0 ? (
          <p className="text-sm text-muted">{t('noHistory')}</p>
        ) : null}
        <ul className="space-y-2 text-sm">
          {activity.transitions.map((tr2) => (
            <li key={tr2.id}>
              <span className="text-muted">{formatDateTime(tr2.at, tz)}</span> ·{' '}
              {ts(tr2.fromState as ActivityState)} → {ts(tr2.toState as ActivityState)}
              {tr2.note ? <span className="block text-muted">“{tr2.note}”</span> : null}
            </li>
          ))}
        </ul>
      </Card>
      <CommentsSection
        ctx={ctx}
        entityType="OrgActivity"
        entityId={activity.id}
        disabledReason={reasonFor('comments:create')}
      />
    </ModulePage>
  );
}
