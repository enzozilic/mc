/**
 * Evidencias sugeridas por control del Anexo A: ideas concretas y verificables
 * (capturas, registros, configuraciones) para cargar en «Evidencias por control».
 * Contenido propio de la plataforma; no proviene del texto de la norma.
 * Clave: código del control sin prefijo ("5.1").
 */
export const SUGGESTED_EVIDENCES: Record<string, string[]> = {
  // ── 5 Organizacionales ──
  '5.1': [
    'Política de seguridad aprobada y firmada por la dirección',
    'Registro de comunicación de la política al personal (correo, intranet o acuse)',
    'Calendario de revisión anual de las políticas',
  ],
  '5.2': [
    'Organigrama de seguridad con roles asignados',
    'Descripciones de cargo con responsabilidades de seguridad',
    'Acta de designación del oficial de seguridad',
  ],
  '5.3': [
    'Matriz de segregación de funciones',
    'Captura de roles separados (p. ej. quien aprueba no ejecuta pagos)',
  ],
  '5.4': [
    'Acta de comité donde la dirección exige cumplir las políticas',
    'Comunicado de la gerencia sobre seguridad',
  ],
  '5.5': [
    'Lista de contactos con autoridades (CSIRT, policía, regulador)',
    'Procedimiento de cuándo y cómo contactarlas',
  ],
  '5.6': [
    'Membresías a grupos de interés o foros de seguridad',
    'Suscripción a boletines de alertas (CSIRT, fabricantes)',
  ],
  '5.7': [
    'Captura de la fuente de inteligencia de amenazas configurada',
    'Informe periódico de amenazas relevantes y acciones tomadas',
  ],
  '5.8': [
    'Plantilla de proyecto con sección de seguridad',
    'Acta o checklist de seguridad de un proyecto reciente',
  ],
  '5.9': [
    'Inventario de activos exportado (con dueño)',
    'Captura del inventario en la herramienta de gestión',
  ],
  '5.10': [
    'Política de uso aceptable firmada por el personal',
    'Captura de aceptación en el onboarding',
  ],
  '5.11': [
    'Checklist de devolución de activos en una desvinculación',
    'Acta de entrega de equipo firmada',
  ],
  '5.12': ['Esquema de clasificación de la información', 'Ejemplo de documento clasificado'],
  '5.13': [
    'Captura de etiquetas de sensibilidad (Microsoft Purview, Google Workspace)',
    'Ejemplo de documento o correo etiquetado',
  ],
  '5.14': [
    'Procedimiento de transferencia segura de información',
    'Captura de configuración de cifrado en correo o transferencia de archivos',
    'Acuerdo de transferencia con un tercero',
  ],
  '5.15': [
    'Política de control de acceso',
    'Captura de grupos y roles en el directorio (Entra ID, Google Workspace)',
  ],
  '5.16': [
    'Procedimiento de alta, cambio y baja de identidades',
    'Captura del directorio sin cuentas genéricas o huérfanas',
  ],
  '5.17': [
    'Captura de la política de contraseñas o passkeys',
    'Captura de MFA obligatorio en el proveedor de identidad',
  ],
  '5.18': [
    'Registro de la última revisión de accesos',
    'Captura de una baja de accesos tras una desvinculación',
  ],
  '5.19': [
    'Política de seguridad para proveedores',
    'Registro de evaluación de seguridad de un proveedor crítico',
  ],
  '5.20': [
    'Contrato con cláusulas de seguridad y confidencialidad',
    'Anexo de seguridad firmado por un proveedor',
  ],
  '5.21': [
    'Evaluación de la cadena de suministro TIC (SBOM, certificaciones del proveedor)',
    'Lista de proveedores TIC críticos',
  ],
  '5.22': [
    'Informe de revisión periódica de un proveedor',
    'Registro de cambios notificados por el proveedor',
  ],
  '5.23': [
    'Inventario de servicios en la nube y su responsable',
    'Captura de la configuración de seguridad del servicio en la nube',
  ],
  '5.24': ['Plan de respuesta a incidentes aprobado', 'Matriz de roles y contactos de respuesta'],
  '5.25': ['Criterios de clasificación de eventos e incidentes', 'Registro de un evento evaluado'],
  '5.26': ['Registro de incidentes con su línea de tiempo', 'Informe de cierre de un incidente'],
  '5.27': ['Lecciones aprendidas documentadas', 'Acción de mejora derivada de un incidente'],
  '5.28': [
    'Procedimiento de cadena de custodia',
    'Registro de evidencia recolectada en un incidente',
  ],
  '5.29': [
    'Plan de continuidad con controles de seguridad',
    'Registro de un ejercicio de continuidad',
  ],
  '5.30': ['Análisis de impacto (BIA) con RTO/RPO', 'Resultado de una prueba de recuperación TIC'],
  '5.31': [
    'Registro de requisitos legales y contractuales aplicables',
    'Revisión anual del cumplimiento legal',
  ],
  '5.32': ['Inventario de licencias de software', 'Captura del panel de licencias del proveedor'],
  '5.33': [
    'Política de retención y protección de registros',
    'Captura de la configuración de retención o respaldo de registros',
  ],
  '5.34': [
    'Registro de tratamiento de datos personales',
    'Aviso de privacidad publicado',
    'Evaluación de impacto en privacidad',
  ],
  '5.35': [
    'Informe de auditoría o revisión independiente',
    'Plan de acción derivado de la revisión',
  ],
  '5.36': [
    'Checklist de cumplimiento de políticas por área',
    'Informe de revisión técnica de configuraciones',
  ],
  '5.37': [
    'Procedimientos operativos documentados y versionados',
    'Captura del repositorio de procedimientos',
  ],
  // ── 6 Personas ──
  '6.1': [
    'Procedimiento de verificación de antecedentes',
    'Registro de verificación de un ingreso reciente (sin datos sensibles)',
  ],
  '6.2': [
    'Contrato con cláusulas de seguridad y confidencialidad',
    'Reglamento interno con obligaciones de seguridad',
  ],
  '6.3': [
    'Plan anual de capacitación',
    'Certificados o reporte de avance de la capacitación',
    'Captura de una campaña de phishing simulado',
  ],
  '6.4': [
    'Procedimiento disciplinario por incumplimientos de seguridad',
    'Reglamento interno publicado',
  ],
  '6.5': [
    'Checklist de desvinculación con revocación de accesos',
    'Recordatorio de obligaciones vigentes tras la salida',
  ],
  '6.6': ['Acuerdo de confidencialidad firmado', 'Registro de NDA con terceros'],
  '6.7': ['Política de teletrabajo', 'Captura de VPN o acceso condicionado para trabajo remoto'],
  '6.8': [
    'Canal de reporte de eventos (correo, formulario)',
    'Captura de un reporte recibido y su gestión',
  ],
  // ── 7 Físicos ──
  '7.1': ['Plano con perímetros de seguridad', 'Fotografía de los controles del perímetro'],
  '7.2': [
    'Registro de control de acceso físico (tarjetas, visitas)',
    'Fotografía del control de acceso',
  ],
  '7.3': [
    'Fotografía de oficinas o salas con cerradura',
    'Registro de llaves o credenciales entregadas',
  ],
  '7.4': ['Captura del sistema de cámaras o alarmas', 'Contrato de vigilancia o monitoreo'],
  '7.5': [
    'Evaluación de amenazas físicas y ambientales',
    'Fotografía de extintores, detectores o protección contra inundación',
  ],
  '7.6': ['Reglas para trabajar en áreas seguras', 'Registro de acceso a la sala de servidores'],
  '7.7': [
    'Política de escritorio y pantalla limpios',
    'Captura de bloqueo automático de pantalla configurado',
  ],
  '7.8': [
    'Fotografía de equipos en ubicación protegida',
    'Inventario con ubicación de equipos críticos',
  ],
  '7.9': [
    'Política de uso de equipos fuera de la oficina',
    'Captura de cifrado y borrado remoto en el MDM',
  ],
  '7.10': [
    'Procedimiento de gestión y eliminación de medios',
    'Certificado de destrucción de medios',
  ],
  '7.11': [
    'Fotografía o contrato de UPS/generador',
    'Registro de mantención de suministros de apoyo',
  ],
  '7.12': ['Fotografía del cableado protegido y etiquetado', 'Plano de cableado'],
  '7.13': ['Plan y registro de mantenimiento de equipos', 'Contrato de soporte del fabricante'],
  '7.14': [
    'Procedimiento de borrado seguro antes de reutilizar o desechar',
    'Certificado de borrado o destrucción de discos',
  ],
  // ── 8 Tecnológicos ──
  '8.1': ['Captura del MDM con equipos administrados', 'Política de dispositivos de usuario final'],
  '8.2': [
    'Lista de cuentas privilegiadas y su justificación',
    'Captura de PAM o elevación temporal de privilegios',
  ],
  '8.3': [
    'Captura de permisos por rol en un sistema crítico',
    'Registro de una solicitud de acceso aprobada',
  ],
  '8.4': [
    'Captura de permisos del repositorio de código (sin acceso público)',
    'Lista de quienes pueden escribir en ramas principales',
  ],
  '8.5': [
    'Captura de MFA obligatorio en el inicio de sesión',
    'Captura de bloqueo por intentos fallidos',
  ],
  '8.6': ['Monitoreo de capacidad (dashboard de CPU, disco, memoria)', 'Plan de capacidad anual'],
  '8.7': [
    'Captura del antimalware activo en los equipos (p. ej. GravityZone)',
    'Informe de amenazas bloqueadas',
  ],
  '8.8': [
    'Informe de escaneo de vulnerabilidades',
    'Registro de parches aplicados en plazo',
    'Informe de pentest y su remediación',
  ],
  '8.9': [
    'Estándar de configuración segura (hardening)',
    'Captura de una línea base aplicada (CIS, GPO, perfiles MDM)',
  ],
  '8.10': ['Procedimiento de eliminación de información', 'Registro de borrado según retención'],
  '8.11': [
    'Captura del enmascaramiento de datos en entornos no productivos',
    'Procedimiento de anonimización',
  ],
  '8.12': ['Captura de reglas DLP activas', 'Registro de alertas de fuga de datos gestionadas'],
  '8.13': [
    'Captura de la política de respaldos (frecuencia y retención)',
    'Registro de una prueba de restauración exitosa',
  ],
  '8.14': [
    'Diagrama de redundancia (alta disponibilidad)',
    'Resultado de una prueba de conmutación',
  ],
  '8.15': [
    'Captura de la retención de registros (logs) centralizados',
    'Ejemplo de registro de eventos de seguridad',
  ],
  '8.16': ['Captura de alertas del SIEM o monitoreo', 'Registro de revisión de alertas'],
  '8.17': [
    'Captura de la sincronización NTP en servidores',
    'Configuración de zona horaria y fuente de tiempo',
  ],
  '8.18': [
    'Lista de utilitarios privilegiados permitidos',
    'Captura de restricción de herramientas administrativas',
  ],
  '8.19': [
    'Procedimiento de instalación de software',
    'Captura de la lista de aplicaciones permitidas en el MDM',
  ],
  '8.20': ['Diagrama de red actualizado', 'Captura de reglas del firewall'],
  '8.21': [
    'Acuerdos de servicio de red con requisitos de seguridad',
    'Captura de la configuración de seguridad del proveedor de red',
  ],
  '8.22': [
    'Diagrama de segmentación (VLAN, redes de invitados)',
    'Captura de la separación de redes',
  ],
  '8.23': ['Captura del filtrado web (categorías bloqueadas)', 'Política de navegación segura'],
  '8.24': [
    'Política de criptografía y gestión de claves',
    'Captura de cifrado en reposo habilitado',
    'Captura de certificados TLS vigentes',
  ],
  '8.25': ['Política de desarrollo seguro', 'Captura del pipeline con revisiones de seguridad'],
  '8.26': [
    'Requisitos de seguridad en una historia o especificación',
    'Checklist de seguridad de una aplicación',
  ],
  '8.27': [
    'Principios de arquitectura segura documentados',
    'Revisión de arquitectura de un sistema',
  ],
  '8.28': ['Captura del análisis estático (SAST) en el pipeline', 'Guía de codificación segura'],
  '8.29': [
    'Resultado de pruebas de seguridad antes del paso a producción',
    'Informe de pentest de una aplicación',
  ],
  '8.30': [
    'Contrato de desarrollo externo con requisitos de seguridad',
    'Evidencia de revisión del código entregado',
  ],
  '8.31': [
    'Captura de entornos separados (desarrollo, pruebas, producción)',
    'Permisos diferenciados por entorno',
  ],
  '8.32': ['Procedimiento de gestión de cambios', 'Registro de un cambio aprobado y probado'],
  '8.33': ['Procedimiento de uso de datos de prueba', 'Captura de datos de prueba anonimizados'],
  '8.34': [
    'Plan de auditoría técnica acordado con el responsable del sistema',
    'Registro de autorización de pruebas',
  ],
};
