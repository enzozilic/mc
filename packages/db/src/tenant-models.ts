/**
 * Modelos de tenant: todos los que tienen campo `organizationId`.
 * `tenant-models.test.ts` verifica que esta lista coincide con schema.prisma,
 * y `rls.test.ts` que cada tabla tiene RLS activado en la base de datos.
 */
export const TENANT_MODELS = [
  'OrganizationSettings',
  'Membership',
  'Invitation',
  'SecurityCommitteeMember',
  'OrgFramework',
  'Lead',
  'AuditLog',
  'DomainEvent',
  'Notification',
  'UserPreference',
  'OrgSequence',
  'File',
  'Comment',
  'OrgActivity',
  'ActivityTransition',
  'ActivityLink',
  'Document',
  'DocumentVersion',
  'DocumentReview',
  'DocumentRequirement',
  'ControlApplicability',
  'EvidenceLink',
  'ControlStatus',
  'Department',
  'Person',
  'Asset',
  'Risk',
  'RiskAsset',
  'RiskTreatmentControl',
  'MatrixSnapshot',
  'AccessGrant',
  'AccessReviewCampaign',
  'AccessReviewItem',
  'ImportJob',
  'Task',
  'TaskAssignmentRule',
  'OnboardingStep',
  'Integration',
  'CheckResult',
  'MonitoredDomain',
  'Device',
  'IngestToken',
  'TrustReport',
  'TrustReportFramework',
  'TrustReportDocument',
  'TrustCategory',
  'TrustItem',
  'TrustFaq',
  'TrustCustomReport',
  'ShareLink',
  'TrustAccessRequest',
  'ShareLinkVisit',
  'AuditExport',
  'PentestProject',
  'PentestFinding',
  'ScanSchedule',
  'Training',
  'QuizQuestion',
  'TrainingCampaign',
  'TrainingAssignment',
  'Incident',
  'IncidentEvent',
  'IncidentAsset',
  'AiConversation',
  'AiMessage',
  'DocumentChunk',
  'ControlEvidence',
  'ControlEvidenceFile',
] as const;

export type TenantModel = (typeof TENANT_MODELS)[number];

/** Modelos cuyo organizationId nulo significa "catálogo global, legible por todos". */
export const GLOBAL_READABLE_MODELS: readonly TenantModel[] = ['Training', 'QuizQuestion'];

/** Catálogo global: la app solo puede leer. */
export const READ_ONLY_GLOBAL_MODELS = [
  'Plan',
  'Framework',
  'FrameworkVersion',
  'Requirement',
  'RequirementAttribute',
  'EvidenceRequirement',
  'RequirementMapping',
  'ActivityPhase',
  'ActivityTemplate',
  'ActivityTemplateRequirement',
  'CheckDefinition',
  'CheckRequirement',
  'RiskCatalogItem',
] as const;

/** Tablas de Auth.js: solo accesibles con el cliente de sistema. */
export const AUTH_MODELS = ['Account', 'Session', 'VerificationToken'] as const;

/** Lee schema.prisma y devuelve los modelos con campo organizationId. */
export function parseTenantModels(schema: string): string[] {
  const out: string[] = [];
  const re = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  for (const m of schema.matchAll(re)) {
    if (/^\s+organizationId\s+String/m.test(m[2] ?? '')) out.push(m[1]!);
  }
  return out;
}
