# Contexto actual — Reportes

Última actualización: 2026-12-25

## Estado general
Implementado en `src/modules/reportes/` y transversalmente en `ReusableTable`. Permite generar resúmenes tabulares del avance de obras, exportación a Excel bajo demanda y formatos para impresión.

## Qué está implementado
- [x] Vistas de resumen por estado, zona y contratista.
- [x] Utilidades de impresión CSS en `handle_print` para formatos institucionales.
- [x] Exportación a Excel integrada en la barra de búsqueda de `ReusableTable` (permite exportar todas las obras o registros filtrados con un solo clic).
- [x] Reporte de avance de contrato MAROD con datos de SIAD_PLUS.
- [x] Control de tamaño de fuente (slider `50%`–`180%` + botones `A−`/`A+` + clic en porcentaje para restablecer a `100%`) para el apartado **Horario de Suspensión** en `AvisoSuspensionTab.tsx` / `aviso.service.ts`, sincronizado entre la vista previa y la impresión 2 en 1.
- [x] Corrección de fecha local (`getLocalTodayIso`) en `reportesUtils.ts`, `ConciliacionPreviewDialog.tsx`, `ReportesPage.tsx` y `OficioPreviewDialog.tsx` para evitar el salto al día siguiente por UTC después de las 18:00 CST, sincronización del estado `usarReglaConciliacion` entre la tabla y el modal de Vista Previa de Conciliación de Obra, y alineación de la **Regla +19d** para usar `fechaFinConstruccion` (igual que Capitalización y Reporte de Conciliación).
- [x] Fecha Compromiso de Término en Oficio de Asignación (`resolveFechaCompromisoOficio` en `reportesUtils.ts`, usado en `OficioPreviewDialog.tsx` y `ReportesPage.tsx`): usa `fechaProgramada` (calculada en días naturales para SSEEBRA: `+20` en 28d y `+9` en 9d, o capturada directamente en RPT/FSUE), con cálculo al vuelo para obras asignadas previamente.
- [x] Permiso por usuario para el botón **Regla +19d** en Conciliaciones de Obra (`ReportesPage.tsx` y `ConciliacionPreviewDialog.tsx`): solo visible para `SUPER_ADMIN` o usuarios habilitados con `permiteRegla19d = true` desde `UsuariosPage.tsx`; inicia **apagado por defecto** (Fecha de hoy) incluso para quienes tienen permiso, y para usuarios sin permiso se oculta en todos los controles fijando siempre la fecha de hoy.

## Qué falta implementar
- [ ] Estandarización de componentes de exportación a PDF con encabezado institucional consistente.
- [ ] Reportes financieros con gráficos de barras por zona y ejercicio fiscal.
- [ ] Nota: `useAvisoMt.ts` aún utiliza `new Date().toISOString().split('T')[0]` en fechas por defecto; migrar a `getLocalTodayIso()` cuando se intervenga ese módulo.

## Decisiones pendientes
- Ninguna bloqueante por el momento.

