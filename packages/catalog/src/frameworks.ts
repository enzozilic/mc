/**
 * Metadatos de las normas soportadas (nombres y versiones, sin texto normativo).
 * Los requisitos de la NMX se cargan en la Fase 2 desde data/*.json extraídos de los PDF.
 * Las normas secundarias son datos de ejemplo hasta que se aporten sus documentos.
 */
export interface FrameworkVersionDef {
  version: string;
  variant?: string;
  sourceDocument?: string;
  isSampleData: boolean;
}

export interface FrameworkDef {
  key: string;
  name: string;
  displayName: string;
  isPrimary: boolean;
  sortOrder: number;
  versions: FrameworkVersionDef[];
}

export const PRIMARY_FRAMEWORK_KEY = 'nmx-27001';

export const PCI_DSS_VARIANTS = [
  'SAQ A',
  'SAQ A-EP',
  'SAQ B',
  'SAQ B-IP',
  'SAQ C',
  'SAQ C-VT',
  'SAQ D-Merchant',
  'SAQ D-SP',
  'P2PE',
] as const;

export const FRAMEWORKS: FrameworkDef[] = [
  {
    key: PRIMARY_FRAMEWORK_KEY,
    name: 'NMX-I-27001-NYCE-2022',
    displayName: 'NMX-I-27001-NYCE-2022 (equivalente a ISO/IEC 27001:2022)',
    isPrimary: true,
    sortOrder: 0,
    versions: [
      {
        version: 'PROY-2022',
        sourceDocument: 'PROY-NMX-I-27001-NYCE-2022.pdf',
        isSampleData: false,
      },
    ],
  },
  {
    key: 'iso-27701',
    name: 'ISO/IEC 27701',
    displayName: 'ISO/IEC 27701 — Gestión de la privacidad de la información',
    isPrimary: false,
    sortOrder: 1,
    versions: [{ version: '2019', isSampleData: true }],
  },
  {
    key: 'iso-42001',
    name: 'ISO/IEC 42001',
    displayName: 'ISO/IEC 42001 — Sistemas de gestión de inteligencia artificial',
    isPrimary: false,
    sortOrder: 2,
    versions: [{ version: '2023', isSampleData: true }],
  },
  {
    key: 'pci-dss',
    name: 'PCI DSS',
    displayName: 'PCI DSS v4.0',
    isPrimary: false,
    sortOrder: 3,
    versions: PCI_DSS_VARIANTS.map((variant) => ({ version: '4.0', variant, isSampleData: true })),
  },
  {
    key: 'soc2',
    name: 'SOC 2',
    displayName: 'SOC 2 — Criterios de servicios de confianza',
    isPrimary: false,
    sortOrder: 4,
    versions: [{ version: '2017', isSampleData: true }],
  },
];
