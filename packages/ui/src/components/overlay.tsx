'use client';
import * as React from 'react';
import { Dialog as D, DropdownMenu as M } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '../cn';

/* ── Dialog / Sheet ─────────────────────────────────────────────────────── */

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

interface PanelProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeLabel?: string;
  className?: string;
}

function Header({
  title,
  description,
  closeLabel,
}: Pick<PanelProps, 'title' | 'description' | 'closeLabel'>) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
      <div className="min-w-0 space-y-1">
        <D.Title className="text-base font-semibold">{title}</D.Title>
        {description ? (
          <D.Description className="text-sm text-muted">{description}</D.Description>
        ) : (
          <D.Description className="sr-only">{title}</D.Description>
        )}
      </div>
      <D.Close
        aria-label={closeLabel ?? 'Cerrar'}
        className="-m-1 grid size-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-fg"
      >
        <X aria-hidden className="size-4" />
      </D.Close>
    </div>
  );
}

/** Modal centrado para confirmaciones y tareas cortas. */
export function DialogContent({
  title,
  description,
  children,
  footer,
  closeLabel,
  className,
}: PanelProps) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 animate-fade-in bg-overlay backdrop-blur-[2px]" />
      <D.Content
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 animate-scale-in flex-col rounded-xl border border-border bg-surface shadow-lg focus:outline-none',
          className,
        )}
      >
        <Header title={title} description={description} closeLabel={closeLabel} />
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>
        ) : null}
      </D.Content>
    </D.Portal>
  );
}

/** Panel lateral (hoja inferior en móvil) para formularios de alta y edición. */
export function SheetContent({
  title,
  description,
  children,
  footer,
  closeLabel,
  className,
}: PanelProps) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 animate-fade-in bg-overlay backdrop-blur-[2px]" />
      <D.Content
        className={cn(
          'fixed z-50 flex flex-col border-border bg-surface shadow-lg focus:outline-none',
          'inset-x-0 bottom-0 max-h-[92vh] animate-slide-in-up rounded-t-xl border-t',
          'sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:w-full sm:max-w-xl sm:animate-slide-in-right sm:rounded-none sm:border-t-0 sm:border-l',
          className,
        )}
      >
        <Header title={title} description={description} closeLabel={closeLabel} />
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>
        ) : null}
      </D.Content>
    </D.Portal>
  );
}

/* ── Menú desplegable ───────────────────────────────────────────────────── */

export const DropdownMenu = M.Root;
export const DropdownMenuTrigger = M.Trigger;

export function DropdownMenuContent({
  children,
  align = 'end',
  className,
}: {
  children: React.ReactNode;
  align?: 'start' | 'end' | 'center';
  className?: string;
}) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={6}
        className={cn(
          'z-50 min-w-48 animate-scale-in rounded-lg border border-border bg-surface p-1 shadow-md',
          className,
        )}
      >
        {children}
      </M.Content>
    </M.Portal>
  );
}

const itemClass =
  'flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-fg outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-muted';

export const DropdownMenuItem = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof M.Item> & { destructive?: boolean }
>(({ className, destructive, ...props }, ref) => (
  <M.Item
    ref={ref}
    className={cn(
      itemClass,
      destructive && 'text-danger data-[highlighted]:bg-danger-soft [&_svg]:text-danger',
      className,
    )}
    {...props}
  />
));
DropdownMenuItem.displayName = 'DropdownMenuItem';

export function DropdownMenuSeparator() {
  return <M.Separator className="my-1 h-px bg-border" />;
}

export function DropdownMenuLabel({ children }: { children: React.ReactNode }) {
  return <M.Label className="px-2.5 py-1.5 text-xs font-medium text-muted">{children}</M.Label>;
}
