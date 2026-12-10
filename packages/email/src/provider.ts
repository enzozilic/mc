import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface MailProvider {
  readonly name: string;
  send(message: MailMessage): Promise<void>;
}

export class SmtpProvider implements MailProvider {
  readonly name = 'smtp';
  private transport;
  constructor(
    url: string,
    private from: string,
  ) {
    this.transport = nodemailer.createTransport(url);
  }
  async send(m: MailMessage) {
    await this.transport.sendMail({
      from: this.from,
      to: m.to,
      subject: m.subject,
      html: m.html,
      text: m.text,
    });
  }
}

export class ResendProvider implements MailProvider {
  readonly name = 'resend';
  constructor(
    private apiKey: string,
    private from: string,
  ) {}
  async send(m: MailMessage) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [m.to],
        subject: m.subject,
        html: m.html,
        text: m.text,
      }),
    });
    if (!res.ok) throw new Error(`Resend respondió ${res.status}`);
  }
}

/** Escribe cada correo como JSON en un directorio. Pensado para tests y e2e. */
export class FileProvider implements MailProvider {
  readonly name = 'file';
  readonly dir: string;
  constructor(dir: string) {
    this.dir = resolve(dir);
  }
  async send(m: MailMessage) {
    await mkdir(this.dir, { recursive: true });
    const file = join(this.dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
    await writeFile(file, JSON.stringify({ ...m, sentAt: new Date().toISOString() }, null, 2));
  }
}

/** Lee los correos guardados por FileProvider para un destinatario (más reciente primero). */
export async function readFileOutbox(
  dir: string,
  to?: string,
): Promise<(MailMessage & { sentAt: string })[]> {
  let names: string[] = [];
  try {
    names = await readdir(resolve(dir));
  } catch {
    return [];
  }
  const all = await Promise.all(
    names
      .filter((n) => n.endsWith('.json'))
      .map(async (n) => JSON.parse(await readFile(join(resolve(dir), n), 'utf8'))),
  );
  return all
    .filter((m) => !to || m.to.toLowerCase() === to.toLowerCase())
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}

export function createMailProvider(env: NodeJS.ProcessEnv = process.env): MailProvider {
  const from = env.MAIL_FROM ?? 'Panoptes <no-reply@panoptes.local>';
  switch (env.MAIL_PROVIDER ?? 'smtp') {
    case 'resend':
      if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY no está definida');
      return new ResendProvider(env.RESEND_API_KEY, from);
    case 'file':
      return new FileProvider(env.MAIL_FILE_DIR ?? '.mail-outbox');
    case 'smtp':
    default:
      return new SmtpProvider(env.SMTP_URL ?? 'smtp://localhost:1025', from);
  }
}
