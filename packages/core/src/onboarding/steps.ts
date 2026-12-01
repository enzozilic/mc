/**
 * Primeros pasos: 16 pasos en 5 bloques. Muchos se completan solos a partir de
 * hechos de la organización; el resto con «Marcar como completado».
 */

export interface OnboardingFacts {
  people: number;
  trainingCampaigns: number;
  integrations: number;
  domains: number;
  devices: number;
  startedActivities: number;
  approvedDocuments: number;
  assets: number;
  risks: number;
  accessGrants: number;
  applicabilityDecisions: number;
  trustReportPublished: boolean;
  salesMembers: number;
  members: number;
  committeeMembers: number;
}

export interface OnboardingStepDef {
  key: string;
  block: 'train' | 'monitor' | 'implement' | 'sales' | 'hero';
  href: string;
  /** Si existe, el paso se marca solo cuando devuelve true. */
  auto?: (f: OnboardingFacts) => boolean;
}

export const ONBOARDING_BLOCKS = ['train', 'monitor', 'implement', 'sales', 'hero'] as const;

export const ONBOARDING_STEPS: OnboardingStepDef[] = [
  { key: 'add-staff', block: 'train', href: '/staff', auto: (f) => f.people > 0 },
  {
    key: 'launch-training',
    block: 'train',
    href: '/trainings',
    auto: (f) => f.trainingCampaigns > 0,
  },
  {
    key: 'connect-integration',
    block: 'monitor',
    href: '/settings/integrations',
    auto: (f) => f.integrations > 0,
  },
  { key: 'add-domain', block: 'monitor', href: '/monitoring/domains', auto: (f) => f.domains > 0 },
  {
    key: 'enroll-device',
    block: 'monitor',
    href: '/monitoring/devices',
    auto: (f) => f.devices > 0,
  },
  {
    key: 'start-activity',
    block: 'implement',
    href: '/implementation',
    auto: (f) => f.startedActivities > 0,
  },
  {
    key: 'approve-document',
    block: 'implement',
    href: '/documents',
    auto: (f) => f.approvedDocuments > 0,
  },
  { key: 'asset-inventory', block: 'implement', href: '/assets', auto: (f) => f.assets > 0 },
  { key: 'risk-matrix', block: 'implement', href: '/risks', auto: (f) => f.risks > 0 },
  { key: 'access-matrix', block: 'implement', href: '/access', auto: (f) => f.accessGrants > 0 },
  {
    key: 'statement-applicability',
    block: 'implement',
    href: '/compliance',
    auto: (f) => f.applicabilityDecisions > 0,
  },
  {
    key: 'publish-trust-report',
    block: 'sales',
    href: '/trust-report',
    auto: (f) => f.trustReportPublished,
  },
  {
    key: 'invite-sales',
    block: 'sales',
    href: '/settings/members',
    auto: (f) => f.salesMembers > 0,
  },
  { key: 'invite-team', block: 'hero', href: '/settings/members', auto: (f) => f.members > 1 },
  {
    key: 'security-committee',
    block: 'hero',
    href: '/settings/company',
    auto: (f) => f.committeeMembers > 0,
  },
  { key: 'company-profile', block: 'hero', href: '/settings/company' },
];

export interface StepState {
  key: string;
  block: OnboardingStepDef['block'];
  href: string;
  done: boolean;
  completedBy: 'auto' | 'manual' | null;
  canMarkManually: boolean;
}

/**
 * Estado de cada paso: completado si hay registro guardado o si su condición
 * automática ya se cumple (y entonces se guarda como `auto` para que no "se
 * descomplete" si luego cambian los datos).
 */
export function evaluateOnboarding(
  facts: OnboardingFacts,
  stored: ReadonlyMap<string, 'auto' | 'manual'>,
): { steps: StepState[]; newlyAuto: string[]; done: number; total: number; blocksDone: number } {
  const newlyAuto: string[] = [];
  const steps = ONBOARDING_STEPS.map((s) => {
    let completedBy = stored.get(s.key) ?? null;
    if (!completedBy && s.auto?.(facts)) {
      completedBy = 'auto';
      newlyAuto.push(s.key);
    }
    return {
      key: s.key,
      block: s.block,
      href: s.href,
      done: completedBy !== null,
      completedBy,
      canMarkManually: completedBy === null,
    };
  });
  const blocksDone = ONBOARDING_BLOCKS.filter((b) =>
    steps.filter((s) => s.block === b).every((s) => s.done),
  ).length;
  return {
    steps,
    newlyAuto,
    done: steps.filter((s) => s.done).length,
    total: steps.length,
    blocksDone,
  };
}
