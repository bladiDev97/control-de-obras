# Control de Obras → SIGED Geo Helper (Extensión de Chrome)

Extensión local ligera que permite abrir cualquier coordenada de la columna **GEOS** de Control de Obras y posicionar automáticamente el mapa de **SIGED (`https://siged.cfe.mx/viewer`)** sin perder tu sesión ni los circuitos cargados.

## Instalación (una sola vez, 20 segundos)

1. Abre **Google Chrome** y entra a: `chrome://extensions/`
2. Activa el interruptor **Modo de desarrollador** (esquina superior derecha).
3. Haz clic en **Cargar descomprimida** (*Load unpacked*).
4. Selecciona esta carpeta: `siged-geo-helper`.
5. Si ya tenías abierta la pestaña de `https://siged.cfe.mx/viewer`, recárgala una sola vez (`Cmd + R` / `F5`) para que se active el conector.

## Cómo funciona
- En Control de Obras, da clic en cualquier coordenada de la columna **GEOS**.
- Si ya tienes abierta la pestaña de SIGED, la extensión enfoca **tu misma pestaña** (sin recargar sesión ni circuitos), abre **Búsqueda avanzada**, selecciona **Ubicación Por Coordenada**, llena **Latitud** y **Longitud** y pulsa **Aceptar** automáticamente.
