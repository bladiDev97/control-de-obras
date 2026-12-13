# Contexto actual — Zonas

Última actualización: 2026-12-12

## Estado general
Evolucionado a arquitectura **multi-tenant por Zona** en la rama `zones` (desarrollo local). Cada zona posee su propio `tenantKey` para aislar obras, contratos, personal, áreas, configuración SMTP/WhatsApp, alertas cron y consecutivos de oficio.

## Qué está implementado
- [x] Atributo `tenantKey` en `IZona`, `ZonaEntity` y `ZonasRepository` (Zona Pátzcuaro vinculada al `tenantKey` histórico `bladi.PigeonSave@gmail.com` para preservar datos existentes sin migración; nuevas zonas generan `zona#<slug>`).
- [x] `ZonasService.ensureDefaultZona()` y `ZonasService.resolveTenantByZonaId()`.
- [x] `ZonasController` protegido con `JwtAuthGuard` y `RolesGuard` (`SUPER_ADMIN` gestiona todas las zonas; `USUARIO_ZONA` solo consulta su zona asignada).
- [x] `ObrasVencidasCron`, `MailService`, `ConfigService` y `WhatsappService` operando de manera independiente por `pk` de zona.
- [x] Selector de zona en `MainLayout` para `SUPER_ADMIN` y actualización reactiva desde `ZonasTab`.

## Qué falta implementar
- [ ] Pruebas unitarias en `zonas.service.spec.ts`.
- [ ] Validación en `ZonasController.remove` para impedir borrar la última zona activa o una zona con obras/usuarios activos.
- [ ] Coordenadas poligonales o centroides de zona para delimitación visual en el mapa interactivo.

## Decisiones pendientes
- Evaluar si los planos en S3 deben prefijarse por `zonaId` al subir archivos nuevos (`uploads/<zonaId>/...`).

## Notas para la próxima sesión
- Al crear una nueva zona (ej. `Zona Morelia`) desde **Datos CFE → Datos de Zonas**, se agrega de inmediato al selector superior de zonas para `SUPER_ADMIN` y puede asignarse a nuevos usuarios en **Usuarios y Roles**.
