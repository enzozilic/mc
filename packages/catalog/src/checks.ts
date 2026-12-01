/**
 * Catálogo de chequeos de monitoreo y los controles del Anexo A que respaldan.
 * Contenido de producto: el mapeo a controles es derivado (DECISIONS «Evidencias
 * derivadas») y se usa como evidencia `check` en el motor de cumplimiento.
 */

export type CheckProvider =
  | 'domains'
  | 'mdm'
  | 'github'
  | 'google_workspace'
  | 'microsoft_365'
  | 'slack'
  | 'jira'
  | 'aws'
  | 'azure'
  | 'gcp';

export interface CheckDef {
  key: string;
  provider: CheckProvider;
  title: string;
  description: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  remediation: string;
  /** Controles del Anexo A ("A.8.24"). */
  controls: string[];
}

export const CHECKS: CheckDef[] = [
  // ── Dominios ──
  {
    key: 'domain.tls_valid',
    provider: 'domains',
    title: 'Certificado TLS válido',
    description:
      'El sitio presenta un certificado vigente, emitido por una CA de confianza y válido para el dominio.',
    severity: 'critical',
    remediation: 'Instala un certificado válido (por ejemplo, Let’s Encrypt) para el dominio.',
    controls: ['A.8.24', 'A.8.20'],
  },
  {
    key: 'domain.tls_expiry',
    provider: 'domains',
    title: 'Certificado TLS sin vencer en 30 días',
    description: 'El certificado vence en más de 30 días.',
    severity: 'high',
    remediation: 'Renueva el certificado o activa la renovación automática.',
    controls: ['A.8.24'],
  },
  {
    key: 'domain.hsts',
    provider: 'domains',
    title: 'HSTS habilitado',
    description:
      'La respuesta HTTPS incluye Strict-Transport-Security con max-age de al menos 180 días.',
    severity: 'medium',
    remediation:
      'Agrega la cabecera Strict-Transport-Security: max-age=31536000; includeSubDomains.',
    controls: ['A.8.24', 'A.8.26'],
  },
  {
    key: 'domain.x_content_type_options',
    provider: 'domains',
    title: 'X-Content-Type-Options: nosniff',
    description: 'El navegador no debe adivinar el tipo de contenido.',
    severity: 'low',
    remediation: 'Agrega la cabecera X-Content-Type-Options: nosniff.',
    controls: ['A.8.26'],
  },
  {
    key: 'domain.csp',
    provider: 'domains',
    title: 'Content-Security-Policy definida',
    description: 'La respuesta incluye una política de seguridad de contenido.',
    severity: 'medium',
    remediation: 'Define una cabecera Content-Security-Policy adecuada para tu sitio.',
    controls: ['A.8.26'],
  },
  {
    key: 'domain.x_frame_options',
    provider: 'domains',
    title: 'Protección contra clickjacking',
    description: 'X-Frame-Options (DENY/SAMEORIGIN) o frame-ancestors en la CSP.',
    severity: 'medium',
    remediation: 'Agrega X-Frame-Options: DENY o frame-ancestors en la CSP.',
    controls: ['A.8.26'],
  },
  {
    key: 'domain.spf',
    provider: 'domains',
    title: 'Registro SPF',
    description: 'El dominio publica un registro SPF que termina en -all o ~all.',
    severity: 'medium',
    remediation: 'Publica un TXT "v=spf1 … -all" con tus servidores de correo autorizados.',
    controls: ['A.5.14', 'A.8.20'],
  },
  {
    key: 'domain.dmarc',
    provider: 'domains',
    title: 'Política DMARC',
    description: 'El dominio publica _dmarc con política quarantine o reject.',
    severity: 'medium',
    remediation: 'Publica un TXT en _dmarc con "v=DMARC1; p=quarantine" o "p=reject".',
    controls: ['A.5.14', 'A.8.20'],
  },
  {
    key: 'domain.dkim',
    provider: 'domains',
    title: 'Firma DKIM',
    description: 'Se encontró una clave DKIM en un selector habitual (o en los configurados).',
    severity: 'low',
    remediation: 'Activa DKIM en tu proveedor de correo y publica la clave en DNS.',
    controls: ['A.5.14'],
  },
  // ── Dispositivos (agente/MDM) ──
  {
    key: 'device.disk_encryption',
    provider: 'mdm',
    title: 'Disco cifrado',
    description: 'El equipo tiene cifrado de disco completo (FileVault, BitLocker, LUKS).',
    severity: 'high',
    remediation: 'Activa el cifrado de disco del sistema operativo.',
    controls: ['A.8.1', 'A.8.24'],
  },
  {
    key: 'device.antivirus',
    provider: 'mdm',
    title: 'Antimalware activo',
    description: 'El equipo tiene protección antimalware activa.',
    severity: 'high',
    remediation: 'Instala o activa la protección antimalware.',
    controls: ['A.8.1', 'A.8.7'],
  },
  {
    key: 'device.up_to_date',
    provider: 'mdm',
    title: 'Sistema actualizado',
    description: 'El sistema operativo no tiene actualizaciones de seguridad pendientes.',
    severity: 'medium',
    remediation: 'Instala las actualizaciones pendientes y activa las automáticas.',
    controls: ['A.8.1', 'A.8.8'],
  },
  {
    key: 'device.screen_lock',
    provider: 'mdm',
    title: 'Bloqueo de pantalla',
    description: 'El equipo se bloquea automáticamente tras inactividad.',
    severity: 'medium',
    remediation: 'Configura el bloqueo automático de pantalla (≤ 15 minutos).',
    controls: ['A.8.1', 'A.7.7'],
  },
  // ── GitHub ──
  {
    key: 'github.org_2fa_required',
    provider: 'github',
    title: 'GitHub: 2FA obligatorio en la organización',
    description: 'La organización exige autenticación de dos factores a sus miembros.',
    severity: 'critical',
    remediation: 'En Settings → Authentication security, exige 2FA a todos los miembros.',
    controls: ['A.8.5', 'A.5.17'],
  },
  {
    key: 'github.admin_count',
    provider: 'github',
    title: 'GitHub: pocos administradores',
    description: 'La organización tiene como máximo 3 owners.',
    severity: 'medium',
    remediation: 'Reduce los owners al mínimo necesario y usa roles con menos privilegios.',
    controls: ['A.8.2', 'A.5.15'],
  },
  {
    key: 'github.branch_protection',
    provider: 'github',
    title: 'GitHub: rama principal protegida',
    description: 'La rama por defecto de cada repositorio activo tiene protección.',
    severity: 'high',
    remediation: 'Activa la protección de rama (revisiones obligatorias) en la rama por defecto.',
    controls: ['A.8.4', 'A.8.32', 'A.8.25'],
  },
];

export interface ProviderInfo {
  provider: CheckProvider;
  name: string;
  area: 'apps' | 'cloud' | 'devices' | 'domains';
  /** Conector implementado. Los demás se muestran como «próximamente» (D-26). */
  available: boolean;
}

export const PROVIDERS: ProviderInfo[] = [
  { provider: 'github', name: 'GitHub', area: 'apps', available: true },
  { provider: 'google_workspace', name: 'Google Workspace', area: 'apps', available: false },
  { provider: 'microsoft_365', name: 'Microsoft 365', area: 'apps', available: false },
  { provider: 'slack', name: 'Slack', area: 'apps', available: false },
  { provider: 'jira', name: 'Jira', area: 'apps', available: false },
  { provider: 'aws', name: 'Amazon Web Services', area: 'cloud', available: false },
  { provider: 'azure', name: 'Microsoft Azure', area: 'cloud', available: false },
  { provider: 'gcp', name: 'Google Cloud', area: 'cloud', available: false },
  { provider: 'mdm', name: 'Agente / MDM (API de ingesta)', area: 'devices', available: true },
  { provider: 'domains', name: 'Dominios', area: 'domains', available: true },
];
