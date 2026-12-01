/**
 * Carga el catálogo NMX (cláusulas, controles, atributos) y el plan de implementación.
 *
 * Fuente: `nmx-index.json` (versionado, solo códigos y títulos) y, si existen,
 * los `*.full.json` locales con el texto completo (D-04). Sin ellos el catálogo
 * queda con títulos y sin texto, y se avisa cómo generarlos (DECISIONS D-19).
 */
import {
  ATTRIBUTE_DIMENSIONS,
  evidenceCode,
  hasFullCatalog,
  loadNmxFull,
  loadNmxIndex,
  BASE_TRAININGS,
  CHECKS,
  OPERATIONAL_EVIDENCES,
  MATRIX_EVIDENCES,
  NMX_IMPLEMENTATION_PLAN,
  parseRequirementKey,
  PRIMARY_FRAMEWORK_KEY,
  type Nmx27002Control,
} from '@atalaya/catalog';
import type { SystemPrisma } from '../client';

/** Código en base de datos: cláusulas "6.1.2", Anexo A "A.5", "A.8.24". */
export const controlDbCode = (code: string) => `A.${code}`;

/** Capacitaciones base del catálogo global (visibles para todas las organizaciones). */
export async function seedBaseTrainings(prisma: SystemPrisma) {
  for (const t of BASE_TRAININGS) {
    const existing = await prisma.training.findFirst({
      where: { organizationId: null, title: t.title },
    });
    const data = {
      title: t.title,
      description: t.description,
      contentType: 'text' as const,
      content: t.content,
      passingScore: t.passingScore,
    };
    const training = existing
      ? await prisma.training.update({ where: { id: existing.id }, data })
      : await prisma.training.create({ data });
    await prisma.quizQuestion.deleteMany({ where: { trainingId: training.id } });
    for (const [i, q] of t.questions.entries()) {
      await prisma.quizQuestion.create({
        data: {
          trainingId: training.id,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          sortOrder: i,
        },
      });
    }
  }
}

export async function seedNmxCatalog(prisma: SystemPrisma, log: (m: string) => void = console.log) {
  const fw = await prisma.framework.findUniqueOrThrow({ where: { key: PRIMARY_FRAMEWORK_KEY } });
  const version = await prisma.frameworkVersion.findFirstOrThrow({
    where: { frameworkId: fw.id, variant: '' },
    orderBy: { createdAt: 'asc' },
  });
  const index = loadNmxIndex();
  const full = hasFullCatalog() ? loadNmxFull() : null;
  if (!full) {
    log(
      '⚠ Catálogo NMX sin texto completo: faltan packages/catalog/data/*.full.json.\n' +
        '  Coloca los PDF en docs/normas/ y ejecuta scripts/extract-normas.py (ver docs/normas/README.md).',
    );
  }
  await prisma.frameworkVersion.update({
    where: { id: version.id },
    data: { sourceSha256: index.sources['27001'].sha256 },
  });

  const clauseText = new Map(full?.n27001.clauses.map((c) => [c.code, c.text]) ?? []);
  const controlText = new Map(full?.n27001.controls.map((c) => [c.code, c.text]) ?? []);
  const guidance = new Map<string, Nmx27002Control>(
    full?.n27002.controls.map((c) => [c.code, c]) ?? [],
  );

  const ids = new Map<string, string>(); // código en BD → id
  let sort = 0;
  async function upsert(data: {
    code: string;
    title: string;
    kind: 'section' | 'clause' | 'theme' | 'control';
    parentCode: string | null;
    text?: string;
    purpose?: string;
    guidance?: string;
    otherInfo?: string;
  }) {
    sort += 1;
    const textFields = full
      ? {
          text: data.text || null,
          purpose: data.purpose || null,
          guidance: data.guidance || null,
          otherInfo: data.otherInfo || null,
        }
      : {};
    const parentId = data.parentCode ? (ids.get(data.parentCode) ?? null) : null;
    const row = await prisma.requirement.upsert({
      where: { frameworkVersionId_code: { frameworkVersionId: version.id, code: data.code } },
      update: { title: data.title, kind: data.kind, parentId, sortOrder: sort, ...textFields },
      create: {
        frameworkVersionId: version.id,
        code: data.code,
        title: data.title,
        kind: data.kind,
        parentId,
        sortOrder: sort,
        ...textFields,
      },
    });
    ids.set(data.code, row.id);
    return row;
  }

  for (const c of index.clauses) {
    await upsert({ ...c, text: clauseText.get(c.code) });
  }
  for (const t of index.themes) {
    await upsert({ code: controlDbCode(t.code), title: t.title, kind: 'theme', parentCode: null });
  }
  for (const c of index.controls) {
    const g = guidance.get(c.code);
    const row = await upsert({
      code: controlDbCode(c.code),
      title: c.title,
      kind: 'control',
      parentCode: controlDbCode(c.theme),
      text: controlText.get(c.code),
      purpose: g?.purpose,
      guidance: g?.guidance,
      otherInfo: g?.otherInfo,
    });
    if (g) {
      for (const dimension of ATTRIBUTE_DIMENSIONS) {
        for (const value of g.attributes[dimension]) {
          await prisma.requirementAttribute.upsert({
            where: { requirementId_dimension_value: { requirementId: row.id, dimension, value } },
            update: {},
            create: { requirementId: row.id, dimension, value },
          });
        }
      }
    }
  }

  // Plan de implementación y evidencias derivadas (una por requisito y actividad).
  const evidenceCount = new Map<string, number>();
  let templates = 0;
  let evidences = 0;
  for (const phase of NMX_IMPLEMENTATION_PLAN) {
    const ph = await prisma.activityPhase.upsert({
      where: {
        frameworkVersionId_number: { frameworkVersionId: version.id, number: phase.number },
      },
      update: { name: phase.name },
      create: { frameworkVersionId: version.id, number: phase.number, name: phase.name },
    });
    for (const [i, a] of phase.activities.entries()) {
      const tpl = await prisma.activityTemplate.upsert({
        where: { phaseId_key: { phaseId: ph.id, key: a.key } },
        update: { title: a.title, description: a.description, sortOrder: i },
        create: {
          phaseId: ph.id,
          key: a.key,
          title: a.title,
          description: a.description,
          sortOrder: i,
        },
      });
      templates += 1;
      for (const key of a.requirements) {
        const { kind, code } = parseRequirementKey(key);
        const dbCode = kind === 'control' ? controlDbCode(code) : code;
        const requirementId = ids.get(dbCode);
        if (!requirementId) throw new Error(`Requisito ${key} de la actividad ${a.key} no existe`);
        await prisma.activityTemplateRequirement.upsert({
          where: {
            activityTemplateId_requirementId: { activityTemplateId: tpl.id, requirementId },
          },
          update: {},
          create: { activityTemplateId: tpl.id, requirementId },
        });
        const n = (evidenceCount.get(key) ?? 0) + 1;
        evidenceCount.set(key, n);
        const evCode = evidenceCode(key, n);
        const fuente =
          kind === 'control'
            ? `PROY-NMX-I-27001-NYCE-2022 Anexo A, control ${code}`
            : `PROY-NMX-I-27001-NYCE-2022 cláusula ${code}`;
        await prisma.evidenceRequirement.upsert({
          where: { requirementId_code: { requirementId, code: evCode } },
          update: { title: a.title, activityTemplateId: tpl.id, fuente },
          create: {
            requirementId,
            code: evCode,
            title: a.title,
            sourceType: 'document',
            sourceKey: `activity:${a.key}`,
            activityTemplateId: tpl.id,
            fuente,
            derivada: true,
            reviewPeriodMonths: a.reviewPeriodMonths ?? 12,
          },
        });
        evidences += 1;
      }
    }
  }
  for (const m of MATRIX_EVIDENCES) {
    const { kind, code } = parseRequirementKey(m.requirement);
    const requirementId = ids.get(kind === 'control' ? controlDbCode(code) : code);
    if (!requirementId)
      throw new Error(`Requisito ${m.requirement} de la evidencia ${m.code} no existe`);
    const fuente =
      kind === 'control'
        ? `PROY-NMX-I-27001-NYCE-2022 Anexo A, control ${code}`
        : `PROY-NMX-I-27001-NYCE-2022 cláusula ${code}`;
    await prisma.evidenceRequirement.upsert({
      where: { requirementId_code: { requirementId, code: m.code } },
      update: { title: m.title, sourceKey: m.sourceKey, fuente },
      create: {
        requirementId,
        code: m.code,
        title: m.title,
        sourceType: 'matrix',
        sourceKey: m.sourceKey,
        fuente,
        derivada: true,
      },
    });
    evidences += 1;
  }
  // Chequeos de monitoreo: definición global, controles que respaldan y evidencia `check`.
  for (const c of CHECKS) {
    const { controls, ...def } = c;
    await prisma.checkDefinition.upsert({ where: { key: c.key }, update: def, create: def });
    for (const ctl of controls) {
      const { code } = parseRequirementKey(ctl);
      const requirementId = ids.get(controlDbCode(code));
      if (!requirementId) throw new Error(`Control ${ctl} del chequeo ${c.key} no existe`);
      await prisma.checkRequirement.upsert({
        where: { checkKey_requirementId: { checkKey: c.key, requirementId } },
        update: {},
        create: { checkKey: c.key, requirementId },
      });
      const evCode = `${code}-${c.key}`;
      await prisma.evidenceRequirement.upsert({
        where: { requirementId_code: { requirementId, code: evCode } },
        update: { title: c.title },
        create: {
          requirementId,
          code: evCode,
          title: c.title,
          sourceType: 'check',
          sourceKey: `check:${c.key}`,
          fuente: `PROY-NMX-I-27001-NYCE-2022 Anexo A, control ${code}`,
          derivada: true,
        },
      });
      evidences += 1;
    }
  }
  // Fase 7: evidencias de capacitación, incidentes y pentesting.
  for (const ev of OPERATIONAL_EVIDENCES) {
    const { kind, code } = parseRequirementKey(ev.requirement);
    const requirementId = ids.get(kind === 'control' ? controlDbCode(code) : code);
    if (!requirementId)
      throw new Error(`Requisito ${ev.requirement} de la evidencia ${ev.code} no existe`);
    const fuente =
      kind === 'control'
        ? `PROY-NMX-I-27001-NYCE-2022 Anexo A, control ${code}`
        : `PROY-NMX-I-27001-NYCE-2022 cláusula ${code}`;
    await prisma.evidenceRequirement.upsert({
      where: { requirementId_code: { requirementId, code: ev.code } },
      update: { title: ev.title, sourceType: ev.sourceType, sourceKey: ev.sourceKey, fuente },
      create: {
        requirementId,
        code: ev.code,
        title: ev.title,
        sourceType: ev.sourceType,
        sourceKey: ev.sourceKey,
        fuente,
        derivada: true,
      },
    });
    evidences += 1;
  }
  log(
    `✔ Catálogo NMX: ${index.clauses.length} cláusulas, ${index.controls.length} controles, ` +
      `${templates} actividades, ${evidences} evidencias${full ? ' (con texto completo)' : ' (solo títulos)'}`,
  );
  return { frameworkVersionId: version.id };
}
