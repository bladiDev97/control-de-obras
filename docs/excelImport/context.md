# Contexto actual — Excel Import

Última actualización: 2026-12-13

## Estado general
Implementado en `src/modules/excelImport/` y `backend/src/obras/domain/services/obra.service.ts`. Soporta reportes **SIAD PLUS** y **SENASOL** con **filtro y validación estricta por zona activa** en frontend y backend.

## Qué está implementado
- [x] Lectura y parseo de archivos `.xlsx` y `.xls` con SheetJS en cliente (`recalculateSheetRange` y detección automática de encabezados).
- [x] Normalización de nombres de zona (sin acentos, mayúsculas y removiendo prefijo `ZONA `) para empatar `Zona` (SIAD PLUS, ej. `PATZCUARO`) y `nom_zona` (SENASOL, ej. `ZONA PATZCUARO`) contra la zona activa del usuario.
- [x] Bloqueo automático si el 100% de las filas pertenecen a otra(s) zona(s) (`403 Forbidden`) o si el archivo no incluye la columna de zona (`400 Bad Request`).
- [x] Filtrado automático en archivos divisionales mixtos: descarta filas de otras zonas y solo previsualiza e importa las de la zona activa, mostrando aviso detallado.
- [x] Previsualización tabular de las primeras 10 filas válidas antes de enviar a la API.

## Qué falta implementar
- [ ] Barra de progreso visual durante la carga de archivos voluminosos (> 5,000 filas).
- [ ] Reporte detallado descargable de filas con errores de validación.

## Decisiones pendientes
- Ninguna bloqueante por el momento.

