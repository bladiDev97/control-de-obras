# Contexto actual — Reportes

Última actualización: 2026-12-17

## Estado general
Implementado en `src/modules/reportes/` y transversalmente en `ReusableTable`. Permite generar resúmenes tabulares del avance de obras, exportación a Excel bajo demanda y formatos para impresión.

## Qué está implementado
- [x] Vistas de resumen por estado, zona y contratista.
- [x] Utilidades de impresión CSS en `handle_print` para formatos institucionales.
- [x] Exportación a Excel integrada en la barra de búsqueda de `ReusableTable` (permite exportar todas las obras o registros filtrados con un solo clic).
- [x] Reporte de avance de contrato MAROD con datos de SIAD_PLUS.
- [x] Control de tamaño de fuente (slider `50%`–`180%` + botones `A−`/`A+` + clic en porcentaje para restablecer a `100%`) para el apartado **Horario de Suspensión** en `AvisoSuspensionTab.tsx` / `aviso.service.ts`, sincronizado entre la vista previa y la impresión 2 en 1.

## Qué falta implementar
- [ ] Estandarización de componentes de exportación a PDF con encabezado institucional consistente.
- [ ] Reportes financieros con gráficos de barras por zona y ejercicio fiscal.

## Decisiones pendientes
- Ninguna bloqueante por el momento.

