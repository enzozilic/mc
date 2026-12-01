'use client';
import * as React from 'react';
import { Tooltip } from 'radix-ui';
import { Button, type ButtonProps } from './button';

/**
 * Botón que, si está deshabilitado, explica por qué (criterio de aceptación global).
 * El botón deshabilitado se envuelve en un span enfocable para que el tooltip
 * funcione con teclado y lectores de pantalla.
 */
export function ExplainedButton({
  disabledReason,
  children,
  ...props
}: ButtonProps & { disabledReason?: string | null }) {
  if (!disabledReason) return <Button {...props}>{children}</Button>;
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span tabIndex={0} aria-describedby={undefined} className="inline-flex rounded-md">
            <Button {...props} disabled aria-disabled="true" aria-label={undefined}>
              {children}
            </Button>
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            role="tooltip"
            sideOffset={6}
            className="z-50 max-w-xs rounded-md bg-fg px-3 py-2 text-xs text-bg shadow-lg"
          >
            {disabledReason}
            <Tooltip.Arrow className="fill-fg" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
