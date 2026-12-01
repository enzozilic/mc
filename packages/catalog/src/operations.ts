/**
 * Contenido de la Fase 7: capacitación base del catálogo global y evidencias
 * derivadas de capacitaciones, incidentes y pentesting. Texto propio (no proviene
 * de la norma).
 */

export interface TrainingDef {
  key: string;
  title: string;
  description: string;
  content: string;
  passingScore: number;
  questions: { question: string; options: string[]; correctIndex: number }[];
}

export const BASE_TRAININGS: TrainingDef[] = [
  {
    key: 'concientizacion-seguridad',
    title: 'Concientización en seguridad de la información',
    description: 'Lo esencial para proteger la información de la empresa en el día a día.',
    passingScore: 80,
    content: [
      '## Por qué importa',
      'La mayoría de los incidentes empiezan con un error humano: un enlace malicioso, una contraseña reutilizada o un equipo sin bloquear. Tu rol es clave.',
      '',
      '## Contraseñas y acceso',
      '- Usa frases de contraseña largas y distintas para cada servicio, guardadas en el gestor de contraseñas de la empresa.',
      '- Activa la verificación en dos pasos siempre que esté disponible.',
      '- Nunca compartas tus credenciales, ni siquiera con soporte técnico.',
      '',
      '## Correo y phishing',
      '- Desconfía de mensajes urgentes que piden pagos, datos o credenciales.',
      '- Revisa el remitente real y el destino de los enlaces antes de hacer clic.',
      '- Si dudas, reporta el correo al equipo de seguridad en lugar de responderlo.',
      '',
      '## Equipos y datos',
      '- Bloquea la pantalla cada vez que te alejes del equipo.',
      '- Mantén el sistema y las aplicaciones actualizados.',
      '- Guarda la información en los repositorios aprobados, no en dispositivos personales ni servicios no autorizados.',
      '- Clasifica y comparte la información solo con quien la necesita.',
      '',
      '## Incidentes',
      'Si pierdes un equipo, sospechas de un acceso indebido o ves algo extraño, repórtalo de inmediato. Reportar rápido reduce el impacto.',
    ].join('\n'),
    questions: [
      {
        question:
          'Recibes un correo urgente del "gerente" pidiendo una transferencia fuera del proceso habitual. ¿Qué haces?',
        options: [
          'La hago de inmediato para no retrasar el negocio',
          'Verifico por otro canal y lo reporto a seguridad',
          'Respondo el correo pidiendo más detalles',
        ],
        correctIndex: 1,
      },
      {
        question: '¿Cuál es la mejor práctica para tus contraseñas?',
        options: [
          'Usar la misma contraseña segura en todos los servicios',
          'Anotarlas en un papel junto al computador',
          'Frases largas y distintas, guardadas en el gestor de contraseñas',
        ],
        correctIndex: 2,
      },
      {
        question: 'Te levantas de tu puesto por unos minutos. ¿Qué debes hacer?',
        options: ['Bloquear la pantalla', 'Nada, vuelvo pronto', 'Apagar el monitor'],
        correctIndex: 0,
      },
      {
        question: 'Un técnico de soporte te pide tu contraseña por teléfono. ¿Qué haces?',
        options: [
          'Se la doy si se identifica',
          'No la entrego y lo reporto',
          'Se la envío por correo',
        ],
        correctIndex: 1,
      },
      {
        question: 'Perdiste el notebook de la empresa. ¿Cuándo lo reportas?',
        options: ['Cuando aparezca o no', 'Al final del mes', 'De inmediato'],
        correctIndex: 2,
      },
    ],
  },
];

/** Evidencias derivadas de la Fase 7 (requisito → hecho que la cumple). */
export interface OperationalEvidenceDef {
  requirement: string;
  code: string;
  title: string;
  sourceType: 'training' | 'matrix';
  sourceKey: string;
}

export const OPERATIONAL_EVIDENCES: OperationalEvidenceDef[] = [
  {
    requirement: 'A.6.3',
    code: '6.3-T1',
    title: 'Al menos el 90 % del personal activo aprobó una capacitación en los últimos 12 meses',
    sourceType: 'training',
    sourceKey: 'training:awareness',
  },
  {
    requirement: '7.3',
    code: 'C7.3-T1',
    title: 'Personal concientizado (capacitación vigente)',
    sourceType: 'training',
    sourceKey: 'training:awareness',
  },
  {
    requirement: 'A.5.26',
    code: '5.26-M1',
    title: 'Incidentes gestionados por etapas con responsable',
    sourceType: 'matrix',
    sourceKey: 'matrix:incidents.managed',
  },
  {
    requirement: 'A.5.27',
    code: '5.27-M1',
    title: 'Lecciones aprendidas registradas en los incidentes cerrados',
    sourceType: 'matrix',
    sourceKey: 'matrix:incidents.lessons',
  },
  {
    requirement: 'A.8.8',
    code: '8.8-M1',
    title: 'Sin hallazgos críticos o altos de pentest abiertos',
    sourceType: 'matrix',
    sourceKey: 'matrix:pentest.no_critical_open',
  },
  {
    requirement: 'A.8.29',
    code: '8.29-M1',
    title: 'Pentest realizado en los últimos 12 meses',
    sourceType: 'matrix',
    sourceKey: 'matrix:pentest.recent',
  },
];
