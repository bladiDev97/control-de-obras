# Módulo: Supervisión (`supervision`) — Reglas de Negocio

## 1. Elegibilidad de Obras (Regla Única)
Entran **exclusivamente** las obras que cumplen las tres condiciones:
1. **Con `fechaTerminoCampo`** capturada (terminadas físicamente en campo).
2. **Sin `fechaSupervision`** (campo vacío o indefinido).
3. **No estén `CANCELADA` ni `CAPITALIZADA`**.

No se incluyen obras en proceso sin fecha de término en campo ni obras pendientes de asignar.

## 2. Calendario de 7 Días, Jornada Regular y Recorrido Automático de Días Pasados
- El calendario muestra siempre los **7 días de la semana (Lunes a Domingo)**.
- Por defecto, el algoritmo de asignación automática utiliza **Lunes a Viernes** (`activeDays: [0, 1, 2, 3, 4]`).
- Sábado y Domingo permanecen visibles y pueden usarse moviendo obras manualmente o activando `Sáb`/`Dom` en el panel de configuración.
- **Recorrido automático de días pasados (`dayKey < todayKey`)**: Los días que ya pasaron quedan deshabilitados (sin obras ni drop manual) y toda obra sin supervisar —incluyendo las movidas manualmente a un día que ya pasó— se recorre automáticamente a partir de **HOY** en adelante para obligar su atención.

## 3. Algoritmo de Prioridad (Límite 18 Días Naturales) y Agrupación por Cercanía
1. **Priorización estricta con límite de 18 días naturales desde `fechaTerminoCampo`**:
   - Se calcula `diasSinSupervisar` (días naturales desde `fechaTerminoCampo` hasta hoy), `fechaLimiteSupervision = fechaTerminoCampo + 18 días naturales` y `diasParaVencer = 18 - diasSinSupervisar`.
   - Orden de prioridad: menor `diasParaVencer` primero (primero vencidas, luego `Vence hoy`, luego `Falta 1d` ... hasta `Faltan 18d`).
   - Semáforo en tarjetas, agenda, obras de paso y detalle:
     - **Rojo (`CRITICA`)**: `diasParaVencer <= 3` (`Vencida +Nd`, `Vence hoy`, `Falta 1d`–`Faltan 3d`).
     - **Ámbar (`ALTA`)**: `diasParaVencer` entre `4` y `7` días (`Faltan 4d`–`Faltan 7d`).
     - **Verde (`NORMAL`)**: `diasParaVencer > 7` (`Faltan 8d+`).
2. **Obra ancla diaria y prioridad de clusters**: Para los días vigentes (de HOY en adelante), se toma la obra más urgente como semilla y los clusters con menor `diasParaVencer` se asignan siempre primero a **HOY**, luego mañana y días siguientes.
3. **Clustering geográfico**: Agrega las obras más cercanas dentro del `radiusKm` configurable (por defecto `25 km`, rango `5–50 km`) hasta alcanzar `maxPerDay` (por defecto `4`, rango `2–8`), combinando distancia al centroide y al miembro más cercano del grupo con la fórmula de **Haversine** (en km) y bonificando vecinas vencidas o críticas.
4. **Respaldo sin GPS**: Si alguna obra carece de coordenadas válidas (`coordenadaY`, `coordenadaX`), se estima proximidad por coincidencia exacta normalizada (sin acentos) de `poblacion` (2 km) → `municipio` (10 km) → `area` (20 km).
5. **Orden de visita intra-día**: Las paradas de cada día se ordenan con *Nearest Neighbor* para minimizar kilómetros recorridos y generan un enlace directo de ruta multi-parada en Google Maps.

## 4. Registro de Supervisión (2 Caminos: Liberar vs Con Observaciones) y Refresco Semanal
- Al abrir **Registrar Supervisión** sobre una obra hay dos modos:
  1. **Liberar supervisión**: guarda `fechaSupervision` e incrementa `visitasSupervision` (+1) en DynamoDB (`POST /obras/update`); la obra desaparece inmediatamente del calendario.
  2. **Con observaciones (Hallazgos)**: redacta las observaciones, define **Fecha de visita** y **Fecha límite de atención**, y permite adjuntar fotos/archivos opcionales. El endpoint `POST /obras/supervision-observaciones` envía el correo institucional CFE al contratista del contrato asignado (con CC al Supervisor y Auxiliar Administrativo) con los adjuntos **en memoria** y **sin guardar comentarios ni archivos en DynamoDB ni S3**. Únicamente incrementa `visitasSupervision` (+1) y la obra permanece pendiente en el calendario mostrando el badge ámbar de visitas (`1 visita`, `2 visitas`, etc.).
- Al iniciar cada nueva semana (lunes), el calendario recalcula rutas limpias automáticamente con las obras que sigan sin `fechaSupervision`.

## 5. Buscador de Obras "De Paso" (Por AT o Coordenadas)
- En la barra superior del calendario hay un control compacto inline que acepta únicamente una clave **AT** (ej. `AV142`, coincidencia exacta o parcial sobre `obra.at`) o **coordenadas GPS** (`lat, lng` o enlace de Google Maps) junto con un radio de búsqueda (`5` a `40 km`, por defecto `15 km`).
- Calcula la distancia geodésica (Haversine, o respaldo por población/municipio/área si no hay GPS) contra todas las obras pendientes de supervisar, ordenándolas de la más cercana a la más lejana.
- Muestra un panel de resultados con distancia en km, enlace de **Ruta en Google Maps** saliendo desde el punto/obra destino pasando por las obras de paso, acceso rápido a **Supervisada**, y resalta visualmente dichas obras en las tarjetas del calendario semanal.
