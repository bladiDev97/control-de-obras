# Módulo: Supervisión (`supervision`) — Contexto

## Estado Actual
Implementado y desplegado el módulo **Calendario de Supervisión** en el frontend (`frontend/src/modules/supervision/`, ruta `/supervision`, acceso desde el menú lateral como `Calendario Supervisión`).

### Archivos creados / modificados
- `frontend/src/modules/supervision/types/supervision.types.ts` — Contratos TypeScript del calendario semanal, configuración (`activeDays`, `radiusKm`, `maxPerDay`) y paradas optimizadas (`diasSinSupervisar`, distancias, rutas).
- `frontend/src/modules/supervision/services/supervisionAlgorithm.ts` — Algoritmo puro de filtrado estricto (`fechaTerminoCampo` presente + `fechaSupervision` vacía + no `CANCELADA`/`CAPITALIZADA`), priorización por días desde término en campo, clustering geográfico (Haversine en km + respaldo población/municipio/área), ordenamiento intra-día Nearest Neighbor y enlace multi-parada de Google Maps.
- `frontend/src/modules/supervision/hooks/useSupervisionSchedule.ts` — Carga obras de la zona activa, persiste configuración por zona y overrides manuales por semana (`weekStart`) en `localStorage` para refrescar automáticamente cada lunes, y permite registrar `fechaSupervision` vía `obrasService.update`.
- `frontend/src/modules/supervision/components/SupervisionRouteMap.tsx` — Mapa Leaflet con pines numerados por orden de visita, polilíneas por día, cambio entre vista Vial (OSM) y Satélite (Esri) y filtro interactivo por día.
- `frontend/src/modules/supervision/pages/SupervisionPage.tsx` — Vista completa con KPIs, panel de configuración (días activos, radio, máximo diario), mapa interactivo, calendario de los 7 días (Lunes–Viernes + Sábado–Domingo), sección de excedentes y modal para registrar `fechaSupervision`.
- `frontend/src/routes/AppRoutes.tsx` y `frontend/src/layouts/MainLayout.tsx` — Registro de ruta `/supervision` y entrada de menú.

## Decisiones Técnicas
- **Elegibilidad estricta (`fechaTerminoCampo` y sin `fechaSupervision`)**: Se eliminó el interruptor de obras en proceso por petición explícita del usuario para que la agenda refleje exclusivamente obras terminadas en campo pendientes de supervisión.
- **Despliegue seguro en S3**: El bucket `control-de-obras-frontend-808433583479` aloja planos en `uploads/`; al sincronizar `frontend/dist/` usar siempre `--exclude "uploads/*"` si se emplea `--delete`.
- **Refresco semanal automático**: Overrides manuales guardados en `localStorage` por `zonaId + weekStart` (lunes de la semana) para reiniciar limpio cada lunes.

## Pendiente / Posibles Mejoras Futuras
- Exportación a PDF/Excel del itinerario semanal de supervisión si se requiere llevar impreso en campo.
- Envío automático de resumen semanal de rutas por Telegram los lunes por la mañana.
