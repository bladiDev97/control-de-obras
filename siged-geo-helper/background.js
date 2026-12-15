// Reutiliza tu pestaña de SIGED ya abierta para no perder sesión, División, Zona ni circuitos cargados.

function parseGeoFromUrl(rawUrl) {
  if (!rawUrl || !rawUrl.startsWith('https://siged.cfe.mx/viewer')) return null;
  try {
    const u = new URL(rawUrl);
    const hash = (u.hash || '').replace(/^#/, '');
    if (!hash.includes('geo_lat=')) return null;
    const params = new URLSearchParams(hash);
    const lat = params.get('geo_lat');
    const lng = params.get('geo_lng');
    if (!lat || !lng) return null;
    return { lat: lat.trim(), lng: lng.trim() };
  } catch {
    return null;
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const url = changeInfo.url || tab.url;
  const coords = parseGeoFromUrl(url);
  if (!coords) return;

  chrome.tabs.query({ url: 'https://siged.cfe.mx/viewer*' }, (tabs) => {
    const existingTab = tabs.find((t) => t.id !== tabId && t.id !== undefined);
    if (!existingTab || existingTab.id === undefined) {
      // No había otra pestaña abierta; el content.js de esta pestaña manejará el hash al cargar
      return;
    }

    // Ya existe una pestaña de SIGED abierta: enfocarla, enviarle las coordenadas y cerrar la duplicada
    chrome.tabs.update(existingTab.id, { active: true }, () => {
      if (existingTab.windowId !== undefined) {
        chrome.windows.update(existingTab.windowId, { focused: true }).catch(() => {});
      }

      chrome.tabs.sendMessage(
        existingTab.id,
        { type: 'SIGED_GOTO_COORDS', lat: coords.lat, lng: coords.lng },
        () => {
          // Si content.js aún no estaba inyectado en esa pestaña vieja, actualizar su hash como respaldo
          if (chrome.runtime.lastError) {
            const fallbackUrl = `https://siged.cfe.mx/viewer#geo_lat=${encodeURIComponent(coords.lat)}&geo_lng=${encodeURIComponent(coords.lng)}`;
            chrome.tabs.update(existingTab.id, { url: fallbackUrl }).catch(() => {});
          }
        },
      );

      // Cerrar la pestaña recién abierta para mantener limpio el navegador
      chrome.tabs.remove(tabId).catch(() => {});
    });
  });
});
