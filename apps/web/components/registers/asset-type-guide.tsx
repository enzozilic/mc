import { getTranslations } from 'next-intl/server';

/** Explica cada tipo de activo con ejemplos, para clasificar sin dudas. */
export async function AssetTypeGuide({ types }: { types: readonly string[] }) {
  const t = await getTranslations('registers');
  return (
    <details className="pt-2 text-sm">
      <summary className="cursor-pointer text-primary">{t('assetTypeGuide')}</summary>
      <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-[max-content_1fr]">
        {types.map((type) => (
          <div key={type} className="contents">
            <dt className="font-medium">{t(`assetType.${type}`)}</dt>
            <dd className="text-muted">{t(`assetTypeHelp.${type}`)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
