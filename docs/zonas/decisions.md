# Decisiones técnicas — Zonas

## [2026-07-18] Mapeo de Zonas en Single-Table
**Decisión**: Persistir `ZonaEntity` en la tabla común `ControlDeObras` con `pk: ZONA#<id>` y `sk: metadata`.
**Motivo**: Mantener uniformidad con el Single-Table Design de DynamoDB y facilitar cargas rápidas del catálogo en cachés o combos de frontend.
**Trade-off**: Ninguno significativo dado el bajo volumen de registros de zonas.

## [2026-09-18] Uso del Catálogo de Zonas como Filtro Transversal
**Decisión**: Las zonas se cargan como catálogo en los filtros de Obras, Contratos y en el Mapa Interactivo.
**Motivo**: Proporcionar segmentación geográfica consistente y reutilizable en todos los módulos del sistema.
**Trade-off**: El catálogo debe invalidarse o refrescarse si se agrega o modifica una zona durante la sesión activa.

## [2026-12-12] Aislamiento Multi-Tenant Total por Zona mediante `tenantKey`
**Decisión**: Vincular cada zona a un `tenantKey` propio usado como `pk` en DynamoDB para obras, contratos, personal, áreas, configuración SMTP/WhatsApp y consecutivos de oficios, preservando `bladi.PigeonSave@gmail.com` como `tenantKey` de Zona Pátzcuaro.
**Motivo**: Garantizar aislamiento total entre zonas (Pátzcuaro, Morelia, etc.) y numeración independiente de oficios consecutivos sin tener que migrar los registros históricos existentes.
**Trade-off**: `SUPER_ADMIN` consulta una zona a la vez mediante el header `X-Zona-Id`; un futuro reporte consolidado multi-zona deberá consultar por cada `tenantKey`.

