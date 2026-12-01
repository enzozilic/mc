import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTenantModels, TENANT_MODELS } from '../src/tenant-models';

describe('registro de modelos tenant', () => {
  it('TENANT_MODELS coincide exactamente con los modelos que tienen organizationId', () => {
    const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
    expect([...TENANT_MODELS].sort()).toEqual(parseTenantModels(schema).sort());
  });
});
