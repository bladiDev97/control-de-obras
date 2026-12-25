# Contexto actual — Asignación

Última actualización: 2026-12-25

## Estado general
Implementado como parte del módulo de obras (`src/modules/obras/`) y en el backend (`ObraController`, `ObraService`). Incluye el flujo completo de asignación, reasignación, cálculo automático de fecha compromiso de término (`fechaProgramada`) y generación de oficio PDF.

## Qué está implementado
- [x] Asignación de obras con generación de oficio consecutivo auditado.
- [x] Reasignación de obras con soporte para contratistas y usuarios tipo ADMON.
- [x] Notificaciones por correo al contratista anterior y al nuevo en caso de reasignación.
- [x] Preservación del plano técnico existente en el nuevo oficio de asignación.
- [x] Estampado de firma digital del supervisor en el PDF del oficio.
- [x] Botón de reasignación en la vista de obras con validación de permisos.
- [x] Algoritmo de Fecha Compromiso de Término (`fechaProgramada`) al asignar obra (editable manualmente) y reflejado tanto en el PDF enviado por correo (`ObraService.sendAssignmentNotificationEmail`) como en la vista previa/impresión de Reportes (`OficioPreviewDialog.tsx` y `ReportesPage.tsx`):
  - `SSEEBRA` / `APORTACIONES` de 28 días: `fechaPago + 20 días naturales`.
  - `SSEEBRA` / `APORTACIONES` de 9 días (o default): `fechaPago + 9 días naturales`.
  - `CONVENIO`: se captura `fechaPago` al asignar y se calcula `fechaProgramada = fechaPago + 20 días naturales` (editable manualmente); protegido contra sobreescritura en importaciones SIAD PLUS.
  - `RPT` y `FSUE`: captura directa en el campo `Fecha Programada` al momento de asignar.

## Qué falta implementar
- [ ] Integración de notificaciones de asignación por WhatsApp como alternativa al correo.
- [ ] Historial de reasignaciones por obra (trazabilidad de cambios de contratista).

## Decisiones pendientes
- Evaluar si el historial de reasignaciones debe almacenarse como entidad propia en DynamoDB o como log embebido en la obra.

## Notas para la próxima sesión
- El flujo de asignación pasa por `ObraService.asignarObra` → generación de PDF → subida a S3 → actualización de `planoPdf` en la entidad. Cualquier modificación al oficio PDF debe considerar este pipeline completo.

