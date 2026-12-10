import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import type { EmailConfig } from 'next-auth/providers/email';
import { PrismaAdapter } from '@auth/prisma-adapter';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { createMailProvider, magicLinkEmail } from '@atalaya/email';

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

const providers = [MagicLink, ...(process.env.AUTH_GOOGLE_ID ? [Google] : [])];

export const { handlers, auth, signIn, signOut } = NextAuth({
  // El adaptador usa el cliente de sistema: las tablas de Auth.js no son de tenant.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adapter: PrismaAdapter(getSystemPrisma() as any),
  session: { strategy: 'database', maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  providers,
  trustHost: true,
  pages: { signIn: '/login', verifyRequest: '/login/verify', error: '/login' },
  callbacks: {
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
});
