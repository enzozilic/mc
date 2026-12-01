/**
 * Plan de implementación de la NMX-I-27001: fases, actividades y qué cláusulas y
 * controles cubre cada una. Es contenido de producto (no texto normativo): solo
 * referencia códigos. Las evidencias que genera son `derivada: true` y están
 * pendientes de revisión del propietario (DECISIONS «Evidencias derivadas»).
 */

export interface ActivityTemplateDef {
  key: string;
  title: string;
  description: string;
  /** Cláusulas (4–10) y controles del Anexo A que cubre el documento final. */
  requirements: string[];
  /** Meses entre revisiones del documento final. */
  reviewPeriodMonths?: number;
}

export interface ActivityPhaseDef {
  number: number;
  name: string;
  activities: ActivityTemplateDef[];
}

const range = (theme: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `A.${theme}.${from + i}`);

export const NMX_IMPLEMENTATION_PLAN: ActivityPhaseDef[] = [
  {
    number: 1,
    name: 'Contexto y alcance',
    activities: [
      {
        key: 'contexto-organizacion',
        title: 'Contexto de la organización y partes interesadas',
        description:
          'Identifica las cuestiones internas y externas, las partes interesadas y sus requisitos.',
        requirements: ['4.1', '4.2'],
      },
      {
        key: 'alcance-sgsi',
        title: 'Alcance del SGSI',
        description:
          'Define los límites y la aplicabilidad del SGSI, sus interfaces y dependencias.',
        requirements: ['4.3', '4.4'],
      },
    ],
  },
  {
    number: 2,
    name: 'Liderazgo',
    activities: [
      {
        key: 'politica-seguridad',
        title: 'Política de Seguridad de la Información',
        description: 'Política general aprobada por la dirección y comunicada a la organización.',
        requirements: ['5.1', '5.2', 'A.5.1'],
      },
      {
        key: 'roles-responsabilidades',
        title: 'Roles, responsabilidades y comité de seguridad',
        description:
          'Asigna roles y autoridades del SGSI, segrega funciones y define contactos con autoridades y grupos de interés.',
        requirements: ['5.3', ...range(5, 2, 6)],
      },
    ],
  },
  {
    number: 3,
    name: 'Gestión de riesgos',
    activities: [
      {
        key: 'metodologia-riesgos',
        title: 'Metodología de gestión de riesgos',
        description:
          'Criterios de aceptación y de valoración de riesgos de seguridad de la información.',
        requirements: ['6.1', '6.1.1', '6.1.2'],
      },
      {
        key: 'matriz-riesgos',
        title: 'Matriz de riesgos',
        description: 'Valoración de riesgos sobre los activos en alcance.',
        requirements: ['6.1.2', '8.1', '8.2'],
      },
      {
        key: 'plan-tratamiento-riesgos',
        title: 'Plan de tratamiento de riesgos',
        description:
          'Opciones de tratamiento, controles seleccionados y aprobación de riesgos residuales.',
        requirements: ['6.1.3', '8.3'],
      },
      {
        key: 'declaracion-aplicabilidad',
        title: 'Declaración de Aplicabilidad',
        description:
          'Controles aplicables y excluidos con su justificación y estado de implementación.',
        requirements: ['6.1.3'],
      },
    ],
  },
  {
    number: 4,
    name: 'Objetivos y soporte',
    activities: [
      {
        key: 'objetivos-seguridad',
        title: 'Objetivos de seguridad de la información',
        description: 'Objetivos medibles, responsables, recursos y plazos.',
        requirements: ['6.2'],
      },
      {
        key: 'gestion-cambios-sgsi',
        title: 'Planificación de cambios del SGSI',
        description: 'Cómo se planifican y controlan los cambios al SGSI.',
        requirements: ['6.3'],
      },
      {
        key: 'competencias-concientizacion',
        title: 'Recursos, competencias y concientización',
        description: 'Recursos del SGSI, perfiles de competencia y plan anual de concientización.',
        requirements: ['7.1', '7.2', '7.3', 'A.6.3'],
      },
      {
        key: 'plan-comunicacion',
        title: 'Plan de comunicación',
        description: 'Qué, cuándo, a quién y cómo se comunica sobre el SGSI.',
        requirements: ['7.4'],
      },
      {
        key: 'control-documental',
        title: 'Procedimiento de control de la información documentada',
        description:
          'Creación, actualización, aprobación, distribución y conservación de documentos.',
        requirements: ['7.5', '7.5.1', '7.5.2', '7.5.3', 'A.5.37'],
      },
    ],
  },
  {
    number: 5,
    name: 'Controles',
    activities: [
      {
        key: 'gestion-activos',
        title: 'Inventario y clasificación de activos',
        description:
          'Inventario de activos con dueño, uso aceptable, devolución, clasificación, etiquetado y transferencia de información.',
        requirements: range(5, 9, 14),
      },
      {
        key: 'control-acceso',
        title: 'Política de control de acceso e identidades',
        description:
          'Control de acceso, gestión de identidades, autenticación y derechos de acceso.',
        requirements: [...range(5, 15, 18), 'A.8.2', 'A.8.3', 'A.8.5'],
      },
      {
        key: 'proveedores',
        title: 'Seguridad en la relación con proveedores',
        description:
          'Requisitos de seguridad para proveedores, cadena de suministro TIC y servicios en la nube.',
        requirements: range(5, 19, 23),
      },
      {
        key: 'gestion-incidentes',
        title: 'Procedimiento de gestión de incidentes',
        description: 'Preparación, evaluación, respuesta, aprendizaje y recopilación de evidencia.',
        requirements: [...range(5, 24, 28), 'A.6.8'],
      },
      {
        key: 'continuidad',
        title: 'Continuidad y respaldos',
        description: 'Seguridad durante interrupciones, preparación TIC, respaldos y redundancia.',
        requirements: ['A.5.29', 'A.5.30', 'A.8.13', 'A.8.14'],
      },
      {
        key: 'cumplimiento-legal',
        title: 'Requisitos legales, propiedad intelectual y privacidad',
        description:
          'Registro de requisitos legales y contractuales, protección de registros y datos personales.',
        requirements: range(5, 31, 34),
      },
      {
        key: 'inteligencia-amenazas',
        title: 'Inteligencia de amenazas',
        description: 'Recolección y análisis de información sobre amenazas.',
        requirements: ['A.5.7'],
      },
      {
        key: 'seguridad-proyectos',
        title: 'Seguridad en la gestión de proyectos',
        description: 'Integración de la seguridad de la información en los proyectos.',
        requirements: ['A.5.8'],
      },
      {
        key: 'seguridad-personas',
        title: 'Seguridad de los recursos humanos',
        description:
          'Verificación de antecedentes, términos de empleo, proceso disciplinario, desvinculación, confidencialidad y trabajo remoto.',
        requirements: range(6, 1, 7).filter((c) => c !== 'A.6.3'),
      },
      {
        key: 'seguridad-fisica',
        title: 'Seguridad física y del entorno',
        description:
          'Perímetros, accesos físicos, áreas seguras, equipos y medios de almacenamiento.',
        requirements: range(7, 1, 14),
      },
      {
        key: 'operaciones-ti',
        title: 'Seguridad en las operaciones y comunicaciones',
        description:
          'Dispositivos de usuario, capacidad, malware, vulnerabilidades, configuración, registros, monitoreo, redes y cambios.',
        requirements: ['A.8.1', ...range(8, 6, 12), ...range(8, 15, 23), 'A.8.32'],
      },
      {
        key: 'criptografia',
        title: 'Política de uso de criptografía',
        description: 'Uso de la criptografía y gestión de claves.',
        requirements: ['A.8.24'],
      },
      {
        key: 'desarrollo-seguro',
        title: 'Desarrollo seguro',
        description:
          'Código fuente, ciclo de vida seguro, requisitos y pruebas de seguridad, desarrollo externalizado y entornos.',
        requirements: ['A.8.4', ...range(8, 25, 31), 'A.8.33'],
      },
    ],
  },
  {
    number: 6,
    name: 'Evaluación del desempeño',
    activities: [
      {
        key: 'indicadores',
        title: 'Monitoreo, medición e indicadores',
        description: 'Qué se mide, cómo, cuándo y quién analiza los resultados.',
        requirements: ['9.1'],
      },
      {
        key: 'auditoria-interna',
        title: 'Programa de auditoría interna',
        description:
          'Programa, informe de auditoría interna y revisión independiente de la seguridad.',
        requirements: ['9.2', '9.2.1', '9.2.2', 'A.5.35', 'A.5.36', 'A.8.34'],
      },
      {
        key: 'revision-direccion',
        title: 'Revisión por la dirección',
        description: 'Entradas, resultados y decisiones de la revisión del SGSI por la dirección.',
        requirements: ['9.3', '9.3.1', '9.3.2', '9.3.3'],
      },
    ],
  },
  {
    number: 7,
    name: 'Mejora',
    activities: [
      {
        key: 'no-conformidades',
        title: 'No conformidades y mejora continua',
        description: 'Registro de no conformidades, acciones correctivas y mejora continua.',
        requirements: ['10.1', '10.2'],
      },
    ],
  },
];

/** Clave de requisito: cláusulas con su código ("6.1.2"), controles del Anexo A con "A." ("A.8.24"). */
export function parseRequirementKey(key: string): { kind: 'clause' | 'control'; code: string } {
  return key.startsWith('A.')
    ? { kind: 'control', code: key.slice(2) }
    : { kind: 'clause', code: key };
}

/** Código de evidencia: "8.24-E1" (control) o "C6.1.2-E1" (cláusula). */
export function evidenceCode(key: string, n: number): string {
  const { kind, code } = parseRequirementKey(key);
  return `${kind === 'clause' ? 'C' : ''}${code}-E${n}`;
}

/**
 * Evidencias de matriz (derivadas): se cumplen con los registros de la Fase 3, no con
 * un documento. `sourceKey` lo evalúa el motor de cumplimiento.
 */
export interface MatrixEvidenceDef {
  requirement: string;
  code: string;
  title: string;
  sourceKey: string;
}

export const MATRIX_EVIDENCES: MatrixEvidenceDef[] = [
  {
    requirement: 'A.5.9',
    code: '5.9-M1',
    title: 'Inventario de activos completo (tipo, clasificación, criticidad y dueño)',
    sourceKey: 'matrix:assets.complete',
  },
  {
    requirement: 'A.5.12',
    code: '5.12-M1',
    title: 'Todos los activos clasificados',
    sourceKey: 'matrix:assets.complete',
  },
  {
    requirement: '6.1.2',
    code: 'C6.1.2-M1',
    title: 'Matriz de riesgos valorada',
    sourceKey: 'matrix:risks.complete',
  },
  {
    requirement: '6.1.3',
    code: 'C6.1.3-M1',
    title: 'Riesgos con tratamiento, controles y riesgo residual',
    sourceKey: 'matrix:risks.complete',
  },
  {
    requirement: '8.2',
    code: 'C8.2-M1',
    title: 'Evaluación de riesgos registrada',
    sourceKey: 'matrix:risks.complete',
  },
  {
    requirement: '8.3',
    code: 'C8.3-M1',
    title: 'Tratamiento de riesgos registrado',
    sourceKey: 'matrix:risks.complete',
  },
  {
    requirement: 'A.5.15',
    code: '5.15-M1',
    title: 'Matriz de accesos con evidencia de alta y revocación',
    sourceKey: 'matrix:access.complete',
  },
  {
    requirement: 'A.5.18',
    code: '5.18-M1',
    title: 'Matriz de accesos sin bajas incompletas',
    sourceKey: 'matrix:access.complete',
  },
  {
    requirement: 'A.5.18',
    code: '5.18-M2',
    title: 'Revisión de accesos cerrada en los últimos 4 meses',
    sourceKey: 'matrix:access.reviewed',
  },
  {
    requirement: 'A.6.5',
    code: '6.5-M1',
    title: 'Accesos revocados al terminar la relación laboral',
    sourceKey: 'matrix:access.complete',
  },
];
