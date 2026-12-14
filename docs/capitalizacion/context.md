# Contexto actual — Capitalización

Última actualización: 2026-12-14

## Estado general
Implementado en `src/modules/capitalizacion/` y `backend/src/obras/domain/services/obra.service.ts`. Permite revisar y registrar expedientes listos para capitalizar, y consultar el **Reporte de Oficios de Conciliación** filtrado por Año y Mes con base en `fechaFinConstruccion + 20 días`.

## Qué está implementado
- [x] Vista principal `CapitalizacionPage.tsx` con pestañas: **Pendientes de Capitalizar** y **Reporte de Oficios de Conciliación**.
- [x] Pestaña `ReporteConciliacionTab.tsx`: toma todas las obras (no canceladas) con **Fecha de Término en sistema** (`fechaFinConstruccion`, ignorando `fechaTerminoCampo`), calcula `Fecha de Conciliación = fechaFinConstruccion + 20 días naturales` en hora local, filtra por **Año** y **Mes**, muestra contadores (`Total`, `Terminadas`, `Capitalizadas`) y permite exportar el reporte mensual a Excel (`.xlsx`) con columnas de retiro.
- [x] Filtros por año fiscal, zona y estado de integración contable.
- [x] Registro de fecha de capitalización desde la vista.
- [x] Integración con `ReusableTable` para consistencia con el módulo de obras.
- [x] Cálculo de `diasSinCapitalizar` condicionado exclusivamente a la existencia de Fecha de Término (`fechaFinConstruccion`), omitiendo `fechaTerminoCampo` para el conteo de rezago.

## Qué falta implementar
- [ ] Exportación consolidada de expedientes por ejercicio fiscal para auditoría contable.
- [ ] Validación visual del porcentaje de expedientes capitalizados vs. pendientes por zona.

## Decisiones pendientes
- Ninguna bloqueante por el momento.

## Notas para la próxima sesión
- `calculateDaysSinceTermino` usa `parseDateToTimestamp` para soportar de manera robusta tanto fechas ISO como DD/MM/YYYY.

