# Módulo: Supervisión (`supervision`) — Contexto

## Estado Actual
Implementado y desplegado el módulo **Calendario de Supervisión** en el frontend (`frontend/src/modules/supervision/`, ruta `/supervision`, acceso desde el menú lateral como `Calendario Supervisión`).

### Archivos creados / modificados
- `frontend/src/modules/supervision/types/supervision.types.ts` — Contratos TypeScript del calendario semanal (`isPast` en `DaySchedule`), configuración (`activeDays`, `radiusKm`, `maxPerDay`) y paradas optimizadas (`diasSinSupervisar`, `diasParaVencer`, `fechaLimiteSupervision`, distancias, rutas).
- `frontend/src/modules/supervision/services/supervisionAlgorithm.ts` — Algoritmo puro de filtrado estricto (`fechaTerminoCampo` presente + `fechaSupervision` vacía + no `CANCELADA`/`CAPITALIZADA`), **ventana móvil a partir de HOY** (`getRollingWindowDates`: 5 días hábiles consecutivos Lun–Vie saltando Sáb/Dom o 7 días naturales si Fin de semana está activo), **límite de 18 días naturales desde `fechaTerminoCampo`** (`SUPERVISION_DEADLINE_DAYS = 18`), overrides manuales por fecha (`YYYY-MM-DD`) con expiración automática al pasar el día, priorización estricta por menor `diasParaVencer`, clustering geográfico (Haversine en km + respaldo población/municipio/área), ordenamiento intra-día Nearest Neighbor y enlace multi-parada de Google Maps.
- `frontend/src/modules/supervision/hooks/useSupervisionSchedule.ts` — Carga obras de la zona activa, persiste configuración por zona y overrides manuales vigentes por fecha (`YYYY-MM-DD`, limpiando automáticamente fechas `< hoy`) en `localStorage`, y permite registrar `fechaSupervision` vía `obrasService.update`.
- `frontend/src/modules/supervision/pages/SupervisionPage.tsx` — Interfaz optimizada tipo calendario semanal con barra superior compacta, **buscador compacto inline de "Obras de paso"** (acepta únicamente clave **AT** o **coordenadas GPS** / enlace de Google Maps + selector de radio de 5–40 km integrado a la barra de controles de 34 px), botón **`Fin de semana`**, tarjetas escaneables con **cuenta regresiva al límite de 18 días (`Vencida +Nd`, `Vence hoy`, `Faltan Nd`)**, columnas de días pasados atenuadas y bloqueadas para drop/reprogramación, **Drag & Drop** y badge ámbar de **`N visitas`** cuando hay revisiones previas, vista **Agenda**, **Popover de Ajustes**, modal de detalle completo (con fecha límite 18d), botón de ruta en Google Maps por día y **modal dual de Registrar Supervisión** (**Liberar supervisión** vs **Con observaciones**, con fecha límite de atención y adjuntos ilimitados de imagen/video/PDF enviados en memoria al correo del contratista sin persistir comentarios ni archivos en BD/S3).
- `backend/src/obras/application/dto/obra.supervision-observaciones.dto.ts`, `obra.service.ts` y `obra.controller.ts` — Endpoint `POST /obras/supervision-observaciones` y campo `visitasSupervision?: number` en `ObraEntity` / `IObra`.
- `frontend/src/routes/AppRoutes.tsx` y `frontend/src/layouts/MainLayout.tsx` — Registro de ruta `/supervision` y entrada de menú.

## Decisiones Técnicas
- **Elegibilidad estricta (`fechaTerminoCampo` y sin `fechaSupervision`)**: Se eliminó el interruptor de obras en proceso por petición explícita del usuario para que la agenda refleje exclusivamente obras terminadas en campo pendientes de supervisión.
- **Sin mapa embebido en Supervisión**: Se retiró `SupervisionRouteMap` por preferencia del usuario (se conserva el enlace directo de ruta multi-parada en Google Maps en cada día).
- **Despliegue seguro en S3**: El bucket `control-de-obras-frontend-808433583479` aloja planos en `uploads/`; al sincronizar `frontend/dist/` usar siempre `--exclude "uploads/*"` si se emplea `--delete`.
- **Refresco semanal automático**: Overrides manuales guardados en `localStorage` por `zonaId + weekStart` (lunes de la semana) para reiniciar limpio cada lunes.

## Pendiente / Posibles Mejoras Futuras
- Exportación a PDF/Excel del itinerario semanal de supervisión si se requiere llevar impreso en campo.
- Envío automático de resumen semanal de rutas por Telegram los lunes por la mañana.
