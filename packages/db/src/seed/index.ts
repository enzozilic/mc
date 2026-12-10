import { config } from 'dotenv';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPrismaClient, type SystemPrisma } from '../client';
import {
  FRAMEWORKS,
  PRIMARY_FRAMEWORK_KEY,
  DEFAULT_ASSET_TYPES,
  DEFAULT_CLASSIFICATION_SCALE,
  DEFAULT_CRITICALITY_SCALE,
  DEFAULT_RISK_MATRIX,
  DEMO_DEPARTMENTS,
  PLANS,
  RISK_CATALOG,
} from '@atalaya/catalog';

import { seedBaseTrainings, seedNmxCatalog } from './catalog';

export { seedBaseTrainings, seedNmxCatalog };

config({ path: resolve(import.meta.dirname, '../../../../.env') });

export const DEMO_ORG_SLUG = 'demo-spa';
export const DEMO_USERS = [
  { email: 'demo@atalaya.local', name: 'Daniela Demo', role: 'owner' as const },
  { email: 'consultor@atalaya.local', name: 'Carlos Consultor', role: 'consultant' as const },
  { email: 'ventas@atalaya.local', name: 'Valentina Ventas', role: 'sales' as const },
  { email: 'usuario@atalaya.local', name: 'Usuario Demo', role: 'editor' as const },
];

export async function seedPlatform(prisma: SystemPrisma) {
  for (const p of PLANS) {
    await prisma.plan.upsert({ where: { key: p.key }, update: p, create: p });
  }
  for (const f of FRAMEWORKS) {
    const { versions, ...data } = f;
    const fw = await prisma.framework.upsert({ where: { key: f.key }, update: data, create: data });
    for (const v of versions) {
      const variant = v.variant ?? '';
      await prisma.frameworkVersion.upsert({
        where: { frameworkId_version_variant: { frameworkId: fw.id, version: v.version, variant } },
        update: { sourceDocument: v.sourceDocument, isSampleData: v.isSampleData },
        create: {
          frameworkId: fw.id,
          version: v.version,
          variant,
          sourceDocument: v.sourceDocument,
          isSampleData: v.isSampleData,
        },
      });
    }
  }
  for (const r of RISK_CATALOG) {
    await prisma.riskCatalogItem.upsert({
      where: { assetType_name: { assetType: r.assetType, name: r.name } },
      update: { description: r.description },
      create: { assetType: r.assetType, name: r.name, description: r.description },
    });
  }
}

export async function seedDemoOrganization(prisma: SystemPrisma) {
  const plan = await prisma.plan.findUniqueOrThrow({ where: { key: 'business' } });
  const org = await prisma.organization.upsert({
    where: { slug: DEMO_ORG_SLUG },
    update: {},
    create: {
      name: 'Demo SpA',
      slug: DEMO_ORG_SLUG,
      timezone: 'America/Santiago',
      planId: plan.id,
    },
  });
  await prisma.organizationSettings.upsert({
    where: { organizationId: org.id },
    update: {},
    create: {
      organizationId: org.id,
      assetTypes: DEFAULT_ASSET_TYPES,
      criticalityScale: DEFAULT_CRITICALITY_SCALE,
      classificationScale: DEFAULT_CLASSIFICATION_SCALE,
      riskMatrixConfig: DEFAULT_RISK_MATRIX,
    },
  });
  for (const u of DEMO_USERS) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { email: u.email, name: u.name, emailVerified: new Date() },
    });
    await prisma.membership.upsert({
      where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
      update: { role: u.role },
      create: { organizationId: org.id, userId: user.id, role: u.role },
    });
  }
  for (const name of DEMO_DEPARTMENTS) {
    await prisma.department.upsert({
      where: { organizationId_name: { organizationId: org.id, name } },
      update: {},
      create: { organizationId: org.id, name },
    });
  }
  // Normas: la NMX contratada; el resto bloqueadas ("Contáctanos").
  const versions = await prisma.frameworkVersion.findMany({ include: { framework: true } });
  for (const v of versions) {
    const status = v.framework.key === PRIMARY_FRAMEWORK_KEY ? 'active' : 'locked';
    await prisma.orgFramework.upsert({
      where: {
        organizationId_frameworkVersionId: { organizationId: org.id, frameworkVersionId: v.id },
      },
      update: {},
      create: { organizationId: org.id, frameworkVersionId: v.id, status },
    });
  }
  await prisma.auditLog.create({
    data: {
      organizationId: org.id,
      actorType: 'system',
      action: 'seed.applied',
      entityType: 'Organization',
      entityId: org.id,
    },
  });
  return org;
}

async function main() {
  const prisma = createPrismaClient();
  try {
    await seedPlatform(prisma);
    await seedNmxCatalog(prisma);
    await seedBaseTrainings(prisma);
    const org = await seedDemoOrganization(prisma);
    console.log(`✔ Seed aplicado. Organización demo: ${org.name} (${org.slug})`);
    console.log(`  Usuarios: ${DEMO_USERS.map((u) => `${u.email} [${u.role}]`).join(', ')}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
