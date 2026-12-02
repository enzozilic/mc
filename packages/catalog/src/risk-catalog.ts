/**
 * Catálogo de riesgos sugeridos por tipo de activo, con los controles del Anexo A
 * que normalmente los tratan. Punto de partida: cada organización los adopta,
 * ajusta la valoración y el tratamiento.
 */
export type CatalogAssetType =
  | 'hardware'
  | 'physical_location'
  | 'human_resource'
  | 'service'
  | 'software'
  | 'application'
  | 'other';

export interface RiskCatalogEntry {
  assetType: CatalogAssetType;
  name: string;
  description: string;
  controls: string[];
}

export const RISK_CATALOG: readonly RiskCatalogEntry[] = [
  // Hardware
  {
    assetType: 'hardware',
    name: 'Robo o pérdida de equipos',
    description:
      'Notebooks o dispositivos móviles extraviados o robados exponen la información que contienen.',
    controls: ['A.7.9', 'A.8.1', 'A.8.24', 'A.5.10'],
  },
  {
    assetType: 'hardware',
    name: 'Falla de hardware sin respaldo',
    description: 'Discos o equipos dañados provocan pérdida de datos o indisponibilidad.',
    controls: ['A.8.13', 'A.7.13', 'A.8.14'],
  },
  {
    assetType: 'hardware',
    name: 'Malware en estaciones de trabajo',
    description: 'Equipos sin protección antimalware o sin parches son comprometidos.',
    controls: ['A.8.7', 'A.8.8', 'A.8.1'],
  },
  {
    assetType: 'hardware',
    name: 'Eliminación insegura de equipos',
    description: 'Equipos dados de baja o reutilizados conservan información recuperable.',
    controls: ['A.7.14', 'A.8.10'],
  },
  // Ubicaciones físicas
  {
    assetType: 'physical_location',
    name: 'Acceso físico no autorizado',
    description: 'Personas ajenas ingresan a oficinas o salas con información o equipos.',
    controls: ['A.7.1', 'A.7.2', 'A.7.3', 'A.7.4'],
  },
  {
    assetType: 'physical_location',
    name: 'Incendio, inundación o corte eléctrico',
    description: 'Amenazas ambientales o fallas de suministro interrumpen la operación.',
    controls: ['A.7.5', 'A.7.11', 'A.5.30'],
  },
  {
    assetType: 'physical_location',
    name: 'Información expuesta en escritorios y pantallas',
    description: 'Documentos y pantallas visibles a terceros.',
    controls: ['A.7.7', 'A.8.1'],
  },
  // Personas
  {
    assetType: 'human_resource',
    name: 'Phishing e ingeniería social',
    description: 'Personas engañadas entregan credenciales o ejecutan acciones fraudulentas.',
    controls: ['A.6.3', 'A.8.7', 'A.5.17', 'A.8.5'],
  },
  {
    assetType: 'human_resource',
    name: 'Accesos que persisten tras la salida',
    description: 'Ex colaboradores mantienen cuentas o equipos de la organización.',
    controls: ['A.5.18', 'A.6.5', 'A.5.11'],
  },
  {
    assetType: 'human_resource',
    name: 'Fuga de información por personal interno',
    description: 'Divulgación intencional o accidental de información confidencial.',
    controls: ['A.6.6', 'A.6.2', 'A.8.12', 'A.6.4'],
  },
  {
    assetType: 'human_resource',
    name: 'Dependencia de personas clave',
    description: 'Conocimiento crítico concentrado en pocas personas sin respaldo.',
    controls: ['A.5.37', 'A.5.29', 'A.5.2'],
  },
  // Servicios (proveedores, nube)
  {
    assetType: 'service',
    name: 'Incumplimiento o falla de un proveedor',
    description: 'Un proveedor crítico no cumple sus obligaciones de seguridad o disponibilidad.',
    controls: ['A.5.19', 'A.5.20', 'A.5.22', 'A.5.23'],
  },
  {
    assetType: 'service',
    name: 'Configuración insegura en la nube',
    description: 'Recursos públicos, cuentas sin MFA o permisos excesivos en la nube.',
    controls: ['A.5.23', 'A.8.9', 'A.8.2', 'A.8.5'],
  },
  {
    assetType: 'service',
    name: 'Interrupción del servicio',
    description: 'Indisponibilidad prolongada de un servicio del que depende la operación.',
    controls: ['A.5.30', 'A.8.14', 'A.5.29'],
  },
  // Software
  {
    assetType: 'software',
    name: 'Software sin parches o fuera de soporte',
    description: 'Vulnerabilidades conocidas explotables por falta de actualización.',
    controls: ['A.8.8', 'A.8.19', 'A.8.32'],
  },
  {
    assetType: 'software',
    name: 'Software no autorizado o sin licencia',
    description: 'Instalación de software no aprobado introduce riesgos legales y técnicos.',
    controls: ['A.8.19', 'A.5.32', 'A.5.9'],
  },
  {
    assetType: 'software',
    name: 'Secretos o claves expuestos',
    description: 'Credenciales en código, repositorios o archivos compartidos.',
    controls: ['A.8.24', 'A.5.17', 'A.8.4'],
  },
  // Aplicaciones
  {
    assetType: 'application',
    name: 'Acceso no autorizado a la aplicación',
    description: 'Cuentas sin MFA, contraseñas débiles o permisos excesivos.',
    controls: ['A.5.15', 'A.8.5', 'A.5.18', 'A.8.2'],
  },
  {
    assetType: 'application',
    name: 'Vulnerabilidades en el desarrollo',
    description: 'Errores de seguridad en el código (inyección, control de acceso, etc.).',
    controls: ['A.8.25', 'A.8.26', 'A.8.28', 'A.8.29'],
  },
  {
    assetType: 'application',
    name: 'Pérdida o corrupción de datos',
    description: 'Datos borrados o alterados sin posibilidad de recuperación.',
    controls: ['A.8.13', 'A.8.15', 'A.8.32'],
  },
  {
    assetType: 'application',
    name: 'Falta de registros para investigar incidentes',
    description: 'Sin logs suficientes no se detectan ni investigan incidentes.',
    controls: ['A.8.15', 'A.8.16', 'A.5.25'],
  },
  // Otros (información)
  {
    assetType: 'other',
    name: 'Tratamiento indebido de datos personales',
    description: 'Incumplimiento de la normativa de protección de datos personales.',
    controls: ['A.5.34', 'A.5.31', 'A.5.12'],
  },
  {
    assetType: 'other',
    name: 'Información sin clasificar ni etiquetar',
    description: 'Se comparte información sensible sin las protecciones adecuadas.',
    controls: ['A.5.12', 'A.5.13', 'A.5.14'],
  },
];
