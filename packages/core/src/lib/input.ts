import { z } from 'zod';

/**
 * Fecha opcional desde formularios: `''` y `null` significan "sin fecha".
 * Ojo: `z.coerce.date()` convierte `null` en 1970-01-01, por eso se normaliza antes.
 * Devuelve `undefined` si el campo no vino (no tocar) y `null` para borrarlo.
 */
export const optionalDateInput = z.preprocess(
  (v) => (v === '' || v === null ? null : v),
  z.union([z.null(), z.coerce.date()]).optional(),
);

/** Fecha obligatoria: rechaza `''` y `null` en vez de convertirlos en 1970-01-01. */
export const requiredDateInput = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce.date({ error: 'Fecha obligatoria' }),
);
