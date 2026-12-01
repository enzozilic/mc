# Fase 8 · Pulido

> **Estado: implementada.**

| Tema           | Qué se hizo                                                                                                                                          |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notificaciones | Campana en la barra superior (contador, lista, marcar como leídas) y página `/notifications` con historial y preferencias de correo por tipo (D-35). |
| Recordatorios  | Capacitaciones pendientes: cada 3 días, máximo 3 (D-36).                                                                                             |
| Accesibilidad  | axe sobre 19 pantallas sin violaciones graves; menú de usuario corregido.                                                                            |
| Seguridad      | Revisión de rutas públicas, tope de tamaño en cuerpos JSON públicos, `inSequence` en todos los servicios (D-37).                                     |
| Documentación  | README con módulos y variables; decisiones D-35 a D-37.                                                                                              |

## Lo que queda abierto (decisiones del propietario)

- D-18: títulos distintos entre la 27001 y la 27002 (lista de divergencias por revisar).
- Evidencias derivadas: revisar la regla de cada control.
- D-39: registrar las apps OAuth de cada proveedor y la cuenta AWS de la plataforma, y probar cada conexión con cuentas reales (`docs/INTEGRACIONES.md`).
- Imagen de MinIO en `docker-compose.yml`: ya no se descarga de Docker Hub.
- Importación/exportación XLSX (D-23) y datos de mapeo de normas secundarias (PCI DSS, SOC 2, 27701, 42001).
