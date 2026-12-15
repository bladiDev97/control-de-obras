// Captura coordenadas desde la URL, las guarda en storage (inmune a redirects/limpieza de hash)
// y reutiliza tu pestaña de SIGED ya abierta sin perder sesión ni circuitos cargados.

function parseGeoFromUrl(rawUrl) {
  if (!rawUrl || !rawUrl.startsWith('https://siged.cfe.mx/')) return null;
  try {
    const u = new URL(rawUrl);
    const hash = (u.hash || '').replace(/^#/, '');
    const query = (u.search || '').replace(/^\?/, '');
    const source = hash.includes('geo_lat=') ? hash : query.includes('geo_lat=') ? query : '';
    if (!source) return null;
    const params = new URLSearchParams(source);
    const lat = params.get('geo_lat');
    const lng = params.get('geo_lng');
    if (!lat || !lng) return null;
    return { lat: lat.trim(), lng: lng.trim(), ts: Date.now() };
  } catch {
    return null;
  }
}

async function deliverCoordsToTab(tabId, coords) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: 'SIGED_GOTO_COORDS',
      lat: coords.lat,
      lng: coords.lng,
    });
  } catch {
    // Si la pestaña ya estaba abierta antes de instalar la extensión, inyectar content.js al vuelo
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js'],
      });
      setTimeout(() => {
        chrome.tabs
          .sendMessage(tabId, {
            type: 'SIGED_GOTO_COORDS',
            lat: coords.lat,
            lng: coords.lng,
          })
          .catch(() => {});
      }, 300);
    } catch {
      // Queda respaldado en chrome.storage.local
    }
  }
}

const handledUrls = new Map();

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const url = changeInfo.url || tab.url;
  const coords = parseGeoFromUrl(url);
  if (!coords) return;

  // Evitar disparar dos veces por el mismo tab + URL en < 1.5s
  const dedupeKey = `${tabId}|${coords.lat}|${coords.lng}`;
  const prevTs = handledUrls.get(dedupeKey) || 0;
  if (Date.now() - prevTs < 1500) return;
  handledUrls.set(dedupeKey, Date.now());

  // Guardar en storage como respaldo inmediato ante cualquier redirect o limpieza de hash
  chrome.storage.local.set({ pendingSigedCoords: coords });

  chrome.tabs.query({ url: 'https://siged.cfe.mx/*' }, (tabs) => {
    const existingTab = tabs.find(
      (t) => t.id !== tabId && t.id !== undefined && t.url && t.url.includes('/viewer'),
    );

    if (existingTab && existingTab.id !== undefined) {
      // Ya tienes SIGED abierto: enfocar tu pestaña original, mandar las coords y cerrar la duplicada
      chrome.tabs.update(existingTab.id, { active: true }, () => {
        if (existingTab.windowId !== undefined) {
          chrome.windows.update(existingTab.windowId, { focused: true }).catch(() => {});
        }
        deliverCoordsToTab(existingTab.id, coords);
        chrome.tabs.remove(tabId).catch(() => {});
      });
    } else if (changeInfo.status === 'complete') {
      deliverCoordsToTab(tabId, coords);
    }
  });
});
