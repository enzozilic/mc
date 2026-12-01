/** Valores por defecto de configuración de una organización nueva. */
export const DEFAULT_ASSET_TYPES = [
  'hardware',
  'physical_location',
  'human_resource',
  'service',
  'software',
  'application',
  'other',
];
export const DEFAULT_CRITICALITY_SCALE = ['very_high', 'high', 'medium', 'low'];
export const DEFAULT_CLASSIFICATION_SCALE = ['public', 'internal', 'restricted', 'confidential'];
export const DEFAULT_RISK_MATRIX = { size: 5, thresholds: { low: 4, medium: 9, high: 16 } };

export const DEMO_DEPARTMENTS = [
  'Administración',
  'Comercial',
  'Innovación y Proyectos',
  'Marketing',
  'Operaciones',
  'Tecnología',
];

export const PLANS = [
  { key: 'starter', name: 'Starter', maxDomains: 1, maxIntegrations: 3 },
  { key: 'business', name: 'Business', maxDomains: 5, maxIntegrations: 10 },
  { key: 'enterprise', name: 'Enterprise', maxDomains: 25, maxIntegrations: 50 },
];
