import type { MailMessage } from './provider';

export function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

function layout(
  appName: string,
  title: string,
  body: string,
  cta?: { label: string; url: string },
) {
  const button = cta
    ? `<p style="margin:28px 0"><a href="${escapeHtml(cta.url)}" style="background:#0f4c5c;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">${escapeHtml(cta.label)}</a></p>
       <p style="font-size:12px;color:#64748b">Si el botón no funciona, copia este enlace:<br>${escapeHtml(cta.url)}</p>`
    : '';
  return `<!doctype html><html lang="es"><body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f4f6f8;padding:24px;color:#0f172a">
  <div style="max-width:520px;margin:auto;background:#fff;border-radius:12px;padding:32px">
    <p style="font-weight:700;color:#0f4c5c;margin:0 0 16px">${escapeHtml(appName)}</p>
    <h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>
    ${body}${button}
  </div></body></html>`;
}

export function magicLinkEmail(p: { appName: string; to: string; url: string }): MailMessage {
  const subject = `Tu enlace de acceso a ${p.appName}`;
  return {
    to: p.to,
    subject,
    html: layout(
      p.appName,
      'Inicia sesión',
      `<p>Usa este enlace para entrar. Vence en 24 horas y solo sirve una vez.</p>`,
      { label: 'Iniciar sesión', url: p.url },
    ),
    text: `Inicia sesión en ${p.appName}: ${p.url}\nEl enlace vence en 24 horas y solo sirve una vez.`,
  };
}

export const ROLE_LABELS_ES: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  editor: 'Editor',
  viewer: 'Lector',
  sales: 'Ventas',
  consultant: 'Consultor',
  auditor: 'Auditor externo',
};

export function invitationEmail(p: {
  appName: string;
  to: string;
  url: string;
  organizationName: string;
  inviterName: string;
  role: string;
}): MailMessage {
  const role = ROLE_LABELS_ES[p.role] ?? p.role;
  return {
    to: p.to,
    subject: `${p.inviterName} te invitó a ${p.organizationName} en ${p.appName}`,
    html: layout(
      p.appName,
      `Te invitaron a ${p.organizationName}`,
      `<p><strong>${escapeHtml(p.inviterName)}</strong> te invitó a unirte a <strong>${escapeHtml(p.organizationName)}</strong> con el rol <strong>${escapeHtml(role)}</strong>.</p><p>La invitación vence en 7 días.</p>`,
      { label: 'Aceptar invitación', url: p.url },
    ),
    text: `${p.inviterName} te invitó a ${p.organizationName} (${role}). Acepta aquí: ${p.url}`,
  };
}

export function trainingEmail(p: {
  appName: string;
  to: string;
  url: string;
  personName: string;
  trainingTitle: string;
  organizationName: string;
  dueAt?: string | null;
  /** Número de recordatorio (el enlace anterior deja de servir). */
  reminder?: number;
}): MailMessage {
  const note = p.reminder
    ? `<p><strong>Recordatorio ${p.reminder}.</strong> Este enlace reemplaza a los anteriores.</p>`
    : '';
  const due = p.dueAt ? ` antes del ${p.dueAt.split('-').reverse().join('-')}` : '';
  return {
    to: p.to,
    subject: `${p.reminder ? 'Recordatorio: ' : ''}Capacitación pendiente: ${p.trainingTitle}`,
    html: layout(
      p.appName,
      p.trainingTitle,
      `<p>Hola ${escapeHtml(p.personName)}:</p><p><strong>${escapeHtml(p.organizationName)}</strong> te asignó esta capacitación${escapeHtml(due)}. No necesitas cuenta: el enlace es personal, no lo compartas.</p>${note}<p>Al aprobar el cuestionario obtendrás tu certificado.</p>`,
      { label: 'Comenzar capacitación', url: p.url },
    ),
    text: `Hola ${p.personName}: ${p.organizationName} te asignó la capacitación "${p.trainingTitle}"${due}. Enlace personal: ${p.url}`,
  };
}

export function notificationEmail(p: {
  appName: string;
  to: string;
  title: string;
  body?: string;
  url: string;
  organizationName: string;
}): MailMessage {
  return {
    to: p.to,
    subject: `[${p.organizationName}] ${p.title}`,
    html: layout(
      p.appName,
      p.title,
      `${p.body ? `<p>${escapeHtml(p.body)}</p>` : ''}<p style="font-size:12px;color:#64748b">Puedes elegir qué avisos recibir por correo en Notificaciones.</p>`,
      { label: 'Ver en la plataforma', url: p.url },
    ),
    text: `${p.title}\n${p.body ?? ''}\n${p.url}`,
  };
}

export function trustAccessEmail(p: {
  appName: string;
  to: string;
  url: string;
  name: string;
  organizationName: string;
  expiresAt?: string | null;
}): MailMessage {
  const exp = p.expiresAt
    ? ` El enlace vence el ${p.expiresAt.slice(0, 10).split('-').reverse().join('-')}.`
    : '';
  return {
    to: p.to,
    subject: `Acceso aprobado: reporte de cumplimiento de ${p.organizationName}`,
    html: layout(
      p.appName,
      `Reporte de cumplimiento de ${p.organizationName}`,
      `<p>Hola ${escapeHtml(p.name)}:</p><p><strong>${escapeHtml(p.organizationName)}</strong> aprobó tu solicitud de acceso. El enlace es personal y está sujeto al acuerdo de confidencialidad que aceptaste.${escapeHtml(exp)}</p>`,
      { label: 'Ver reporte', url: p.url },
    ),
    text: `Hola ${p.name}: ${p.organizationName} aprobó tu solicitud. Enlace personal: ${p.url}.${exp}`,
  };
}

export function verifyEmailEmail(p: { appName: string; to: string; url: string }): MailMessage {
  return {
    to: p.to,
    subject: `Confirma tu correo en ${p.appName}`,
    html: layout(
      p.appName,
      'Confirma tu correo',
      `<p>Confirma tu dirección para activar tu cuenta. El enlace vence en 24 horas.</p><p>Si no creaste una cuenta, ignora este mensaje.</p>`,
      { label: 'Confirmar correo', url: p.url },
    ),
    text: `Confirma tu correo en ${p.appName}: ${p.url}\nEl enlace vence en 24 horas. Si no creaste una cuenta, ignora este mensaje.`,
  };
}

export function passwordResetEmail(p: { appName: string; to: string; url: string }): MailMessage {
  return {
    to: p.to,
    subject: `Restablece tu contraseña de ${p.appName}`,
    html: layout(
      p.appName,
      'Restablece tu contraseña',
      `<p>Usa este enlace para crear una contraseña nueva. Vence en 1 hora y solo sirve una vez.</p><p>Si no lo pediste, ignora este mensaje: tu contraseña no cambia.</p>`,
      { label: 'Crear contraseña nueva', url: p.url },
    ),
    text: `Restablece tu contraseña de ${p.appName}: ${p.url}\nVence en 1 hora. Si no lo pediste, ignora este mensaje.`,
  };
}
