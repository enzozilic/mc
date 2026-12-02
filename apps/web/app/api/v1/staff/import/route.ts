import { DomainError, importStaff } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { readUploadForm } from '@/lib/storage';

const MAX_CSV_BYTES = 2 * 1024 * 1024;

/** CSV o XLSX de personal. `?apply=1` importa; sin él devuelve solo la vista previa. */
export const POST = withContext(
  'sgsi:write',
  async (req, ctx) => {
    const file = await readUploadForm(req);
    if (file.size > MAX_CSV_BYTES) throw new DomainError('validation', 'file_too_large');
    const apply = new URL(req.url).searchParams.get('apply') === '1';
    return importStaff(ctx, new Uint8Array(await file.arrayBuffer()), { dryRun: !apply });
  },
  { limit: 20 },
);
