/**
 * AWS (D-39): no admite OAuth. El cliente crea en su cuenta un rol de solo lectura
 * (SecurityAudit) que confía en la cuenta de la plataforma con un ExternalId único
 * por organización; la plataforma lo asume con STS y obtiene credenciales temporales.
 * Sin claves del cliente.
 */
import { randomBytes } from 'node:crypto';
import type { CheckOutcomeResult } from '../monitoring/domains';

export interface AwsRoleCredentials {
  roleArn: string;
  externalId: string;
}

const ROLE_ARN = /^arn:aws:iam::(\d{12}):role\/[\w+=,.@/-]{1,512}$/;

export function parseRoleArn(arn: string): { accountId: string } | null {
  const m = ROLE_ARN.exec(arn.trim());
  return m ? { accountId: m[1]! } : null;
}

export function newExternalId() {
  return `atl-${randomBytes(16).toString('hex')}`;
}

/** Cuenta AWS de la plataforma (en la que confía el rol del cliente). */
export function platformAwsAccount(env: NodeJS.ProcessEnv = process.env) {
  const id = env.AWS_PLATFORM_ACCOUNT_ID;
  return id &&
    /^\d{12}$/.test(id) &&
    env.AWS_PLATFORM_ACCESS_KEY_ID &&
    env.AWS_PLATFORM_SECRET_ACCESS_KEY
    ? id
    : null;
}

/** Política de confianza que el cliente pega al crear el rol. */
export function awsTrustPolicy(platformAccountId: string, externalId: string) {
  return {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { AWS: `arn:aws:iam::${platformAccountId}:root` },
        Action: 'sts:AssumeRole',
        Condition: { StringEquals: { 'sts:ExternalId': externalId } },
      },
    ],
  };
}

/** Lecturas que necesita el conector (inyectables en tests). */
export interface AwsReader {
  accountSummary(): Promise<Record<string, number>>;
  passwordPolicy(): Promise<{ MinimumPasswordLength?: number } | null>;
  trails(): Promise<{ arn: string; multiRegion: boolean; logging: boolean }[]>;
  publicAccessBlock(accountId: string): Promise<Record<string, boolean> | null>;
}

export async function runAwsChecks(
  reader: AwsReader,
  accountId: string,
): Promise<{ account: string; results: CheckOutcomeResult[] }> {
  const r: CheckOutcomeResult[] = [];
  const safe = async (key: string, fn: () => Promise<CheckOutcomeResult>) => {
    try {
      r.push(await fn());
    } catch (e) {
      r.push({
        key,
        status: 'error',
        details: { error: String((e as Error).message).slice(0, 200) },
      });
    }
  };
  await safe('aws.root_mfa', async () => {
    const s = await reader.accountSummary();
    return {
      key: 'aws.root_mfa',
      status: s.AccountMFAEnabled === 1 ? 'pass' : 'fail',
      details: {},
    };
  });
  await safe('aws.password_policy', async () => {
    const p = await reader.passwordPolicy();
    const len = p?.MinimumPasswordLength ?? 0;
    return {
      key: 'aws.password_policy',
      status: len >= 14 ? 'pass' : 'fail',
      details: { minimumLength: len || null },
    };
  });
  await safe('aws.cloudtrail', async () => {
    const t = await reader.trails();
    const ok = t.some((x) => x.multiRegion && x.logging);
    return { key: 'aws.cloudtrail', status: ok ? 'pass' : 'fail', details: { trails: t.length } };
  });
  await safe('aws.s3_public_block', async () => {
    const b = await reader.publicAccessBlock(accountId);
    const all =
      !!b &&
      ['BlockPublicAcls', 'IgnorePublicAcls', 'BlockPublicPolicy', 'RestrictPublicBuckets'].every(
        (k) => b[k] === true,
      );
    return { key: 'aws.s3_public_block', status: all ? 'pass' : 'fail', details: { config: b } };
  });
  return { account: accountId, results: r };
}

/** Lector real: asume el rol del cliente y usa los SDK oficiales. */
export async function nodeAwsReader(
  creds: AwsRoleCredentials,
): Promise<{ reader: AwsReader; accountId: string }> {
  const parsed = parseRoleArn(creds.roleArn);
  if (!parsed) throw new Error('aws_invalid_role_arn');
  if (!platformAwsAccount()) throw new Error('aws_platform_not_configured');
  const { STSClient, AssumeRoleCommand } = await import('@aws-sdk/client-sts');
  const region = process.env.AWS_PLATFORM_REGION ?? 'us-east-1';
  const sts = new STSClient({
    region,
    credentials: {
      accessKeyId: process.env.AWS_PLATFORM_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_PLATFORM_SECRET_ACCESS_KEY!,
    },
  });
  const assumed = await sts.send(
    new AssumeRoleCommand({
      RoleArn: creds.roleArn,
      RoleSessionName: 'atalaya-audit',
      ExternalId: creds.externalId,
      DurationSeconds: 900,
    }),
  );
  const c = assumed.Credentials;
  if (!c?.AccessKeyId || !c.SecretAccessKey) throw new Error('aws_assume_role_failed');
  const credentials = {
    accessKeyId: c.AccessKeyId,
    secretAccessKey: c.SecretAccessKey,
    sessionToken: c.SessionToken,
  };
  const { IAMClient, GetAccountSummaryCommand, GetAccountPasswordPolicyCommand } =
    await import('@aws-sdk/client-iam');
  const { CloudTrailClient, DescribeTrailsCommand, GetTrailStatusCommand } =
    await import('@aws-sdk/client-cloudtrail');
  const { S3ControlClient, GetPublicAccessBlockCommand } =
    await import('@aws-sdk/client-s3-control');
  const iam = new IAMClient({ region, credentials });
  const ct = new CloudTrailClient({ region, credentials });
  const s3c = new S3ControlClient({ region, credentials });
  const reader: AwsReader = {
    async accountSummary() {
      return ((await iam.send(new GetAccountSummaryCommand({}))).SummaryMap ?? {}) as Record<
        string,
        number
      >;
    },
    async passwordPolicy() {
      try {
        return (await iam.send(new GetAccountPasswordPolicyCommand({}))).PasswordPolicy ?? null;
      } catch (e) {
        if ((e as { name?: string }).name === 'NoSuchEntityException') return null;
        throw e;
      }
    },
    async trails() {
      const list =
        (await ct.send(new DescribeTrailsCommand({ includeShadowTrails: true }))).trailList ?? [];
      const out = [];
      for (const t of list.slice(0, 20)) {
        if (!t.TrailARN) continue;
        const st = await ct.send(new GetTrailStatusCommand({ Name: t.TrailARN }));
        out.push({
          arn: t.TrailARN,
          multiRegion: Boolean(t.IsMultiRegionTrail),
          logging: Boolean(st.IsLogging),
        });
      }
      return out;
    },
    async publicAccessBlock(accountId) {
      try {
        return ((await s3c.send(new GetPublicAccessBlockCommand({ AccountId: accountId })))
          .PublicAccessBlockConfiguration ?? null) as Record<string, boolean> | null;
      } catch (e) {
        if ((e as { name?: string }).name === 'NoSuchPublicAccessBlockConfiguration') return null;
        throw e;
      }
    },
  };
  return { reader, accountId: parsed.accountId };
}
