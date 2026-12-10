import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  accessIssues,
  assetGaps,
  closeAccessReview,
  compareMatrix,
  createAccessReview,
  createAsset,
  createPerson,
  createRisk,
  decideAccessReviewItem,
  deleteAsset,
  diffSnapshots,
  exportMatrixCsv,
  getAccessReview,
  getComplianceOverview,
  grantAccess,
  grantAccessToPeople,
  importStaff,
  listRiskSuggestions,
  adoptRiskSuggestion,
  createXlsx,
  exportSoaXlsx,
  exportMatrixXlsx,
  readXlsxRows,
  listAccess,
  listRisks,
  matrixComplete,
  parseCsv,
  parseDateOnly,
  parseRiskMatrixConfig,
  previewPeopleImport,
  recomputeCompliance,
  revokeAccess,
  riskGaps,
  riskLevel,
  riskScore,
  saveMatrixSnapshot,
  setAccessEvidence,
  terminatePerson,
  toCsv,
  updateAsset,
  updateRisk,
  type RequestContext,
} from '../src';

describe('fechas desde formularios', () => {
  it('vacío o null no se convierte en 1970', async () => {
    const { optionalDateInput, requiredDateInput } = await import('../src/lib/input');
    expect(optionalDateInput.parse(null)).toBeNull();
    expect(optionalDateInput.parse('')).toBeNull();
    expect(optionalDateInput.parse(undefined)).toBeUndefined();
    expect(optionalDateInput.parse('2026-03-01')).toEqual(new Date('2026-03-01'));
    expect(() => requiredDateInput.parse(null)).toThrow();
    expect(() => requiredDateInput.parse('')).toThrow();
  });
});

describe('reglas puras de los registros', () => {
  it('puntaje y nivel de riesgo', () => {
    expect(riskScore(4, 5)).toBe(20);
    expect(riskScore(null, 3)).toBeNull();
    expect(() => riskScore(6, 1)).toThrow(RangeError);
    expect([4, 9, 16, 17].map((s) => riskLevel(s))).toEqual(['low', 'medium', 'high', 'critical']);
  });

  it('configuración de matriz inválida vuelve al valor por defecto', () => {
    expect(
      parseRiskMatrixConfig({ size: 4, thresholds: { low: 5, medium: 3, high: 9 } }).thresholds,
    ).toEqual({
      low: 4,
      medium: 9,
      high: 16,
    });
    expect(parseRiskMatrixConfig(null).size).toBe(5);
  });

  it('brechas de activos, riesgos y accesos', () => {
    expect(assetGaps({ classification: null, criticality: 'high', ownerPersonId: null })).toEqual([
      'classification',
      'owner',
    ]);
    const full = {
      ownerPersonId: 'p',
      inherentImpact: 3,
      inherentProbability: 3,
      treatment: 'mitigate' as const,
      residualImpact: 1,
      residualProbability: 2,
      controlCount: 0,
    };
    expect(riskGaps(full)).toEqual(['controls']);
    expect(riskGaps({ ...full, treatment: 'accept' })).toEqual([]);
    expect(
      accessIssues({
        id: 'g',
        personStatus: 'inactive',
        revokedAt: null,
        hasGrantEvidence: false,
        hasRevocationEvidence: false,
      }),
    ).toEqual(['missing_grant_evidence', 'incomplete_offboarding']);
    expect(matrixComplete([], () => [])).toBeUndefined();
    expect(matrixComplete([1, 2], (n) => (n === 2 ? ['x'] : []))).toBe(false);
  });

  it('compara versiones por código', () => {
    const d = diffSnapshots(
      [
        { code: 'A1', name: 'Laptop', owner: 'Ana' },
        { code: 'A2', name: 'CRM' },
      ],
      [
        { code: 'A1', name: 'Laptop', owner: 'Beto' },
        { code: 'A3', name: 'ERP' },
      ],
    );
    expect(d).toEqual({
      added: ['A3'],
      removed: ['A2'],
      changed: [{ code: 'A1', fields: [{ field: 'owner', before: 'Ana', after: 'Beto' }] }],
    });
  });

  it('CSV: comillas, separador ; y neutraliza fórmulas al exportar', () => {
    expect(parseCsv('a;b\n"x;1";"di ""hola"""\n')).toEqual([
      ['a', 'b'],
      ['x;1', 'di "hola"'],
    ]);
    const out = toCsv([
      ['code', 'name'],
      ['A1', '=HYPERLINK("http://x")'],
    ]);
    expect(out).toContain(`"'=HYPERLINK(""http://x"")"`);
  });

  it('fechas dd-mm-aaaa y aaaa-mm-dd, rechaza fechas imposibles', () => {
    expect(parseDateOnly('31-01-2026')?.toISOString()).toBe('2026-01-31T00:00:00.000Z');
    expect(parseDateOnly('2026-02-30')).toBeNull();
  });

  it('vista previa de importación con errores por línea', () => {
    const p = previewPeopleImport(
      'Nombre,Apellido,Correo,Área,Fecha de ingreso\n' +
        'Ana,Pérez,ana@acme.cl,Tecnología,01-03-2024\n' +
        'Beto,Soto,no-es-correo,,\n' +
        'Ana,Pérez,ANA@acme.cl,,\n' +
        'Caro,Díaz,caro@acme.cl,,31-02-2024\n',
    );
    expect(p.valid.map((r) => r.email)).toEqual(['ana@acme.cl']);
    expect(p.errors.map((e) => e.line)).toEqual([3, 4, 5]);
    expect(previewPeopleImport('foo,bar\n1,2').errors[0]?.message).toMatch(/Falta la columna/);
  });
});

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());

let owner: RequestContext;
let viewer: RequestContext;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Registros');
  const orgInfo = { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' };
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: orgInfo,
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
  const vu = await prisma.user.create({ data: { email: 'v@reg.test', name: 'V' } });
  const vm = await prisma.membership.create({
    data: { organizationId: org.id, userId: vu.id, role: 'viewer' },
  });
  viewer = {
    ...owner,
    user: { ...vu, isPlatformAdmin: false },
    membership: { id: vm.id, role: 'viewer' },
  };
}, 120_000);

const controlStatus = async (code: string) => {
  await recomputeCompliance(owner.db, owner.organization.id);
  const ov = await getComplianceOverview(owner);
  return [...ov.themes, ...ov.sections].flatMap((g) => g.items).find((i) => i.code === code);
};

describe('Personal, Activos, Riesgos y Accesos', () => {
  let ana: { id: string };
  let crm: { id: string; code: string };

  it('importa personal desde CSV (vista previa → aplicar) y crea departamentos', async () => {
    const csv =
      'Nombre;Apellido;Correo;Departamento\nAna;Pérez;ana@acme.cl;Tecnología\nBeto;Soto;beto@acme.cl;Ventas\n';
    const dry = await importStaff(owner, csv, { dryRun: true });
    expect(dry).toEqual(expect.objectContaining({ applied: false, created: 0 }));
    expect(await prisma.person.count({ where: { organizationId: owner.organization.id } })).toBe(0);
    const res = await importStaff(owner, csv, { dryRun: false });
    expect(res).toEqual(expect.objectContaining({ applied: true, created: 2 }));
    const again = await importStaff(owner, csv, { dryRun: false });
    expect(again).toEqual(expect.objectContaining({ created: 0, updated: 2 }));
    ana = await prisma.person.findFirstOrThrow({ where: { email: 'ana@acme.cl' } });
    await expect(
      createPerson(owner, { firstName: 'X', lastName: 'Y', email: 'ana@acme.cl' }),
    ).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(
      createPerson(viewer, { firstName: 'X', lastName: 'Y', email: 'x@acme.cl' }),
    ).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('activos con código A{n}-{año} y la evidencia de inventario se cumple al completarlos', async () => {
    const year = new Date().getUTCFullYear();
    const laptop = await createAsset(owner, { name: 'Laptop gerencia', type: 'hardware' });
    crm = await createAsset(owner, { name: 'CRM', type: 'application', inAccessMatrix: true });
    expect(laptop.code).toBe(`A1-${year}`);
    expect(crm.code).toBe(`A2-${year}`);
    await expect(updateAsset(owner, laptop.id, { inAccessMatrix: true })).rejects.toMatchObject({
      message: 'only_systems_in_access_matrix',
    });
    // Un servicio con cuentas (p. ej. AWS) sí puede entrar a la matriz.
    const aws = await createAsset(owner, { name: 'AWS', type: 'service', inAccessMatrix: true });
    expect(aws.inAccessMatrix).toBe(true);
    await expect(updateAsset(owner, aws.id, { type: 'hardware' })).rejects.toMatchObject({
      message: 'only_systems_in_access_matrix',
    });
    await updateAsset(owner, aws.id, { inAccessMatrix: false });
    await deleteAsset(owner, aws.id);

    expect((await controlStatus('A.5.9'))?.evidencesMet).toBe(0);
    for (const a of [laptop, crm]) {
      await updateAsset(owner, a.id, {
        classification: 'internal',
        criticality: 'high',
        ownerPersonId: ana.id,
      });
    }
    const st = await controlStatus('A.5.9');
    expect(st).toEqual(
      expect.objectContaining({ evidencesMet: 1, evidencesTotal: 2, status: 'partial' }),
    );
  });

  it('riesgos: escala, controles del Anexo A y evidencia de la matriz', async () => {
    await expect(createRisk(owner, { name: 'Fuga', inherentImpact: 6 })).rejects.toMatchObject({
      message: 'value_out_of_scale',
    });
    await expect(createRisk(owner, { name: 'Fuga', controlCodes: ['9.9'] })).rejects.toThrow();
    const r = await createRisk(owner, {
      name: 'Fuga de datos de clientes',
      ownerPersonId: ana.id,
      inherentImpact: 5,
      inherentProbability: 4,
      treatment: 'mitigate',
      assetIds: [crm.id],
    });
    let list = await listRisks(owner);
    expect(list.risks[0]).toEqual(
      expect.objectContaining({
        inherentScore: 20,
        inherentLevel: 'critical',
        gaps: ['controls', 'residual'],
      }),
    );
    await updateRisk(owner, r.id, {
      controlCodes: ['8.24', 'A.5.15'],
      residualImpact: 2,
      residualProbability: 2,
    });
    list = await listRisks(owner);
    expect(list.risks[0]!.gaps).toEqual([]);
    expect(list.risks[0]!.controls.map((c) => c.requirement.code).sort()).toEqual([
      'A.5.15',
      'A.8.24',
    ]);
    const st = await controlStatus('6.1.2');
    expect(st?.evidencesMet).toBe(1);
  });

  it('accesos: evidencia, baja incompleta al terminar a la persona y revocación', async () => {
    const g = await grantAccess(owner, { personId: ana.id, systemAssetId: crm.id, role: 'Admin' });
    await expect(deleteAsset(owner, crm.id)).rejects.toMatchObject({
      message: 'asset_has_active_access',
    });
    let access = await listAccess(owner);
    expect(access.grants[0]!.issues).toEqual(['missing_grant_evidence']);
    await setAccessEvidence(owner, g.id, { evidenceUrl: 'https://tickets.example.com/1' });
    expect((await controlStatus('A.5.15'))?.evidencesMet).toBe(1);

    const t = await terminatePerson(owner, ana.id, { terminationDate: '2026-11-30' });
    expect(t.pendingAccessGrants).toBe(1);
    access = await listAccess(owner);
    expect(access.grants[0]!.issues).toEqual(['incomplete_offboarding']);
    expect((await controlStatus('A.6.5'))?.status).not.toBe('compliant');
    await expect(
      grantAccess(owner, { personId: ana.id, systemAssetId: crm.id, role: 'User' }),
    ).rejects.toMatchObject({ message: 'person_inactive' });

    await revokeAccess(owner, g.id, { revocationEvidenceUrl: 'https://tickets.example.com/2' });
    access = await listAccess(owner);
    expect(access.grants[0]!.issues).toEqual([]);
    const events = await prisma.domainEvent.findMany({ where: { type: 'person.terminated' } });
    expect(events).toHaveLength(1);
  });

  it('campaña de revisión: no se cierra con pendientes; revocar da de baja el acceso', async () => {
    const beto = await prisma.person.findFirstOrThrow({ where: { email: 'beto@acme.cl' } });
    const g = await grantAccess(owner, {
      personId: beto.id,
      systemAssetId: crm.id,
      role: 'Ventas',
      evidenceUrl: 'https://tickets.example.com/3',
    });
    const c = await createAccessReview(owner, {
      name: 'Q4 2026',
      startsAt: '2026-12-01',
      dueAt: '2026-12-15',
    });
    const detail = await getAccessReview(owner, c.id);
    expect(detail.items).toHaveLength(1);
    expect(detail.items[0]!.reviewerPersonId).toBe(ana.id); // dueño del sistema
    await expect(closeAccessReview(owner, c.id)).rejects.toMatchObject({
      message: 'campaign_has_pending_items',
    });
    await decideAccessReviewItem(owner, detail.items[0]!.id, {
      decision: 'revoke',
      revocationEvidenceUrl: 'https://tickets.example.com/4',
    });
    expect(
      (await prisma.accessGrant.findUniqueOrThrow({ where: { id: g.id } })).revokedAt,
    ).not.toBeNull();
    await closeAccessReview(owner, c.id);
    const st = await controlStatus('A.5.18');
    // Los chequeos de proveedores no conectados no cuentan (D-40): documento + 2 de matriz.
    expect(st).toEqual(expect.objectContaining({ evidencesTotal: 3 }));
    expect(st!.evidencesMet).toBeGreaterThanOrEqual(2);
  });

  it('versiones de matriz: guardar, comparar con el estado actual y exportar CSV', async () => {
    const s1 = await saveMatrixSnapshot(owner, 'assets', { note: 'Inicial' });
    expect(s1.version).toBe(1);
    const laptop = await prisma.asset.findFirstOrThrow({ where: { name: 'Laptop gerencia' } });
    await updateAsset(owner, laptop.id, { criticality: 'low' });
    const d = await compareMatrix(owner, 'assets', 1);
    expect(d.changed).toEqual([
      { code: laptop.code, fields: [{ field: 'criticality', before: 'high', after: 'low' }] },
    ]);
    const csv = await exportMatrixCsv(owner, 'assets');
    expect(csv.split('\r\n')[0]).toContain('code,name,type,classification');
    expect(csv).toContain('Laptop gerencia');
    await expect(saveMatrixSnapshot(viewer, 'assets', {})).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('aislamiento: otra organización no ve los registros', async () => {
    const other = await createOrgWithOwner(prisma, 'Otra');
    const db = forTenant({ organizationId: other.org.id, userId: other.user.id }, prisma);
    expect(await db.run((tx) => tx.asset.findMany())).toHaveLength(0);
    expect(await db.run((tx) => tx.person.findMany())).toHaveLength(0);
  });

  it('Excel: importa personal desde XLSX y exporta SoA y matriz', async () => {
    const xlsx = createXlsx([
      {
        name: 'Personal',
        rows: [
          ['Nombre', 'Apellido', 'Correo', 'Departamento'],
          ['Caro', 'Díaz', 'caro@acme.cl', 'Tecnología'],
        ],
      },
    ]);
    const res = await importStaff(owner, xlsx, { dryRun: false });
    expect(res).toEqual(expect.objectContaining({ applied: true, created: 1 }));
    await expect(
      importStaff(owner, Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0]), { dryRun: true }),
    ).rejects.toMatchObject({ code: 'validation' });

    const soa = readXlsxRows(await exportSoaXlsx(viewer));
    expect(soa[0]).toEqual(expect.arrayContaining(['Control', '¿Aplica?', 'Justificación']));
    expect(soa).toHaveLength(94); // encabezado + 93 controles
    expect(soa[1]![0]).toBe('A.5.1');

    const m = readXlsxRows(await exportMatrixXlsx(viewer, 'assets'));
    expect(m[0]!.length).toBeGreaterThan(1);
    expect(await prisma.person.count({ where: { email: 'caro@acme.cl' } })).toBe(1);
  });

  it('catálogo de riesgos: sugiere por tipo de activo y adopta una sola vez', async () => {
    const list = await listRiskSuggestions(viewer);
    expect(list.length).toBeGreaterThan(0);
    const sg = list.find((x) => !x.adopted)!;
    const r = await adoptRiskSuggestion(owner, { key: sg.key });
    const ctrls = await prisma.riskTreatmentControl.count({ where: { riskId: r.id } });
    expect(ctrls).toBe(sg.controls.length);
    await expect(adoptRiskSuggestion(owner, { key: sg.key })).rejects.toMatchObject({
      code: 'conflict',
    });
    expect((await listRiskSuggestions(viewer)).find((x) => x.key === sg.key)?.adopted).toBe(true);
    await expect(adoptRiskSuggestion(viewer, { key: sg.key })).rejects.toThrow();
  });
  it('accesos por sistema: varias personas con un rol, sin duplicar ni a inactivos', async () => {
    const aws = await createAsset(owner, {
      name: 'AWS prod',
      type: 'service',
      inAccessMatrix: true,
    });
    const beto = await prisma.person.findFirstOrThrow({ where: { email: 'beto@acme.cl' } });
    const caro = await prisma.person.findFirstOrThrow({ where: { email: 'caro@acme.cl' } });
    const res = await grantAccessToPeople(owner, aws.id, {
      personIds: [beto.id, caro.id, ana.id],
      role: 'ReadOnly',
    });
    // ana fue terminada en un test anterior: se omite.
    expect(res.created.map((g) => g.personId).sort()).toEqual([beto.id, caro.id].sort());
    expect(res.skipped).toEqual([ana.id]);
    const again = await grantAccessToPeople(owner, aws.id, { personIds: [beto.id], role: 'Admin' });
    expect(again.created).toHaveLength(0);
    await expect(
      grantAccessToPeople(viewer, aws.id, { personIds: [beto.id], role: 'x' }),
    ).rejects.toThrow();
    const laptop = await createAsset(owner, { name: 'Notebook', type: 'hardware' });
    await expect(
      grantAccessToPeople(owner, laptop.id, { personIds: [beto.id], role: 'x' }),
    ).rejects.toMatchObject({ message: 'system_not_in_access_matrix' });
  });
});
