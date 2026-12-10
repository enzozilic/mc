# Inicio de sesión y acceso por organización

## Métodos

- **Correo y contraseña.** Al registrarse hay que confirmar el correo. Para recuperar la contraseña se envía un enlace que vence en 1 hora.
- **Google** y **Microsoft** (cuentas de trabajo, escuela o personales). El botón solo aparece si están configurados.
- **Enlace mágico por correo**, en `/login/link`.

## Quién puede entrar

| Caso | Entra | Organización |
| --- | --- | --- |
| Administrador de plataforma (`PLATFORM_ADMIN_EMAILS`) | Sí | Todas. Desde **Menú de usuario → Administrar organizaciones → Entrar**. Queda como propietario y el ingreso se registra en la auditoría de esa empresa |
| Correo de un dominio habilitado | Sí | La de ese dominio. La **primera persona** del dominio queda como **Propietario** (gestiona miembros y permisos); las siguientes, con el **rol inicial** configurado. Los administradores de plataforma no cuentan como primera persona |
| Invitado con invitación vigente | Sí | La que lo invitó, con el rol de la invitación |
| Miembro existente | Sí | Las suyas |
| Cualquier otro correo | No | Ve el mensaje «Tu correo no tiene acceso» |

- Solo el administrador de plataforma crea organizaciones, en `/setup` o con **Nueva organización**. Ahí mismo define los dominios con acceso de cada una.
- Cada empresa es una instancia separada: sus datos están aislados por organización.
- Si se deshabilita a un miembro, no vuelve a entrar por su dominio.

## Variables

```env
PLATFORM_ADMIN_EMAILS=tu@tuempresa.cl
AUTH_OPEN_REGISTRATION=false   # true solo en pruebas E2E

AUTH_GOOGLE_ID=...
AUTH_GOOGLE_SECRET=...

AUTH_MICROSOFT_ID=...
AUTH_MICROSOFT_SECRET=...
AUTH_MICROSOFT_TENANT=common   # common | organizations | <id de inquilino>
```

Después de cambiarlas, reinicia la app.

## Google

1. Entra a Google Cloud Console → **APIs y servicios → Pantalla de consentimiento de OAuth**.
   - Tipo **Externo**.
   - Nombre «Panoptes».
   - Ámbitos: `email`, `profile` y `openid`.
2. Ve a **Credenciales → Crear credenciales → ID de cliente de OAuth** y elige tipo **Aplicación web**.
3. En **URI de redireccionamiento autorizados** agrega:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://TU_DOMINIO/api/auth/callback/google`
4. Copia el ID y el secreto en `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET`.

Google entrega correos verificados. Por eso, si ya existe una cuenta con ese correo, se vincula a ella.

## Microsoft (Entra ID)

1. En portal.azure.com ve a **Microsoft Entra ID → Registros de aplicaciones → Nuevo registro**.
   - Tipos de cuenta: **Cuentas de cualquier directorio organizativo y cuentas personales de Microsoft**. Equivale a `AUTH_MICROSOFT_TENANT=common`.
   - URI de redirección (Web): `https://TU_DOMINIO/api/auth/callback/microsoft`. Agrega también la de `localhost:3000` para desarrollo.
2. Ve a **Certificados y secretos → Nuevo secreto de cliente** y copia el *valor*, no el id.
3. En **Permisos de API** verifica que esté `Microsoft Graph → User.Read` (delegado). Viene por defecto.
4. Copia el **Id. de aplicación (cliente)** en `AUTH_MICROSOFT_ID` y el secreto en `AUTH_MICROSOFT_SECRET`.

Microsoft no garantiza que el correo esté verificado. Por eso **no** se vincula automáticamente con una cuenta existente del mismo correo: esa persona debe entrar con el método que ya usaba. El acceso igual queda limitado por los dominios habilitados.
