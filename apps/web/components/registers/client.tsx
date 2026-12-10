'use client';

import { createContext, useContext, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight, Ellipsis, Plus } from 'lucide-react';
import {
  Button,
  type ButtonProps,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  ExplainedButton,
  FieldError,
  Input,
  Label,
  Select,
  SheetContent,
  Textarea,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@atalaya/ui';
import { useApi } from '@/components/sgsi/client';

export type FieldSpec =
  | {
      name: string;
      label: string;
      type: 'text' | 'email' | 'date' | 'url' | 'number' | 'password';
      required?: boolean;
      min?: number;
      max?: number;
      /** Para decimales (p. ej. 0.1); por defecto el navegador exige enteros. */
      step?: number;
    }
  | { name: string; label: string; type: 'textarea'; required?: boolean }
  | {
      name: string;
      label: string;
      type: 'select';
      options: { value: string; label: string }[];
      required?: boolean;
    }
  | {
      name: string;
      label: string;
      type: 'multiselect';
      options: { value: string; label: string }[];
    }
  | { name: string; label: string; type: 'checkbox' }
  /** Lista separada por comas → string[] (p. ej. códigos de control "8.24, 5.15"). */
  | { name: string; label: string; type: 'list'; placeholder?: string };

type Values = Record<string, string | string[] | boolean>;

function toBody(fields: FieldSpec[], values: Values) {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.name];
    if (f.type === 'number') body[f.name] = v === '' || v === undefined ? null : Number(v);
    else if (f.type === 'list')
      body[f.name] = String(v ?? '')
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    else if (f.type === 'select' || f.type === 'date' || f.type === 'url')
      body[f.name] = v === '' || v === undefined ? null : v;
    else body[f.name] = v;
  }
  return body;
}

/** Formulario declarativo que envía JSON a la API y refresca la página. */
export function EntityForm({
  fields,
  url,
  method = 'POST',
  submitLabel,
  initial = {},
  disabledReason,
  resetOnSuccess = true,
  extraBody,
}: {
  /** Campos fijos que se envían además de los del formulario. */
  extraBody?: Record<string, unknown>;
  fields: FieldSpec[];
  url: string;
  method?: 'POST' | 'PATCH';
  submitLabel: string;
  initial?: Values;
  disabledReason: string | null;
  resetOnSuccess?: boolean;
}) {
  const { call, pending, error } = useApi();
  const sheet = useContext(SheetContext);
  const [values, setValues] = useState<Values>(initial);
  const set = (k: string, v: Values[string]) => setValues((s) => ({ ...s, [k]: v }));
  const id = (f: FieldSpec) => `${url.replace(/\W/g, '-')}-${f.name}`;
  return (
    <form
      className={sheet ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'}
      onSubmit={(e) => {
        e.preventDefault();
        call(method, url, { ...extraBody, ...toBody(fields, values) }, () => {
          if (resetOnSuccess) setValues(initial);
          sheet?.close();
        });
      }}
    >
      {fields.map((f) => (
        <div
          key={f.name}
          className={
            f.type === 'textarea' || f.type === 'multiselect'
              ? 'col-span-full space-y-1.5'
              : 'space-y-1.5'
          }
        >
          {f.type === 'checkbox' ? (
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input
                type="checkbox"
                checked={Boolean(values[f.name])}
                onChange={(e) => set(f.name, e.target.checked)}
              />
              {f.label}
            </label>
          ) : (
            <Label htmlFor={id(f)} required={'required' in f && f.required}>
              {f.label}
            </Label>
          )}
          {f.type === 'select' ? (
            <Select
              id={id(f)}
              value={String(values[f.name] ?? '')}
              required={f.required}
              onChange={(e) => set(f.name, e.target.value)}
            >
              <option value="">—</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          ) : f.type === 'multiselect' ? (
            <div
              id={id(f)}
              role="group"
              aria-label={f.label}
              className="max-h-52 space-y-1 overflow-y-auto rounded-md border border-border bg-surface p-2 text-sm"
            >
              {f.options.length === 0 ? (
                <p className="text-muted">—</p>
              ) : (
                f.options.map((o) => {
                  const selected = (values[f.name] as string[] | undefined) ?? [];
                  return (
                    <label key={o.value} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selected.includes(o.value)}
                        onChange={(e) =>
                          set(
                            f.name,
                            e.target.checked
                              ? [...selected, o.value]
                              : selected.filter((v) => v !== o.value),
                          )
                        }
                      />
                      {o.label}
                    </label>
                  );
                })
              )}
            </div>
          ) : f.type === 'textarea' ? (
            <Textarea
              id={id(f)}
              value={String(values[f.name] ?? '')}
              required={f.required}
              onChange={(e) => set(f.name, e.target.value)}
            />
          ) : f.type === 'checkbox' ? null : (
            <Input
              id={id(f)}
              type={f.type === 'list' ? 'text' : f.type}
              autoComplete={f.type === 'password' ? 'off' : undefined}
              placeholder={f.type === 'list' ? f.placeholder : undefined}
              min={'min' in f ? f.min : undefined}
              max={'max' in f ? f.max : undefined}
              step={'step' in f ? f.step : undefined}
              required={'required' in f ? f.required : undefined}
              value={String(values[f.name] ?? '')}
              onChange={(e) => set(f.name, e.target.value)}
            />
          )}
        </div>
      ))}
      <div
        className={
          sheet
            ? 'col-span-full flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end'
            : 'col-span-full flex flex-wrap items-center gap-3'
        }
      >
        <FieldError>{error}</FieldError>
        <ExplainedButton type="submit" loading={pending} disabledReason={disabledReason}>
          {submitLabel}
        </ExplainedButton>
      </div>
    </form>
  );
}

/** Botón de acción sobre una fila; pide confirmación si `confirm` está definido. */
export function RowAction({
  url,
  method = 'POST',
  label,
  body,
  confirm,
  disabledReason,
  variant = 'outline',
}: {
  url: string;
  method?: 'POST' | 'DELETE' | 'PATCH';
  label: string;
  body?: Record<string, unknown>;
  confirm?: string;
  disabledReason: string | null;
  variant?: 'outline' | 'danger' | 'primary' | 'secondary' | 'ghost';
}) {
  const { call, pending, error } = useApi();
  const t = useTranslations('common');
  const [asking, setAsking] = useState(false);
  const run = () => call(method, url, body ?? (method === 'DELETE' ? undefined : {}));
  return (
    <span className="inline-flex flex-col gap-1">
      <ExplainedButton
        size="sm"
        variant={variant}
        loading={pending}
        disabledReason={disabledReason}
        onClick={() => (confirm ? setAsking(true) : run())}
      >
        {label}
      </ExplainedButton>
      <FieldError>{error}</FieldError>
      {confirm ? (
        <Dialog open={asking} onOpenChange={setAsking}>
          <DialogContent
            title={label}
            closeLabel={t('close')}
            footer={
              <>
                <DialogClose asChild>
                  <Button variant="secondary">{t('cancel')}</Button>
                </DialogClose>
                <Button
                  variant={variant === 'danger' ? 'danger' : 'primary'}
                  onClick={() => {
                    setAsking(false);
                    run();
                  }}
                >
                  {label}
                </Button>
              </>
            }
          >
            <p className="text-sm text-muted">{confirm}</p>
          </DialogContent>
        </Dialog>
      ) : null}
    </span>
  );
}

/** Acción que necesita un dato (fecha de baja, URL de evidencia…) antes de enviarse. */
export function PromptAction({
  url,
  label,
  field,
  inputType,
  disabledReason,
  body,
}: {
  url: string;
  label: string;
  field: string;
  inputType: 'date' | 'url';
  disabledReason: string | null;
  /** Campos fijos que se envían junto al valor ingresado. */
  body?: Record<string, unknown>;
}) {
  const t = useTranslations('common');
  const { call, pending, error } = useApi();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(
    inputType === 'date' ? new Date().toISOString().slice(0, 10) : '',
  );
  if (!open) {
    return (
      <ExplainedButton
        size="sm"
        variant="outline"
        disabledReason={disabledReason}
        onClick={() => setOpen(true)}
      >
        {label}
      </ExplainedButton>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        call('POST', url, { ...body, [field]: value || null }, () => setOpen(false));
      }}
    >
      <Input
        aria-label={label}
        type={inputType}
        className="h-8 w-48"
        value={value}
        required={inputType === 'date'}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button size="sm" type="submit" disabled={pending}>
        {label}
      </Button>
      <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)}>
        {t('cancel')}
      </Button>
      <FieldError>{error}</FieldError>
    </form>
  );
}

interface Preview {
  valid: { line: number; email: string; firstName: string; lastName: string }[];
  errors: { line: number; message: string }[];
  created: number;
  updated: number;
  applied: boolean;
}

/** Importación CSV en dos pasos: vista previa con errores por línea → aplicar. */
export function CsvImport({ url, disabledReason }: { url: string; disabledReason: string | null }) {
  const t = useTranslations('registers');
  const tc = useTranslations('common');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send(apply: boolean) {
    if (!file) return;
    setPending(true);
    setError(null);
    const fd = new FormData();
    fd.set('file', file);
    const res = await fetch(`${url}${apply ? '?apply=1' : ''}`, { method: 'POST', body: fd });
    setPending(false);
    if (!res.ok) return setError(tc('error'));
    const data = (await res.json()) as Preview;
    setPreview(data);
    if (data.applied) window.location.reload();
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t('importHelp')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-label={t('csvFile')}
          className="text-sm"
          disabled={!!disabledReason}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setPreview(null);
          }}
        />
        <ExplainedButton
          variant="outline"
          disabled={!file || pending}
          disabledReason={disabledReason}
          onClick={() => send(false)}
        >
          {t('preview')}
        </ExplainedButton>
        {preview && preview.errors.length === 0 && preview.valid.length > 0 ? (
          <Button disabled={pending} onClick={() => send(true)}>
            {t('applyImport', { count: preview.valid.length })}
          </Button>
        ) : null}
      </div>
      <FieldError>{error}</FieldError>
      {preview ? (
        <div className="text-sm" role="status">
          <p>
            {t('previewSummary', { valid: preview.valid.length, errors: preview.errors.length })}
          </p>
          {preview.errors.length > 0 ? (
            <ul className="mt-1 list-disc pl-5 text-danger">
              {preview.errors.slice(0, 20).map((e) => (
                <li key={`${e.line}-${e.message}`}>
                  {t('lineError', { line: e.line, message: e.message })}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface Diff {
  added: string[];
  removed: string[];
  changed: { code: string; fields: { field: string; before: unknown; after: unknown }[] }[];
}

/** Guardar versión, comparar con la actual y descargar CSV. */
export function MatrixVersions({
  matrix,
  versions,
  disabledReason,
}: {
  matrix: 'assets' | 'risks' | 'access';
  versions: { version: number; label: string }[];
  disabledReason: string | null;
}) {
  const t = useTranslations('registers');
  const { call, pending, error } = useApi();
  const [from, setFrom] = useState(versions[0]?.version ?? 0);
  const [diff, setDiff] = useState<Diff | null>(null);
  const fmt = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ExplainedButton
          size="sm"
          variant="outline"
          disabled={pending}
          disabledReason={disabledReason}
          onClick={() => call('POST', `/api/v1/matrices/${matrix}/snapshots`, {})}
        >
          {t('saveVersion')}
        </ExplainedButton>
        <a
          className="text-sm text-primary hover:underline"
          href={`/api/v1/matrices/${matrix}/export`}
        >
          {t('downloadCsv')}
        </a>
        <a
          className="text-sm text-primary hover:underline"
          href={`/api/v1/matrices/${matrix}/export?format=xlsx`}
        >
          {t('downloadXlsx')}
        </a>
        {versions.length > 0 ? (
          <>
            <Select
              aria-label={t('compareWith')}
              className="h-8 w-56"
              value={from}
              onChange={(e) => setFrom(Number(e.target.value))}
            >
              {versions.map((v) => (
                <option key={v.version} value={v.version}>
                  {v.label}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const res = await fetch(`/api/v1/matrices/${matrix}/compare?from=${from}`);
                if (res.ok) setDiff((await res.json()) as Diff);
              }}
            >
              {t('compareWithCurrent')}
            </Button>
            <a
              className="text-sm text-primary hover:underline"
              href={`/api/v1/matrices/${matrix}/export?version=${from}`}
            >
              {t('downloadVersion')}
            </a>
          </>
        ) : null}
      </div>
      <FieldError>{error}</FieldError>
      {diff ? (
        <div className="space-y-1 text-sm" role="status">
          {diff.added.length + diff.removed.length + diff.changed.length === 0 ? (
            <p>{t('noChanges')}</p>
          ) : null}
          {diff.added.length > 0 ? <p className="text-success">+ {diff.added.join(', ')}</p> : null}
          {diff.removed.length > 0 ? (
            <p className="text-danger">− {diff.removed.join(', ')}</p>
          ) : null}
          {diff.changed.map((c) => (
            <p key={c.code}>
              <span className="font-mono text-xs">{c.code}</span>:{' '}
              {c.fields.map((f) => `${f.field} ${fmt(f.before)} → ${fmt(f.after)}`).join('; ')}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Ítems colapsables (detalle/edición) sin depender de un diálogo modal. */
export function Disclosure({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-lg border border-border bg-surface shadow-xs [&[open]>summary]:border-b [&[open]>summary]:border-border">
      <summary className="flex list-none items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-fg transition-colors hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="size-4 text-muted transition-transform duration-200 group-open:rotate-90"
        />
        {summary}
      </summary>
      <div className="animate-fade-in p-4">{children}</div>
    </details>
  );
}

const SheetContext = createContext<{ close: () => void } | null>(null);

/**
 * Acción que abre un panel lateral (hoja inferior en móvil) con un formulario.
 * El EntityForm de adentro cierra el panel al guardar con éxito.
 */
export function ActionSheet({
  label,
  title,
  description,
  children,
  variant = 'primary',
  icon = 'plus',
  size = 'md',
}: {
  label: string;
  title?: string;
  description?: string;
  children: React.ReactNode;
  variant?: ButtonProps['variant'];
  icon?: 'plus' | 'none';
  size?: ButtonProps['size'];
}) {
  const [open, setOpen] = useState(false);
  const tc = useTranslations('common');
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} size={size}>
          {icon === 'plus' ? <Plus aria-hidden /> : null}
          {label}
        </Button>
      </DialogTrigger>
      <SheetContent title={title ?? label} description={description} closeLabel={tc('close')}>
        <SheetContext.Provider value={{ close: () => setOpen(false) }}>
          {children}
        </SheetContext.Provider>
      </SheetContent>
    </Dialog>
  );
}

/** Select que guarda al cambiar (PATCH con `{ [field]: valor }`; vacío = null). */
export function PatchSelect({
  url,
  field,
  value,
  options,
  label,
  emptyLabel,
  disabledReason,
}: {
  url: string;
  field: string;
  value: string | null;
  options: { value: string; label: string }[];
  label: string;
  /** Sin `emptyLabel` no se ofrece la opción vacía (valor obligatorio). */
  emptyLabel?: string;
  disabledReason: string | null;
}) {
  const { call, pending, error } = useApi();
  return (
    <span className="inline-flex flex-col gap-1">
      <Select
        aria-label={label}
        className="h-8 w-48"
        value={value ?? ''}
        disabled={pending || !!disabledReason}
        title={disabledReason ?? undefined}
        onChange={(e) => call('PATCH', url, { [field]: e.target.value || null })}
      >
        {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      <FieldError>{error}</FieldError>
    </span>
  );
}

type MenuItem = {
  label: string;
  url: string;
  method?: 'POST' | 'DELETE' | 'PATCH';
  body?: Record<string, unknown>;
  confirm?: string;
  destructive?: boolean;
};

/**
 * Menú «⋯» de acciones secundarias de una fila. La confirmación vive fuera del menú
 * para que no se desmonte al cerrarlo.
 */
export function RowMenu({
  items,
  label,
  disabledReason,
}: {
  items: MenuItem[];
  /** Nombre accesible del botón, p. ej. «Más acciones para CRM ventas». */
  label: string;
  disabledReason: string | null;
}) {
  const t = useTranslations('common');
  const { call, pending, error } = useApi();
  const [asking, setAsking] = useState<MenuItem | null>(null);
  const run = (it: MenuItem) =>
    call(it.method ?? 'POST', it.url, it.body ?? (it.method === 'DELETE' ? undefined : {}));
  return (
    <span className="inline-flex flex-col gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            title={disabledReason ?? label}
            loading={pending}
            disabled={!!disabledReason}
          >
            {pending ? null : <Ellipsis aria-hidden />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {items.map((it) => (
            <DropdownMenuItem
              key={it.label}
              destructive={it.destructive}
              onSelect={() => (it.confirm ? setAsking(it) : run(it))}
            >
              {it.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <FieldError>{error}</FieldError>
      <Dialog open={!!asking} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent
          title={asking?.label ?? ''}
          closeLabel={t('close')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">{t('cancel')}</Button>
              </DialogClose>
              <Button
                variant={asking?.destructive ? 'danger' : 'primary'}
                onClick={() => {
                  if (asking) run(asking);
                  setAsking(null);
                }}
              >
                {asking?.label}
              </Button>
            </>
          }
        >
          <p className="text-sm text-muted">{asking?.confirm}</p>
        </DialogContent>
      </Dialog>
    </span>
  );
}
