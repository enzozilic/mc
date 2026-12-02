/**
 * Integraciones por inicio de sesión (OAuth) y por rol de IAM (AWS) — D-39.
 * La sincronización y los chequeos están en `monitoring.ts` (syncIntegration).
 */
import { z } from 'zod';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { decryptJson, encryptJson } from '../monitoring/checks';
import {
  authorizeUrl,
  createPkce,
  exchangeCode,
  isOAuthProvider,
  oauthConfigured,
  OAUTH_PROVIDERS,
  redirectUri,
  signState,
  verifyState,
  type FetchLike,
} from '../integrations/oauth';
import {
  AWS_ROLE_NAME,
  awsCloudFormationTemplate,
  awsQuickCreateUrl,
  awsTemplateUrl,
  awsTrustPolicy,
  newExternalId,
  normalizeRoleInput,
  platformAwsAccount,
} from '../integrations/aws';
import { INTEGRATION_SYNC_EVENT, syncIntegration, type ConnectorInject } from './monitoring';

async function assertIntegrationLimit(ctx: RequestContext, provider: string) {
  await ctx.db.run(async (tx) => {
    const org = await tx.organization.findFirst({ include: { plan: true } });
    const used = await tx.integration.count({
      where: { status: { not: 'disconnected' }, provider: { not: provider as never } },
    });
    if (used >= (org?.plan?.maxIntegrations ?? 3))
      throw new DomainError('conflict', 'integration_limit_reached');
  });
}

/** Paso 1: URL del proveedor y `state` firmado (la web lo guarda también en una cookie). */
export async function startOAuth(ctx: RequestContext, provider: string, appUrl: string) {
  requirePermission(ctx, 'integrations:manage');
  if (!isOAuthProvider(provider)) throw new DomainError('not_found');
  if (!oauthConfigured(provider))
    throw new DomainError('conflict', 'oauth_not_configured', {
      app: OAUTH_PROVIDERS[provider].app,
    });
  await assertIntegrationLimit(ctx, provider);
  const pkce = createPkce();
  const state = signState({
    provider,
    organizationId: ctx.organization.id,
    userId: ctx.user.id,
    verifier: pkce.verifier,
  });
  return {
    url: authorizeUrl(provider, {
      state,
      challenge: pkce.challenge,
      redirectUri: redirectUri(appUrl, provider),
    }),
    state,
  };
}

/**
 * Paso 2 (callback): valida el `state` (firma, vencimiento, igual a la cookie y a la
 * sesión actual), canjea el código, guarda los tokens cifrados y encola la primera
 * sincronización (la respuesta al navegador es inmediata).
 */
export async function completeOAuth(
  ctx: RequestContext,
  provider: string,
  params: {
    code: string | null;
    state: string | null;
    cookieState: string | null;
    error?: string | null;
  },
  appUrl: string,
  fetchImpl?: FetchLike,
) {
  requirePermission(ctx, 'integrations:manage');
  if (!isOAuthProvider(provider)) throw new DomainError('not_found');
  if (params.error)
    throw new DomainError('validation', 'oauth_denied', { cause: params.error.slice(0, 100) });
  if (!params.code || !params.state || params.state !== params.cookieState) {
    throw new DomainError('validation', 'oauth_state_mismatch');
  }
  const st = verifyState(params.state);
  if (
    !st ||
    st.provider !== provider ||
    st.organizationId !== ctx.organization.id ||
    st.userId !== ctx.user.id
  ) {
    throw new DomainError('validation', 'oauth_state_mismatch');
  }
  let tokens;
  try {
    tokens = await exchangeCode(
      provider,
      params.code,
      { verifier: st.verifier, redirectUri: redirectUri(appUrl, provider) },
      fetchImpl,
    );
  } catch (e) {
    throw new DomainError('validation', 'integration_credentials_invalid', {
      cause: (e as Error).message.slice(0, 160),
    });
  }
  return ctx.db.run(async (tx) => {
    const prev = await tx.integration.findFirst({ where: { provider } });
    const prevCreds = prev?.encryptedCredentials
      ? decryptJson<Record<string, unknown>>(prev.encryptedCredentials)
      : null;
    const creds = {
      kind: 'oauth',
      tokens,
      config: (prevCreds?.kind === 'oauth' ? prevCreds.config : {}) ?? {},
    };
    const data = {
      status: 'connected' as const,
      encryptedCredentials: new Uint8Array(encryptJson(creds)),
      config: { syncing: true },
      lastError: null,
    };
    const row = await tx.integration.upsert({
      where: { organizationId_provider: { organizationId: ctx.organization.id, provider } },
      update: data,
      create: { organizationId: ctx.organization.id, provider, ...data },
    });
    await audit(tx, ctx, {
      action: 'integration.connected',
      entityType: 'Integration',
      entityId: row.id,
      after: { provider, via: 'oauth', scope: tokens.scope },
    });
    await emitEvent(tx, ctx, INTEGRATION_SYNC_EVENT, { integrationId: row.id });
    return row;
  });
}

/**
 * Elegir organización de GitHub o sitio de Jira cuando la cuenta tiene varios.
 * Se guarda dentro de las credenciales cifradas y se vuelve a sincronizar.
 */
export async function setIntegrationTarget(ctx: RequestContext, provider: string, raw: unknown) {
  requirePermission(ctx, 'integrations:manage');
  const input = z
    .object({
      org: z
        .string()
        .regex(/^[A-Za-z0-9-]{1,39}$/)
        .optional(),
      site: z.string().max(100).optional(),
      /** Directorio → Personal (Google Workspace / Microsoft 365). */
      syncPeople: z.boolean().optional(),
    })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const integ = await tx.integration.findFirst({ where: { provider: provider as never } });
    if (!integ?.encryptedCredentials) throw new DomainError('not_found');
    const creds = decryptJson<Record<string, unknown>>(integ.encryptedCredentials);
    if (creds.kind !== 'oauth') throw new DomainError('conflict', 'not_oauth');
    const next = { ...creds, config: { ...((creds.config as object) ?? {}), ...input } };
    await tx.integration.update({
      where: { id: integ.id },
      data: {
        encryptedCredentials: new Uint8Array(encryptJson(next)),
        config: {
          ...((integ.config as object) ?? {}),
          syncing: true,
          ...(input.syncPeople !== undefined ? { syncPeople: input.syncPeople } : {}),
        },
      },
    });
    await audit(tx, ctx, {
      action: 'integration.target_set',
      entityType: 'Integration',
      entityId: integ.id,
      after: input,
    });
    await emitEvent(tx, ctx, INTEGRATION_SYNC_EVENT, { integrationId: integ.id });
  });
}

// ── AWS ──────────────────────────────────────────────────────────────────

/** Genera (una vez) el ExternalId de la organización y la política de confianza a pegar en AWS. */
export async function prepareAws(ctx: RequestContext) {
  requirePermission(ctx, 'integrations:manage');
  const platform = platformAwsAccount();
  return ctx.db.run(async (tx) => {
    let integ = await tx.integration.findFirst({ where: { provider: 'aws' } });
    let externalId = ((integ?.config ?? {}) as { externalId?: string }).externalId;
    if (!externalId) {
      externalId = newExternalId();
      integ = await tx.integration.upsert({
        where: {
          organizationId_provider: { organizationId: ctx.organization.id, provider: 'aws' },
        },
        update: { config: { ...((integ?.config as object) ?? {}), externalId } },
        create: {
          organizationId: ctx.organization.id,
          provider: 'aws',
          status: 'disconnected',
          config: { externalId },
        },
      });
    }
    const templateUrl = awsTemplateUrl();
    return {
      platformAccountId: platform,
      externalId,
      roleName: AWS_ROLE_NAME,
      trustPolicy: platform ? awsTrustPolicy(platform, externalId) : null,
      managedPolicyArn: 'arn:aws:iam::aws:policy/SecurityAudit',
      /** Un clic: abre CloudFormation con todo prellenado (si la plantilla está en S3). */
      quickCreateUrl:
        platform && templateUrl
          ? awsQuickCreateUrl(
              templateUrl,
              platform,
              externalId,
              process.env.AWS_PLATFORM_REGION ?? 'us-east-1',
            )
          : null,
    };
  });
}

export async function connectAws(ctx: RequestContext, raw: unknown, inject: ConnectorInject = {}) {
  requirePermission(ctx, 'integrations:manage');
  // Basta con el número de cuenta (el rol de la plantilla tiene nombre fijo) o el ARN.
  const { roleArn: input } = z.object({ roleArn: z.string().trim().max(600) }).parse(raw);
  const roleArn = normalizeRoleInput(input);
  if (!roleArn) throw new DomainError('validation', 'aws_invalid_role_arn');
  await assertIntegrationLimit(ctx, 'aws');
  const { externalId } = await prepareAws(ctx);
  const integ = await ctx.db.run(async (tx) => {
    const row = await tx.integration.update({
      where: { organizationId_provider: { organizationId: ctx.organization.id, provider: 'aws' } },
      data: {
        status: 'connected',
        encryptedCredentials: new Uint8Array(encryptJson({ kind: 'aws', roleArn, externalId })),
        lastError: null,
      },
    });
    await audit(tx, ctx, {
      action: 'integration.connected',
      entityType: 'Integration',
      entityId: row.id,
      after: { provider: 'aws', roleArn },
    });
    return row;
  });
  // Validación inmediata (AssumeRole es rápido): si falla, queda en error con el motivo.
  const r = await syncIntegration(ctx.db, integ.id, inject);
  if ('error' in r && r.error)
    throw new DomainError('validation', 'integration_credentials_invalid', {
      cause: r.error.slice(0, 160),
    });
  return r;
}

/** Estado de configuración de las apps del lado de la plataforma (para la guía). */
export function integrationSetupStatus() {
  return {
    oauth: Object.fromEntries(
      (Object.keys(OAUTH_PROVIDERS) as (keyof typeof OAUTH_PROVIDERS)[]).map((p) => [
        p,
        oauthConfigured(p),
      ]),
    ) as Record<keyof typeof OAUTH_PROVIDERS, boolean>,
    aws: platformAwsAccount() !== null,
  };
}

/** Plantilla prellenada con el ExternalId de la organización (descarga manual). */
export async function awsTemplateForOrganization(ctx: RequestContext) {
  const p = await prepareAws(ctx);
  if (!p.platformAccountId) throw new DomainError('conflict', 'aws_platform_not_configured');
  return awsCloudFormationTemplate({
    platformAccountId: p.platformAccountId,
    externalId: p.externalId,
  });
}
