---
title: Integraciones
summary: Conecta tus herramientas con inicio de sesión para automatizar evidencias.
---

Conecta cada herramienta con **inicio de sesión** («Conectar con …»): inicias sesión en el proveedor, aceptas permisos de **solo lectura** y la plataforma nunca ve tu contraseña. Los tokens se guardan cifrados y se renuevan solos. Puedes desconectar cuando quieras (se borran las credenciales y los resultados).

| Integración             | Cómo se conecta                                       | Qué revisa                                                                        |
| ----------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| GitHub                  | Inicio de sesión (o token)                            | 2FA obligatorio, número de owners, protección de ramas                            |
| Google Workspace        | Inicio de sesión de un administrador                  | Verificación en 2 pasos, superadministradores, cuentas inactivas                  |
| Microsoft 365           | Inicio de sesión de un administrador                  | MFA registrado, administradores globales, MFA exigido por política                |
| Microsoft Azure         | Inicio de sesión                                      | Defender for Cloud, acceso público y TLS del almacenamiento                       |
| Google Cloud            | Inicio de sesión                                      | Acceso público en IAM, propietarios por proyecto                                  |
| Slack                   | Inicio de sesión de un administrador                  | 2FA de los miembros, número de administradores                                    |
| Jira                    | Inicio de sesión de un administrador                  | Acceso anónimo a proyectos, administradores                                       |
| Amazon Web Services     | Rol de IAM de solo lectura (sin claves)               | MFA de la cuenta raíz, política de contraseñas, CloudTrail, bloqueo público de S3 |
| Bitdefender GravityZone | Clave de API (GravityZone no ofrece inicio de sesión) | Inventario de equipos y su estado                                                 |

Los chequeos de una herramienta solo cuentan para el cumplimiento si la conectas: no se exige conectar lo que no usas.

## Configuración de la plataforma (una vez, para quien administra el servicio)

Para que aparezca el botón «Conectar con …», la plataforma necesita una app registrada en cada proveedor. En todas, la URL de retorno es:

```
<APP_URL>/api/v1/integrations/<proveedor>/oauth/callback
```

donde `<proveedor>` es `github`, `google_workspace`, `gcp`, `microsoft_365`, `azure`, `slack` o `jira`. Las credenciales van en el `.env` y hay que reiniciar la app.

- **GitHub** — github.com → Settings → Developer settings → OAuth Apps → New OAuth App. Callback: `…/github/oauth/callback`. Variables `OAUTH_GITHUB_CLIENT_ID` y `OAUTH_GITHUB_CLIENT_SECRET`. Si la organización restringe apps de terceros, un owner debe aprobar la app.
- **Google (Workspace y Cloud)** — console.cloud.google.com: crea un proyecto, habilita _Admin SDK API_ y _Cloud Resource Manager API_, configura la pantalla de consentimiento y crea un _ID de cliente OAuth_ de tipo aplicación web con las dos URL (`…/google_workspace/oauth/callback` y `…/gcp/oauth/callback`). Variables `OAUTH_GOOGLE_CLIENT_ID` y `OAUTH_GOOGLE_CLIENT_SECRET`. Para clientes de otros dominios, Google exige verificar la app (permisos sensibles).
- **Microsoft (365 y Azure)** — entra.microsoft.com → Registros de aplicaciones → Nuevo registro, _cuentas de cualquier directorio organizativo (multiinquilino)_, URI de redirección web con `…/microsoft_365/oauth/callback` y `…/azure/oauth/callback`. Crea un secreto de cliente y agrega permisos delegados: Microsoft Graph `User.Read.All`, `AuditLog.Read.All`, `RoleManagement.Read.Directory`, `Policy.Read.All`, y Azure Service Management `user_impersonation`. Variables `OAUTH_MICROSOFT_CLIENT_ID` y `OAUTH_MICROSOFT_CLIENT_SECRET`. Un administrador de cada cliente da el consentimiento al conectar. El reporte de MFA requiere Microsoft Entra ID P1 o P2.
- **Slack** — api.slack.com/apps → Create New App → OAuth & Permissions: agrega la Redirect URL `…/slack/oauth/callback` y los _User Token Scopes_ `users:read` y `team:read`. Activa la distribución pública para otros espacios. Variables `OAUTH_SLACK_CLIENT_ID` y `OAUTH_SLACK_CLIENT_SECRET`.
- **Jira (Atlassian)** — developer.atlassian.com/console/myapps → Create → OAuth 2.0 integration: en _Permissions_ agrega Jira API con `read:jira-user` y `manage:jira-configuration`; en _Authorization_ la URL `…/jira/oauth/callback`; habilita la distribución. Variables `OAUTH_ATLASSIAN_CLIENT_ID` y `OAUTH_ATLASSIAN_CLIENT_SECRET`.
- **AWS** — en la cuenta AWS de la plataforma, crea un usuario o rol con permiso `sts:AssumeRole` sobre `arn:aws:iam::*:role/PanoptesSecurityAudit` y define `AWS_PLATFORM_ACCOUNT_ID`, `AWS_PLATFORM_ACCESS_KEY_ID`, `AWS_PLATFORM_SECRET_ACCESS_KEY` y `AWS_PLATFORM_REGION`. Sube `infra/aws/panoptes-security-audit.yaml` a un bucket S3 con lectura pública y pon su URL en `AWS_CFN_TEMPLATE_URL`: así cada cliente conecta con **un clic** («Crear rol en AWS»), que abre CloudFormation con su ExternalId prellenado, y luego solo escribe su número de cuenta. Sin la URL, el cliente descarga la plantilla ya prellenada y la sube él mismo.
