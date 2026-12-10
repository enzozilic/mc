import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createMailProvider, FileProvider, invitationEmail, readFileOutbox } from '../src';

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('email', () => {
  it('FileProvider guarda y readFileOutbox filtra por destinatario', async () => {
    dir = await mkdtemp(join(tmpdir(), 'mail-'));
    const p = new FileProvider(dir);
    await p.send({ to: 'a@x.cl', subject: 'Uno', html: '', text: '' });
    await p.send({ to: 'b@x.cl', subject: 'Dos', html: '', text: '' });
    const msgs = await readFileOutbox(dir, 'A@x.cl');
    expect(msgs.map((m) => m.subject)).toEqual(['Uno']);
  });

  it('la plantilla de invitación escapa HTML', () => {
    const m = invitationEmail({
      appName: 'Panoptes',
      to: 'a@x.cl',
      url: 'http://x/i/t',
      organizationName: '<script>',
      inviterName: 'Ana',
      role: 'editor',
    });
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
    expect(m.text).toContain('Editor');
  });

  it('elige proveedor por variable de entorno', () => {
    expect(createMailProvider({ MAIL_PROVIDER: 'file', MAIL_FILE_DIR: '/tmp/x' }).name).toBe(
      'file',
    );
    expect(createMailProvider({ MAIL_PROVIDER: 'smtp' }).name).toBe('smtp');
    expect(() => createMailProvider({ MAIL_PROVIDER: 'resend' })).toThrow(/RESEND_API_KEY/);
  });
});
