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
  // ── Google Workspace ──
  {
    key: 'gws.users_2sv',
    provider: 'google_workspace',
    title: 'Google Workspace: verificación en 2 pasos en todos los usuarios',
    description: 'Todos los usuarios activos tienen la verificación en 2 pasos (2SV) inscrita.',
    severity: 'critical',
    remediation: 'En la Consola de administración: Seguridad → Verificación en 2 pasos → Aplicar.',
    controls: ['A.8.5', 'A.5.17'],
  },
  {
    key: 'gws.super_admins',
    provider: 'google_workspace',
    title: 'Google Workspace: pocos superadministradores',
    description: 'Como máximo 3 cuentas con rol de superadministrador.',
    severity: 'medium',
    remediation: 'Reduce los superadministradores y usa roles de administración delegados.',
    controls: ['A.8.2', 'A.5.15'],
  },
  {
    key: 'gws.inactive_users',
    provider: 'google_workspace',
    title: 'Google Workspace: sin cuentas activas inactivas por más de 90 días',
    description: 'No hay usuarios activos que no inicien sesión hace más de 90 días.',
    severity: 'medium',
    remediation: 'Suspende o elimina las cuentas que ya no se usan.',
    controls: ['A.5.18', 'A.5.16'],
  },
  // ── Microsoft 365 ──
  {
    key: 'm365.users_mfa',
    provider: 'microsoft_365',
    title: 'Microsoft 365: MFA registrado en todos los usuarios',
    description: 'Todos los usuarios tienen un método de autenticación multifactor registrado.',
    severity: 'critical',
    remediation:
      'Exige el registro de MFA con valores predeterminados de seguridad o acceso condicional.',
    controls: ['A.8.5', 'A.5.17'],
  },
  {
    key: 'm365.global_admins',
    provider: 'microsoft_365',
    title: 'Microsoft 365: pocos administradores globales',
    description: 'Entre 2 y 4 cuentas con rol de administrador global.',
    severity: 'medium',
    remediation: 'Usa roles con menos privilegios y deja 2 a 4 administradores globales.',
    controls: ['A.8.2', 'A.5.15'],
  },
  {
    key: 'm365.mfa_enforced',
    provider: 'microsoft_365',
    title: 'Microsoft 365: MFA exigido por política',
    description:
      'Están activos los valores predeterminados de seguridad o una política de acceso condicional que exige MFA.',
    severity: 'high',
    remediation:
      'Activa los valores predeterminados de seguridad o crea una política de acceso condicional que exija MFA.',
    controls: ['A.8.5'],
  },
  // ── Slack ──
  {
    key: 'slack.users_2fa',
    provider: 'slack',
    title: 'Slack: autenticación en 2 pasos en todos los miembros',
    description: 'Todos los miembros activos (no bots) tienen 2FA habilitado.',
    severity: 'high',
    remediation: 'En la configuración del espacio de trabajo, exige la autenticación en dos pasos.',
    controls: ['A.8.5'],
  },
  {
    key: 'slack.admins',
    provider: 'slack',
    title: 'Slack: pocos administradores',
    description: 'Como máximo 5 administradores o propietarios del espacio de trabajo.',
    severity: 'low',
    remediation: 'Reduce los administradores al mínimo necesario.',
    controls: ['A.8.2'],
  },
  // ── Jira ──
  {
    key: 'jira.no_anonymous_browse',
    provider: 'jira',
    title: 'Jira: sin acceso anónimo a proyectos',
    description:
      'Ningún esquema de permisos concede «Examinar proyectos» a cualquiera (acceso anónimo).',
    severity: 'high',
    remediation:
      'Quita el permiso «Examinar proyectos» de «Cualquiera» en los esquemas de permisos.',
    controls: ['A.5.15', 'A.8.3'],
  },
  {
    key: 'jira.admins',
    provider: 'jira',
    title: 'Jira: pocos administradores',
    description: 'Como máximo 5 usuarios con permiso global de administración de Jira.',
    severity: 'low',
    remediation: 'Reduce los miembros de los grupos de administración.',
    controls: ['A.8.2'],
  },
  // ── AWS ──
  {
    key: 'aws.root_mfa',
    provider: 'aws',
    title: 'AWS: MFA en la cuenta raíz',
    description: 'La cuenta raíz tiene MFA habilitado.',
    severity: 'critical',
    remediation: 'Habilita MFA en el usuario raíz (preferentemente con llave de seguridad).',
    controls: ['A.8.5', 'A.8.2'],
  },
  {
    key: 'aws.password_policy',
    provider: 'aws',
    title: 'AWS: política de contraseñas de IAM',
    description: 'Existe una política de contraseñas con al menos 14 caracteres.',
    severity: 'medium',
    remediation: 'Configura la política de contraseñas de IAM (mínimo 14 caracteres).',
    controls: ['A.5.17'],
  },
  {
    key: 'aws.cloudtrail',
    provider: 'aws',
    title: 'AWS: CloudTrail multirregión activo',
    description: 'Hay al menos un trail multirregión registrando.',
    severity: 'high',
    remediation: 'Crea un trail multirregión en CloudTrail y verifica que esté registrando.',
    controls: ['A.8.15', 'A.8.16'],
  },
  {
    key: 'aws.s3_public_block',
    provider: 'aws',
    title: 'AWS: bloqueo de acceso público de S3 a nivel de cuenta',
    description: 'Las cuatro opciones de bloqueo de acceso público están activas en la cuenta.',
    severity: 'high',
    remediation:
      'En S3 → Bloquear acceso público (configuración de la cuenta), activa las cuatro opciones.',
    controls: ['A.8.3', 'A.5.15'],
  },
  // ── Azure ──
  {
    key: 'azure.defender',
    provider: 'azure',
    title: 'Azure: Microsoft Defender for Cloud habilitado',
    description:
      'En cada suscripción, al menos un plan de Defender for Cloud está en el nivel estándar.',
    severity: 'high',
    remediation: 'Activa los planes de Defender for Cloud en las suscripciones.',
    controls: ['A.8.7', 'A.8.16'],
  },
  {
    key: 'azure.storage_public',
    provider: 'azure',
    title: 'Azure: almacenamiento sin acceso público a blobs',
    description: 'Ninguna cuenta de almacenamiento permite acceso público anónimo a blobs.',
    severity: 'high',
    remediation: 'Desactiva «Permitir acceso anónimo a blobs» en las cuentas de almacenamiento.',
    controls: ['A.8.3', 'A.5.15'],
  },
  {
    key: 'azure.storage_tls',
    provider: 'azure',
    title: 'Azure: TLS 1.2 mínimo en almacenamiento',
    description: 'Todas las cuentas de almacenamiento exigen TLS 1.2 o superior.',
    severity: 'medium',
    remediation: 'Configura la versión mínima de TLS en 1.2 en cada cuenta de almacenamiento.',
    controls: ['A.8.24'],
  },
  // ── Google Cloud ──
  {
    key: 'gcp.no_public_iam',
    provider: 'gcp',
    title: 'Google Cloud: sin acceso público en IAM de proyectos',
    description: 'Ningún proyecto concede roles a allUsers o allAuthenticatedUsers.',
    severity: 'critical',
    remediation: 'Quita los miembros allUsers y allAuthenticatedUsers de las políticas de IAM.',
    controls: ['A.5.15', 'A.8.3'],
  },
  {
    key: 'gcp.owners',
    provider: 'gcp',
    title: 'Google Cloud: pocos propietarios por proyecto',
    description: 'Cada proyecto tiene como máximo 3 miembros con rol de propietario.',
    severity: 'medium',
    remediation: 'Usa roles predefinidos con menos privilegios en lugar de Owner.',
    controls: ['A.8.2'],
  },
];

export interface ProviderInfo {
  provider: CheckProvider;
  name: string;
  area: 'apps' | 'cloud' | 'devices' | 'domains';
  /** Conector implementado. */
  available: boolean;
  /** Cómo se conecta: inicio de sesión OAuth, clave de API o rol de IAM (D-39). */
  auth: 'oauth' | 'api_key' | 'iam_role' | 'none';
}

export const PROVIDERS: ProviderInfo[] = [
  { provider: 'github', name: 'GitHub', area: 'apps', available: true, auth: 'oauth' },
  {
    provider: 'google_workspace',
    name: 'Google Workspace',
    area: 'apps',
    available: true,
    auth: 'oauth',
  },
  {
    provider: 'microsoft_365',
    name: 'Microsoft 365',
    area: 'apps',
    available: true,
    auth: 'oauth',
  },
  { provider: 'slack', name: 'Slack', area: 'apps', available: true, auth: 'oauth' },
  { provider: 'jira', name: 'Jira', area: 'apps', available: true, auth: 'oauth' },
  {
    provider: 'aws',
    name: 'Amazon Web Services',
    area: 'cloud',
    available: true,
    auth: 'iam_role',
  },
  { provider: 'azure', name: 'Microsoft Azure', area: 'cloud', available: true, auth: 'oauth' },
  { provider: 'gcp', name: 'Google Cloud', area: 'cloud', available: true, auth: 'oauth' },
  {
    provider: 'mdm',
    name: 'Bitdefender GravityZone',
    area: 'devices',
    available: true,
    auth: 'api_key',
  },
  { provider: 'domains', name: 'Dominios', area: 'domains', available: true, auth: 'none' },
];
