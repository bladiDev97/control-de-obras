# Módulo: Supervisión (`supervision`) — Contexto

## Estado Actual
Implementado y desplegado el módulo **Calendario de Supervisión** en el frontend (`frontend/src/modules/supervision/`, ruta `/supervision`, acceso desde el menú lateral como `Calendario Supervisión`).

### Archivos creados / modificados
- `frontend/src/modules/supervision/types/supervision.types.ts` — Contratos TypeScript del calendario semanal, configuración (`activeDays`, `radiusKm`, `maxPerDay`) y paradas optimizadas (`diasSinSupervisar`, distancias, rutas).
- `frontend/src/modules/supervision/services/supervisionAlgorithm.ts` — Algoritmo puro de filtrado estricto (`fechaTerminoCampo` presente + `fechaSupervision` vacía + no `CANCELADA`/`CAPITALIZADA`), priorización por días desde término en campo, clustering geográfico (Haversine en km + respaldo población/municipio/área), ordenamiento intra-día Nearest Neighbor y enlace multi-parada de Google Maps.
- `frontend/src/modules/supervision/hooks/useSupervisionSchedule.ts` — Carga obras de la zona activa, persiste configuración por zona y overrides manuales por semana (`weekStart`) en `localStorage` para refrescar automáticamente cada lunes, y permite registrar `fechaSupervision` vía `obrasService.update`.
- `frontend/src/modules/supervision/pages/SupervisionPage.tsx` — Interfaz optimizada tipo calendario semanal con barra superior compacta, **buscador compacto inline de "Obras de paso"** (acepta únicamente clave **AT** o **coordenadas GPS** / enlace de Google Maps + selector de radio de 5–40 km integrado a la barra de controles de 34 px para listar obras pendientes de supervisar cercanas con ruta directa en Google Maps, acción rápida de marcar supervisada y resaltado en el calendario), botón **`+ Fin de semana`** (alterna entre 5 columnas Lun–Vie y 7 columnas Lun–Dom adaptándose al 100% del ancho de pantalla sin scroll lateral), tarjetas escaneables con **Drag & Drop**, vista **Agenda**, **Popover de Ajustes**, modal de detalle completo, botón de ruta en Google Maps por día y modal para registrar `fechaSupervision`.
- `frontend/src/routes/AppRoutes.tsx` y `frontend/src/layouts/MainLayout.tsx` — Registro de ruta `/supervision` y entrada de menú.

## Decisiones Técnicas
- **Elegibilidad estricta (`fechaTerminoCampo` y sin `fechaSupervision`)**: Se eliminó el interruptor de obras en proceso por petición explícita del usuario para que la agenda refleje exclusivamente obras terminadas en campo pendientes de supervisión.
- **Sin mapa embebido en Supervisión**: Se retiró `SupervisionRouteMap` por preferencia del usuario (se conserva el enlace directo de ruta multi-parada en Google Maps en cada día).
- **Despliegue seguro en S3**: El bucket `control-de-obras-frontend-808433583479` aloja planos en `uploads/`; al sincronizar `frontend/dist/` usar siempre `--exclude "uploads/*"` si se emplea `--delete`.
- **Refresco semanal automático**: Overrides manuales guardados en `localStorage` por `zonaId + weekStart` (lunes de la semana) para reiniciar limpio cada lunes.

## Pendiente / Posibles Mejoras Futuras
- Exportación a PDF/Excel del itinerario semanal de supervisión si se requiere llevar impreso en campo.
- Envío automático de resumen semanal de rutas por Telegram los lunes por la mañana.
