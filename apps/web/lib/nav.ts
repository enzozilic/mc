import type { Permission, Role } from '@atalaya/core/rbac';
import { can } from '@atalaya/core/rbac';

export interface NavItem {
  key: string;
  href: string;
  icon: string;
  permission: Permission;
  /** Slug del artículo "¿Cómo utilizar el módulo?" en content/help. */
  helpSlug: string;
  /** Fase del plan en la que se implementa (para el estado "próximamente"). */
  phase: number;
}

export interface NavGroup {
  key: string;
  icon: string;
  items: NavItem[];
}

export const SHORTCUTS: NavItem[] = [
  {
    key: 'onboarding',
    href: '/onboarding',
    icon: 'Rocket',
    permission: 'onboarding:read',
    helpSlug: 'primeros-pasos',
    phase: 4,
  },
  {
    key: 'commandCenter',
    href: '/command-center',
    icon: 'LayoutDashboard',
    permission: 'commandCenter:read',
    helpSlug: 'centro-de-mando',
    phase: 4,
  },
];

export const NAV_GROUPS: NavGroup[] = [
  {
    key: 'management',
    icon: 'Briefcase',
    items: [
      {
        key: 'implementation',
        href: '/implementation',
        icon: 'ListChecks',
        permission: 'sgsi:read',
        helpSlug: 'implementacion',
        phase: 2,
      },
      {
        key: 'staff',
        href: '/staff',
        icon: 'Users',
        permission: 'sgsi:read',
        helpSlug: 'personal',
        phase: 3,
      },
      {
        key: 'trustReport',
        href: '/trust-report',
        icon: 'BadgeCheck',
        permission: 'trustReport:read',
        helpSlug: 'reporte',
        phase: 6,
      },
      {
        key: 'tasks',
        href: '/tasks',
        icon: 'SquareCheckBig',
        permission: 'sgsi:read',
        helpSlug: 'tareas',
        phase: 4,
      },
      {
        key: 'compliance',
        href: '/compliance',
        icon: 'ShieldCheck',
        permission: 'sgsi:read',
        helpSlug: 'cumplimiento',
        phase: 2,
      },
    ],
  },
  {
    key: 'evidence',
    icon: 'FolderLock',
    items: [
      {
        key: 'documents',
        href: '/documents',
        icon: 'FileText',
        permission: 'sgsi:read',
        helpSlug: 'documentos',
        phase: 2,
      },
      {
        key: 'assets',
        href: '/assets',
        icon: 'Boxes',
        permission: 'sgsi:read',
        helpSlug: 'activos',
        phase: 3,
      },
      {
        key: 'risks',
        href: '/risks',
        icon: 'TriangleAlert',
        permission: 'sgsi:read',
        helpSlug: 'riesgos',
        phase: 3,
      },
      {
        key: 'access',
        href: '/access',
        icon: 'KeyRound',
        permission: 'sgsi:read',
        helpSlug: 'accesos',
        phase: 3,
      },
      {
        key: 'audit',
        href: '/audit',
        icon: 'ClipboardCheck',
        permission: 'audit:read',
        helpSlug: 'auditoria',
        phase: 6,
      },
    ],
  },
  {
    key: 'monitoring',
    icon: 'Radar',
    items: [
      {
        key: 'appSecurity',
        href: '/monitoring/apps',
        icon: 'AppWindow',
        permission: 'monitoring:read',
        helpSlug: 'seguridad-de-apps',
        phase: 5,
      },
      {
        key: 'domains',
        href: '/monitoring/domains',
        icon: 'Globe',
        permission: 'monitoring:read',
        helpSlug: 'dominios',
        phase: 5,
      },
      {
        key: 'devices',
        href: '/monitoring/devices',
        icon: 'Laptop',
        permission: 'monitoring:read',
        helpSlug: 'dispositivos',
        phase: 5,
      },
      {
        key: 'cloud',
        href: '/monitoring/cloud',
        icon: 'Cloud',
        permission: 'monitoring:read',
        helpSlug: 'cloud-security',
        phase: 5,
      },
    ],
  },
  {
    key: 'ethicalHacking',
    icon: 'Bug',
    items: [
      {
        key: 'pentesting',
        href: '/pentesting',
        icon: 'Crosshair',
        permission: 'sgsi:read',
        helpSlug: 'pentesting',
        phase: 7,
      },
    ],
  },
  {
    key: 'training',
    icon: 'GraduationCap',
    items: [
      {
        key: 'trainings',
        href: '/trainings',
        icon: 'BookOpen',
        permission: 'sgsi:read',
        helpSlug: 'capacitaciones',
        phase: 7,
      },
    ],
  },
  {
    key: 'soc',
    icon: 'Siren',
    items: [
      {
        key: 'incidents',
        href: '/incidents',
        icon: 'Flame',
        permission: 'sgsi:read',
        helpSlug: 'incidentes',
        phase: 7,
      },
    ],
  },
];

export const SETTINGS_ITEMS: NavItem[] = [
  {
    key: 'members',
    href: '/settings/members',
    icon: 'UserCog',
    permission: 'members:read',
    helpSlug: 'miembros',
    phase: 1,
  },
  {
    key: 'integrations',
    href: '/settings/integrations',
    icon: 'Plug',
    permission: 'integrations:manage',
    helpSlug: 'integraciones',
    phase: 5,
  },
  {
    key: 'company',
    href: '/settings/company',
    icon: 'Building2',
    permission: 'organization:update',
    helpSlug: 'empresa',
    phase: 4,
  },
  {
    key: 'accessSettings',
    href: '/settings/access',
    icon: 'KeyRound',
    permission: 'settings:manage',
    helpSlug: 'configuracion-accesos',
    phase: 3,
  },
  {
    key: 'assetSettings',
    href: '/settings/assets',
    icon: 'Boxes',
    permission: 'settings:manage',
    helpSlug: 'configuracion-activos',
    phase: 3,
  },
  {
    key: 'plan',
    href: '/settings/plan',
    icon: 'CreditCard',
    permission: 'plan:manage',
    helpSlug: 'plan',
    phase: 4,
  },
  {
    key: 'auditLog',
    href: '/settings/audit-log',
    icon: 'History',
    permission: 'auditLog:read',
    helpSlug: 'registro-de-auditoria',
    phase: 1,
  },
];

export const ALL_ITEMS: NavItem[] = [
  ...SHORTCUTS,
  ...NAV_GROUPS.flatMap((g) => g.items),
  ...SETTINGS_ITEMS,
];

export function findNavItem(key: string): NavItem {
  const item = ALL_ITEMS.find((i) => i.key === key);
  if (!item) throw new Error(`Módulo desconocido: ${key}`);
  return item;
}

/** Filtra la navegación por rol: cada rol ve solo lo que puede usar. */
export function navForRole(role: Role) {
  return {
    shortcuts: SHORTCUTS.filter((i) => can(role, i.permission)),
    groups: NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => can(role, i.permission)),
    })).filter((g) => g.items.length > 0),
    settings: SETTINGS_ITEMS.filter((i) => can(role, i.permission)),
  };
}

/** Primera ruta a la que el rol tiene acceso (aterrizaje tras iniciar sesión). */
export function homeForRole(role: Role): string {
  const nav = navForRole(role);
  return (
    nav.shortcuts[0]?.href ?? nav.groups[0]?.items[0]?.href ?? nav.settings[0]?.href ?? '/help'
  );
}

/** Grupo que contiene la ruta actual (para abrir ese acordeón). */
export function groupForPath(pathname: string): string | null {
  for (const g of NAV_GROUPS) {
    if (g.items.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))) return g.key;
  }
  return null;
}
