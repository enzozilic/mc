import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ListChecks } from 'lucide-react';
import {
  can,
  formatDateOnly,
  listAssignmentRules,
  listMembers,
  listTasks,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
} from '@atalaya/core';
import { Card, EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import {
  ActionSheet,
  Disclosure,
  EntityForm,
  RowAction,
  type FieldSpec,
} from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Tareas' };

const PRIORITY_TONE = {
  very_high: 'danger',
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
  very_low: 'neutral',
} as const;

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; category?: string; mine?: string }>;
}) {
  const ctx = await getPageContext();
  const tc = await getTranslations('common');
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="tasks" />;
  const sp = await searchParams;
  const filter = {
    status: (['pending', 'completed', 'all'] as const).find((s) => s === sp.status) ?? 'pending',
    category: TASK_CATEGORIES.find((c) => c === sp.category),
    mine: sp.mine === '1',
  };
  const [tasks, rules, members, t, reason] = await Promise.all([
    listTasks(ctx, filter),
    listAssignmentRules(ctx),
    can(ctx.membership.role, 'members:read')
      ? listMembers(ctx).then((m) => m.members)
      : Promise.resolve([]),
    getTranslations('workspace'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const manage = reason('settings:manage');
  const memberOpts = members
    .filter((m) => m.status === 'active')
    .map((m) => ({ value: m.id, label: m.user.name ?? m.user.email }));
  const catOpts = TASK_CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) }));
  const prioOpts = TASK_PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`) }));
  const fields: FieldSpec[] = [
    { name: 'title', label: t('tasks.title'), type: 'text', required: true },
    { name: 'category', label: t('tasks.category'), type: 'select', options: catOpts },
    { name: 'priority', label: t('tasks.priority'), type: 'select', options: prioOpts },
    { name: 'dueDate', label: t('tasks.dueDate'), type: 'date' },
    {
      name: 'assigneeMembershipId',
      label: t('tasks.assignee'),
      type: 'select',
      options: memberOpts,
    },
    { name: 'description', label: t('tasks.description'), type: 'textarea' },
  ];
  const href = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const next = {
      status: filter.status,
      category: filter.category,
      mine: filter.mine ? '1' : undefined,
      ...patch,
    };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    return `/tasks?${q.toString()}`;
  };
  const tab = (active: boolean) =>
    `rounded-md px-3 py-1 text-sm ${active ? 'bg-primary-soft font-medium text-primary' : 'text-muted hover:bg-surface-2'}`;

  return (
    <ModulePage
      moduleKey="tasks"
      actions={
        <>
          <RowAction url="/api/v1/tasks/sync" label={t('tasks.sync')} disabledReason={write} />
          <ActionSheet label={t('tasks.new')}>
            <EntityForm
              fields={fields}
              url="/api/v1/tasks"
              submitLabel={t('tasks.new')}
              disabledReason={write}
            />
          </ActionSheet>
        </>
      }
    >
      <nav aria-label={t('tasks.category')} className="flex flex-wrap items-center gap-1">
        {(['pending', 'completed', 'all'] as const).map((s) => (
          <Link
            key={s}
            href={href({ status: s })}
            className={tab(filter.status === s)}
            aria-current={filter.status === s ? 'page' : undefined}
          >
            {t(`tasks.${s}`)}
          </Link>
        ))}
        <span className="mx-2 h-5 w-px bg-border" aria-hidden />
        <Link
          href={href({ mine: filter.mine ? undefined : '1' })}
          className={tab(filter.mine)}
          aria-current={filter.mine ? 'page' : undefined}
        >
          {t('tasks.mine')}
        </Link>
        <span className="mx-2 h-5 w-px bg-border" aria-hidden />
        <Link href={href({ category: undefined })} className={tab(!filter.category)}>
          {t('tasks.all')}
        </Link>
        {TASK_CATEGORIES.map((c) => (
          <Link key={c} href={href({ category: c })} className={tab(filter.category === c)}>
            {t(`category.${c}`)}
          </Link>
        ))}
      </nav>
      {tasks.length === 0 ? (
        <EmptyState icon={<ListChecks />} title={t('tasks.empty')} />
      ) : (
        <Table searchLabel={tc('searchTable')} sticky>
          <thead>
            <tr>
              <Th>{t('tasks.title')}</Th>
              <Th>{t('tasks.category')}</Th>
              <Th>{t('tasks.priority')}</Th>
              <Th>{t('tasks.dueDate')}</Th>
              <Th>{t('tasks.assignee')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <tr key={task.id}>
                <Td>
                  <span className="font-medium">{task.title}</span>
                  {task.automated ? (
                    <span className="ml-2" title={t('tasks.automatedHelp')}>
                      <ToneBadge tone="primary">{t('tasks.automated')}</ToneBadge>
                    </span>
                  ) : null}
                  {task.description ? (
                    <span className="block text-xs text-muted">{task.description}</span>
                  ) : null}
                </Td>
                <Td>{t(`category.${task.category}`)}</Td>
                <Td>
                  <ToneBadge tone={PRIORITY_TONE[task.priority]}>
                    {t(`priority.${task.priority}`)}
                  </ToneBadge>
                </Td>
                <Td>
                  {formatDateOnly(task.dueDate)}
                  {task.overdue ? (
                    <span className="block">
                      <ToneBadge tone="danger">{t('tasks.overdue')}</ToneBadge>
                    </span>
                  ) : null}
                </Td>
                <Td>
                  {task.assignee
                    ? (task.assignee.user.name ?? task.assignee.user.email)
                    : t('tasks.unassigned')}
                </Td>
                <Td className="min-w-56 space-y-1">
                  {task.automated ? null : (
                    <RowAction
                      url={`/api/v1/tasks/${task.id}`}
                      method="PATCH"
                      body={{ status: task.status === 'pending' ? 'completed' : 'pending' }}
                      label={task.status === 'pending' ? t('tasks.complete') : t('tasks.reopen')}
                      variant={task.status === 'pending' ? 'primary' : 'outline'}
                      disabledReason={write}
                    />
                  )}
                  <Disclosure summary={t('tasks.edit')}>
                    <EntityForm
                      fields={
                        task.automated
                          ? fields.filter((f) =>
                              ['priority', 'dueDate', 'assigneeMembershipId'].includes(f.name),
                            )
                          : fields
                      }
                      url={`/api/v1/tasks/${task.id}`}
                      method="PATCH"
                      submitLabel={t('tasks.save')}
                      resetOnSuccess={false}
                      disabledReason={write}
                      initial={{
                        title: task.title,
                        category: task.category,
                        priority: task.priority,
                        dueDate: task.dueDate?.toISOString().slice(0, 10) ?? '',
                        assigneeMembershipId: task.assigneeMembershipId ?? '',
                        description: task.description ?? '',
                      }}
                    />
                  </Disclosure>
                  {task.automated ? null : (
                    <RowAction
                      url={`/api/v1/tasks/${task.id}`}
                      method="DELETE"
                      label={t('tasks.delete')}
                      confirm={t('tasks.confirmDelete')}
                      variant="danger"
                      disabledReason={write}
                    />
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('tasks.rules')}</h2>
        <p className="text-xs text-muted">{t('tasks.rulesHelp')}</p>
        <EntityForm
          fields={[
            {
              name: 'category',
              label: t('tasks.category'),
              type: 'select',
              required: true,
              options: catOpts,
            },
            {
              name: 'assigneeMembershipId',
              label: t('tasks.assignee'),
              type: 'select',
              options: memberOpts,
            },
            {
              name: 'defaultPriority',
              label: t('tasks.priority'),
              type: 'select',
              options: prioOpts,
            },
            {
              name: 'defaultDueDays',
              label: t('tasks.defaultDueDays'),
              type: 'number',
              min: 1,
              max: 365,
            },
          ]}
          url="/api/v1/tasks/rules"
          method="PATCH"
          submitLabel={t('tasks.saveRule')}
          disabledReason={manage}
        />
        {rules.length > 0 ? (
          <ul className="text-sm">
            {rules.map((r) => (
              <li key={r.id}>
                {t(`category.${r.category}`)} →{' '}
                {members.find((m) => m.id === r.assigneeMembershipId)?.user.name ??
                  t('tasks.unassigned')}{' '}
                · {t(`priority.${r.defaultPriority}`)}
                {r.defaultDueDays ? ` · ${r.defaultDueDays} d` : ''}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </ModulePage>
  );
}
