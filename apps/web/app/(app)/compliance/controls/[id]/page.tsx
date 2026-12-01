import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { can, DomainError, formatDateOnly, getControlEvidence } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { Disclosure, EntityForm, RowAction, type FieldSpec } from '@/components/registers/client';
import { CONTROL_TONE, ToneBadge } from '@/components/sgsi/badges';
import { UploadForm } from '@/components/sgsi/client';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

const EV_TONE = {
  valid: 'success',
  expiring: 'warning',
  invalid: 'danger',
  missing: 'neutral',
} as const;
const isPast = (d: Date | null) => d !== null && d.getTime() < Date.now();

export default async function ControlEvidencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="compliance" />;
  const data = await getControlEvidence(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === 'not_found') notFound();
    throw e;
  });
  const [t, tc, tav, reason] = await Promise.all([
    getTranslations('controlEvidence'),
    getTranslations('sgsi.compliance'),
    getTranslations('auditView'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const approve = reason('activities:approve');
  const coverOpts = data.evidences.map((e) => ({ value: e.id, label: `${e.code} · ${e.title}` }));
  const fields: FieldSpec[] = [
    { name: 'title', label: t('titleField'), type: 'text', required: true },
    { name: 'evidenceRequirementId', label: t('covers'), type: 'select', options: coverOpts },
    { name: 'validUntil', label: t('validUntil'), type: 'date' },
    { name: 'description', label: t('description'), type: 'textarea' },
  ];
  const r = data.requirement;
  return (
    <ModulePage moduleKey="compliance">
      <Link href="/compliance" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">
          <span className="font-mono text-sm text-muted">{r.code}</span> {r.title}
        </h2>
        <ToneBadge tone={CONTROL_TONE[data.status]!}>{tc(data.status)}</ToneBadge>
      </div>

      <Card className="space-y-2">
        <h3 className="font-semibold">{t('required')}</h3>
        <ul className="space-y-1 text-sm">
          {data.evidences.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className="font-mono text-xs text-muted">{e.code}</span> {e.title}{' '}
                <span className="text-xs text-muted">· {tav(`sourceType.${e.sourceType}`)}</span>
              </span>
              <ToneBadge tone={EV_TONE[e.status]}>{tav(`evStatus.${e.status}`)}</ToneBadge>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3">
        <h3 className="font-semibold">{t('suggestions')}</h3>
        <p className="text-xs text-muted">{t('suggestionsHelp')}</p>
        <ul className="space-y-2">
          {data.suggestions.map((s) => (
            <li key={s.key}>
              <Disclosure summary={`${s.title}${s.used ? ` · ${t('used')}` : ''}`}>
                <EntityForm
                  fields={fields}
                  url={`/api/v1/controls/${r.id}/evidence`}
                  submitLabel={t('create')}
                  initial={{ title: s.title }}
                  extraBody={{ suggestionKey: s.key }}
                  disabledReason={write}
                />
              </Disclosure>
            </li>
          ))}
          <li>
            <Disclosure summary={t('newFree')}>
              <EntityForm
                fields={fields}
                url={`/api/v1/controls/${r.id}/evidence`}
                submitLabel={t('create')}
                disabledReason={write}
              />
            </Disclosure>
          </li>
        </ul>
      </Card>

      <section className="space-y-3" aria-labelledby="uploaded">
        <h3 id="uploaded" className="text-lg font-semibold">
          {t('uploaded')}
        </h3>
        {data.uploads.length === 0 ? <p className="text-sm text-muted">{t('empty')}</p> : null}
        {data.uploads.map((u) => {
          const covers = data.evidences.find((e) => e.id === u.evidenceRequirementId);
          const expired = isPast(u.validUntil);
          return (
            <Card key={u.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="font-medium">{u.title}</h4>
                  <p className="text-xs text-muted">
                    {covers ? `${t('covers')}: ${covers.code}` : t('coversNone')}
                    {u.validUntil ? ` · ${t('validUntil')}: ${formatDateOnly(u.validUntil)}` : ''}
                  </p>
                  {u.description ? (
                    <p className="whitespace-pre-line text-sm text-muted">{u.description}</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <ToneBadge tone={u.status === 'approved' && !expired ? 'success' : 'neutral'}>
                    {expired ? t('expired') : t(`status.${u.status}`)}
                  </ToneBadge>
                </div>
              </div>
              {u.files.length === 0 ? (
                <p className="text-xs text-muted">{t('noFiles')}</p>
              ) : (
                <ul className="flex flex-wrap gap-3">
                  {u.files.map(({ file: f }) => {
                    const src = `/api/v1/control-evidence/${u.id}/files/${f.id}`;
                    const image = f.mimeType === 'image/png' || f.mimeType === 'image/jpeg';
                    return (
                      <li key={f.id} className="w-40 space-y-1 text-xs">
                        <a href={src} target="_blank" rel="noopener noreferrer" className="block">
                          {image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- archivo privado servido por la API con sesión
                            <img
                              src={src}
                              alt={f.fileName}
                              className="h-28 w-40 rounded border border-border object-cover"
                            />
                          ) : (
                            <span className="flex h-28 w-40 items-center justify-center rounded border border-border bg-surface-2">
                              PDF / archivo
                            </span>
                          )}
                        </a>
                        <span className="block truncate" title={f.fileName}>
                          {f.fileName}
                        </span>
                        <RowAction
                          url={`${src}`}
                          method="DELETE"
                          label={t('removeFile')}
                          disabledReason={write}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
              <UploadForm
                url={`/api/v1/control-evidence/${u.id}/files`}
                label={t('addFile')}
                disabledReason={write}
              />
              <div className="flex flex-wrap items-start gap-2">
                <RowAction
                  url={`/api/v1/control-evidence/${u.id}/approval`}
                  body={{ approved: u.status !== 'approved' }}
                  label={u.status === 'approved' ? t('unapprove') : t('approve')}
                  variant={u.status === 'approved' ? 'outline' : 'primary'}
                  disabledReason={approve}
                />
                <RowAction
                  url={`/api/v1/control-evidence/${u.id}`}
                  method="DELETE"
                  label={t('delete')}
                  confirm={t('confirmDelete')}
                  variant="danger"
                  disabledReason={write}
                />
              </div>
              <Disclosure summary={t('edit')}>
                <EntityForm
                  fields={fields}
                  url={`/api/v1/control-evidence/${u.id}`}
                  method="PATCH"
                  submitLabel={t('save')}
                  resetOnSuccess={false}
                  initial={{
                    title: u.title,
                    evidenceRequirementId: u.evidenceRequirementId ?? '',
                    validUntil: u.validUntil?.toISOString().slice(0, 10) ?? '',
                    description: u.description ?? '',
                  }}
                  disabledReason={write}
                />
              </Disclosure>
              <p className="text-xs text-muted">{t('approvedHint')}</p>
            </Card>
          );
        })}
      </section>
    </ModulePage>
  );
}
