import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { ShieldCheck } from 'lucide-react';
import { formatDate } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { CONTROL_TONE, ProgressBar, ToneBadge } from '@/components/sgsi/badges';
import { AccessRequestForm } from '@/components/trust/access-request';
import { env } from '@/lib/env';
import { loadPublicTrust } from '@/lib/public-trust';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string }> };

export const metadata: Metadata = {
  // Los enlaces compartidos llevan el token en la URL: nunca indexar ni filtrar por Referer.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function PublicTrustPage({ params, searchParams }: Props) {
  const [{ slug }, { t: token }, h] = await Promise.all([params, searchParams, headers()]);
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip');
  const report = await loadPublicTrust(slug, token ?? null, {
    ip: ip ?? null,
    userAgent: h.get('user-agent'),
  });
  const [t, tc] = await Promise.all([
    getTranslations('trust.public'),
    getTranslations('sgsi.compliance'),
  ]);
  if (!report) {
    return (
      <main className="mx-auto max-w-2xl p-10 text-center">
        <p className="text-muted">{t('notFound')}</p>
      </main>
    );
  }
  const q = token ? `?t=${encodeURIComponent(token)}` : '';
  const c = report.company;
  return (
    <main id="main" className="mx-auto max-w-5xl space-y-8 p-6 md:p-10">
      <header className="flex flex-wrap items-center gap-4">
        {c.hasLogo ? (
          // eslint-disable-next-line @next/next/no-img-element -- logo servido por la ruta pública del reporte
          <img
            src={`/trust/${report.slug}/logo${q}`}
            alt=""
            className="h-14 w-auto rounded bg-white p-1"
          />
        ) : (
          <ShieldCheck aria-hidden className="size-12 text-primary" />
        )}
        <div>
          <h1 className="text-2xl font-semibold">{c.name}</h1>
          {c.description ? <p className="text-sm text-muted">{c.description}</p> : null}
          <p className="text-xs text-muted">
            {c.website ? (
              <a
                href={c.website}
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                {c.website}
              </a>
            ) : null}
            {c.website && c.contactEmail ? ' · ' : ''}
            {c.contactEmail ? (
              <a href={`mailto:${c.contactEmail}`} className="text-primary hover:underline">
                {c.contactEmail}
              </a>
            ) : null}
          </p>
        </div>
      </header>
      {report.access === 'link' ? (
        <p role="status" className="rounded-md bg-primary/10 px-3 py-2 text-sm text-primary">
          {t('sharedNote')}
        </p>
      ) : null}

      {report.frameworks.length > 0 ? (
        <section className="space-y-4" aria-labelledby="compliance">
          <h2 id="compliance" className="text-xl font-semibold">
            {t('compliance')}
          </h2>
          {report.frameworks.map((f) => (
            <Card key={f.name + f.variant} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {f.name}
                  {f.variant ? ` · ${f.variant}` : ''}
                </h3>
                <ToneBadge tone={f.status === 'certified' ? 'success' : 'primary'}>
                  {f.status === 'certified' ? t('certified') : t('inProgress')}
                </ToneBadge>
              </div>
              {f.score ? (
                <div className="space-y-1">
                  <ProgressBar percent={f.score.percent} label={f.name} />
                  <p className="text-sm text-muted">
                    {t('controlsMet', {
                      compliant: f.score.compliant,
                      applicable: f.score.applicable,
                    })}
                  </p>
                </div>
              ) : null}
              {f.themes.map((th) => (
                <details key={th.code} className="rounded-md border border-border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    {th.code} {th.title} · {th.score.percent} %
                  </summary>
                  <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                    {th.controls.map((ctl) => (
                      <li key={ctl.code} className="flex items-center justify-between gap-2">
                        <span>
                          <span className="font-mono text-xs text-muted">{ctl.code}</span>{' '}
                          {ctl.title}
                        </span>
                        <ToneBadge tone={CONTROL_TONE[ctl.status]!}>{tc(ctl.status)}</ToneBadge>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
              <p className="text-xs text-muted">{t('normNote')}</p>
            </Card>
          ))}
        </section>
      ) : null}

      {report.documents.length > 0 ? (
        <section className="space-y-3" aria-labelledby="docs">
          <h2 id="docs" className="text-xl font-semibold">
            {t('documents')}
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {report.documents.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface p-3"
              >
                <span>
                  <span className="font-medium">{d.name}</span>
                  {d.expiresAt ? (
                    <span className="block text-xs text-muted">
                      {t('validUntil')} {formatDate(d.expiresAt)}
                    </span>
                  ) : null}
                </span>
                {d.downloadable ? (
                  <a
                    href={`/trust/${report.slug}/documents/${d.id}${q}`}
                    className="text-sm text-primary hover:underline"
                    rel="noreferrer"
                  >
                    {t('download')}
                  </a>
                ) : (
                  <span className="text-right text-xs text-muted">
                    {d.visibility === 'nda' ? t('nda') : t('onRequest')}
                    {c.contactEmail ? (
                      <a
                        href={`mailto:${c.contactEmail}?subject=${encodeURIComponent(d.name)}`}
                        className="block text-primary hover:underline"
                      >
                        {t('contact')}
                      </a>
                    ) : null}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {report.categories.length > 0 ? (
        <section className="space-y-3" aria-labelledby="measures">
          <h2 id="measures" className="text-xl font-semibold">
            {t('measures')}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {report.categories.map((cat) => (
              <Card key={cat.name} className="space-y-2">
                <h3 className="font-medium">{cat.name}</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {cat.items.map((i) => (
                    <li key={i.title}>
                      {i.title}
                      {i.body ? <span className="block text-xs text-muted">{i.body}</span> : null}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {report.faqs.length > 0 ? (
        <section className="space-y-3" aria-labelledby="faqs">
          <h2 id="faqs" className="text-xl font-semibold">
            {t('faqs')}
          </h2>
          {report.faqs.map((f) => (
            <details key={f.question} className="rounded-md border border-border bg-surface p-3">
              <summary className="cursor-pointer font-medium">{f.question}</summary>
              <p className="mt-2 whitespace-pre-line text-sm text-muted">{f.answer}</p>
            </details>
          ))}
        </section>
      ) : null}
      {report.access === 'public' ? (
        <section className="space-y-3" aria-labelledby="request-access">
          <h2 id="request-access" className="text-xl font-semibold">
            {t('requestTitle')}
          </h2>
          <p className="text-sm text-muted">{t('requestHint')}</p>
          <Card>
            <AccessRequestForm slug={report.slug} nda={report.nda} />
          </Card>
        </section>
      ) : null}
      <footer className="pt-6 text-center text-xs text-muted">
        {t('poweredBy', { app: env.appName })}
      </footer>
    </main>
  );
}
