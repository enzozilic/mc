import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import type { EmailConfig } from 'next-auth/providers/email';
import type { OAuthConfig } from 'next-auth/providers';
import { PrismaAdapter } from '@auth/prisma-adapter';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { createMailProvider, magicLinkEmail } from '@atalaya/email';
import { isEmailAllowed, syncPlatformAdmin } from '@atalaya/core';

const appName = process.env.APP_NAME ?? 'Panoptes';

/** Enlace mágico enviado con el proveedor de correo abstraído (@atalaya/email). */
const MagicLink: EmailConfig = {
  id: 'email',
  type: 'email',
  name: 'Email',
  maxAge: 24 * 60 * 60,
  options: {},
  normalizeIdentifier: (identifier) => identifier.trim().toLowerCase(),
  async sendVerificationRequest({ identifier, url }) {
    await createMailProvider().send(magicLinkEmail({ appName, to: identifier, url }));
  },
};

interface GraphMe {
  id: string;
  displayName?: string | null;
  mail?: string | null;
  userPrincipalName?: string | null;
}

/**
 * Microsoft (cuentas de trabajo, escuela y personales). Se usa OAuth + Microsoft Graph en
 * vez de OIDC porque con el inquilino `common` el emisor del id_token varía por empresa y
 * la validación estricta de Auth.js lo rechaza.
 */
function Microsoft(): OAuthConfig<GraphMe> {
  const tenant = process.env.AUTH_MICROSOFT_TENANT || 'common';
  const base = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0`;
  return {
    id: 'microsoft',
    name: 'Microsoft',
    type: 'oauth',
    clientId: process.env.AUTH_MICROSOFT_ID,
    clientSecret: process.env.AUTH_MICROSOFT_SECRET,
    authorization: {
      url: `${base}/authorize`,
      params: { scope: 'openid profile email User.Read' },
    },
    token: `${base}/token`,
    userinfo: 'https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName',
    checks: ['pkce', 'state'],
    profile(p) {
      const email = (p.mail || p.userPrincipalName || '').trim().toLowerCase();
      return { id: p.id, name: p.displayName ?? null, email, image: null };
    },
  };
}

const providers = [
  MagicLink,
  ...(process.env.AUTH_GOOGLE_ID
    ? // Google solo entrega correos verificados: se vincula con una cuenta existente del mismo correo.
      [Google({ allowDangerousEmailAccountLinking: true })]
    : []),
  ...(process.env.AUTH_MICROSOFT_ID ? [Microsoft()] : []),
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  // El adaptador usa el cliente de sistema: las tablas de Auth.js no son de tenant.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adapter: PrismaAdapter(getSystemPrisma() as any),
  session: { strategy: 'database', maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  providers,
  trustHost: true,
  pages: { signIn: '/login', verifyRequest: '/login/verify', error: '/login' },
  events: {
    /**
     * Al entrar con Google sobre una cuenta creada con contraseña pero sin confirmar, el
     * correo queda confirmado y se borra esa contraseña (podría haberla puesto otra persona).
     */
    async signIn({ user, account }) {
      const prisma = getSystemPrisma();
      if (user.id && user.email)
        await syncPlatformAdmin(prisma, { id: user.id, email: user.email });
      if (account?.provider !== 'google' || !user.id) return;
      const u = await prisma.user.findUnique({
        where: { id: user.id },
        select: { emailVerified: true, passwordHash: true },
      });
      if (u && !u.emailVerified)
        await prisma.user.update({
          where: { id: user.id },
          data: { emailVerified: new Date(), passwordHash: null },
        });
    },
  },
  callbacks: {
    async signIn({ user }) {
      // Microsoft sin correo (cuentas raras sin mail ni UPN): no se puede identificar.
      if (!user.email) return '/login?error=default';
      // Solo entran correos de dominios habilitados, miembros, invitados o administradores.
      if (!(await isEmailAllowed(getSystemPrisma(), user.email)))
        return '/login?error=access_denied';
      return true;
    },
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
});
