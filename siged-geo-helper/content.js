(function () {
  // Evitar doble inicialización si se inyecta al vuelo
  if (window.__sigedGeoHelperLoaded) return;
  window.__sigedGeoHelperLoaded = true;

  const TOAST_ID = 'control-obras-siged-toast';
  let isRunning = false;

  // Capturar inmediatamente en document_start antes de que React Router borre el hash
  let capturedInitialCoords = extractCoordsFromLocation();

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function extractCoordsFromLocation() {
    const hash = (window.location.hash || '').replace(/^#/, '');
    const query = (window.location.search || '').replace(/^\?/, '');
    const raw = hash.includes('geo_lat=') ? hash : query.includes('geo_lat=') ? query : '';
    if (!raw) return null;
    const params = new URLSearchParams(raw);
    const lat = params.get('geo_lat');
    const lng = params.get('geo_lng');
    if (!lat || !lng) return null;
    return { lat: lat.trim(), lng: lng.trim() };
  }

  function normalize(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function showToast(message, isError = false) {
    if (!document.body) return;
    let el = document.getElementById(TOAST_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = TOAST_ID;
      Object.assign(el.style, {
        position: 'fixed',
        bottom: '22px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '2147483647',
        padding: '10px 18px',
        borderRadius: '10px',
        color: '#ffffff',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '13px',
        fontWeight: '700',
        boxShadow: '0 8px 24px rgba(0,0,0,0.32)',
        transition: 'opacity 0.25s ease',
        pointerEvents: 'none',
      });
      document.body.appendChild(el);
    }
    el.style.backgroundColor = isError ? '#dc2626' : '#008E60';
    el.style.opacity = '1';
    el.textContent = message;

    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => {
      el.style.opacity = '0';
    }, 3500);
  }

  function setReactInputValue(input, value) {
    const proto = window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    input.focus();
    if (descriptor && descriptor.set) {
      descriptor.set.call(input, String(value));
    } else {
      input.value = String(value);
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: '0' }));
    input.blur();
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function clickElement(el) {
    if (!el) return;
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    el.click();
  }

  function findLatLngInputs(root) {
    const inputs = Array.from(root.querySelectorAll('input')).filter(
      (i) => isVisible(i) && i.type !== 'hidden' && i.type !== 'checkbox' && i.type !== 'radio',
    );

    let latInput = null;
    let lngInput = null;

    for (const input of inputs) {
      const formControl = input.closest('.MuiFormControl-root, .MuiTextField-root, label, div');
      const containerText = normalize(
        [
          input.placeholder,
          input.name,
          input.id,
          input.getAttribute('aria-label'),
          formControl?.textContent,
        ].join(' '),
      );

      if (!latInput && containerText.includes('latitud')) {
        latInput = input;
      } else if (!lngInput && containerText.includes('longitud')) {
        lngInput = input;
      }
    }

    return { latInput, lngInput };
  }

  function findAdvancedSearchDialog() {
    // 1. Buscar cualquier diálogo/modal visible que contenga "Búsqueda avanzada" o los inputs
    const dialogs = Array.from(
      document.querySelectorAll('[role="dialog"], .MuiDialog-paper, .MuiModal-root, .MuiPaper-root'),
    ).filter(isVisible);

    for (const dlg of dialogs) {
      const text = normalize(dlg.textContent);
      if (
        text.includes('busqueda avanzada') ||
        (text.includes('latitud') && text.includes('longitud'))
      ) {
        return dlg;
      }
    }

    // 2. Respaldo directo por inputs visibles de Latitud/Longitud
    const pair = findLatLngInputs(document);
    if (pair.latInput && pair.lngInput) {
      return pair.latInput.closest('[role="dialog"], .MuiPaper-root, form') || document.body;
    }

    return null;
  }

  function findSearchTriggerButton() {
    // 1. MUI SearchIcon o atributos explícitos
    const searchIcon = document.querySelector(
      '[data-testid="SearchIcon"], .fa-search, .fa-magnifying-glass',
    );
    if (searchIcon && isVisible(searchIcon)) {
      return searchIcon.closest('button, [role="button"], a') || searchIcon;
    }

    const byAttr = Array.from(document.querySelectorAll('button, [role="button"], a, span, i')).find(
      (el) => {
        if (!isVisible(el)) return false;
        const label = normalize(
          [
            el.getAttribute('aria-label'),
            el.getAttribute('title'),
            el.getAttribute('data-original-title'),
          ].join(' '),
        );
        return label.includes('busqueda') || label.includes('buscar') || label.includes('search');
      },
    );
    if (byAttr) return byAttr;

    // 2. Detección geométrica en la cabecera azul superior izquierda (donde está "MENÚ   🔍   ×")
    // Buscamos todos los iconos pequeños (svg, i, button) en la franja superior izquierda (top < 95, left entre 120 y 420)
    const topLeftIcons = Array.from(
      document.querySelectorAll('button, [role="button"], svg, i'),
    )
      .filter(isVisible)
      .map((el) => {
        const clickable = el.closest('button, [role="button"]') || el;
        return { el: clickable, rect: clickable.getBoundingClientRect() };
      })
      .filter(({ rect }) => {
        return (
          rect.top >= 0 &&
          rect.top <= 95 &&
          rect.left >= 120 &&
          rect.left <= 420 &&
          rect.width <= 60 &&
          rect.height <= 60
        );
      });

    // Deduplicar elementos repetidos (svg dentro de button) y ordenar de izquierda a derecha
    const unique = [];
    for (const item of topLeftIcons) {
      if (!unique.some((u) => u.el === item.el || u.el.contains(item.el) || item.el.contains(u.el))) {
        unique.push(item);
      }
    }
    unique.sort((a, b) => a.rect.left - b.rect.left);

    if (unique.length >= 2) {
      // En la cabecera azul superior izquierda: penúltimo es 🔍, último es ×
      return unique[unique.length - 2].el;
    }

    return null;
  }

  async function ensureCoordinateSearchType(dialog) {
    const existing = findLatLngInputs(dialog);
    if (existing.latInput && existing.lngInput) {
      return true;
    }

    const selectTrigger =
      dialog.querySelector('[role="combobox"]') ||
      dialog.querySelector('.MuiSelect-select') ||
      dialog.querySelector('[aria-haspopup="listbox"]') ||
      dialog.querySelector('select');

    if (!selectTrigger) return false;

    // Si es un <select> HTML nativo
    if (selectTrigger.tagName === 'SELECT') {
      const opt = Array.from(selectTrigger.options).find((o) =>
        normalize(o.textContent).includes('coordenada'),
      );
      if (opt) {
        selectTrigger.value = opt.value;
        selectTrigger.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(200);
        return true;
      }
      return false;
    }

    if (normalize(selectTrigger.textContent).includes('coordenada')) {
      return true;
    }

    // Select de Material UI: abrir con mousedown + click
    clickElement(selectTrigger);

    for (let attempt = 0; attempt < 25; attempt++) {
      await sleep(100);
      const options = Array.from(
        document.querySelectorAll('[role="option"], li.MuiMenuItem-root'),
      ).filter(isVisible);

      const coordOption = options.find((opt) => normalize(opt.textContent).includes('coordenada'));
      if (coordOption) {
        clickElement(coordOption);
        await sleep(250);
        return true;
      }
    }

    return false;
  }

  function findAcceptButton(dialog) {
    const buttons = Array.from(dialog.querySelectorAll('button')).filter(isVisible);
    return (
      buttons.find((b) => normalize(b.textContent) === 'aceptar') ||
      buttons.find((b) => normalize(b.textContent).includes('aceptar')) ||
      buttons.find((b) => normalize(b.textContent).includes('buscar'))
    );
  }

  async function waitForElement(finder, timeoutMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const found = finder();
      if (found) return found;
      await sleep(150);
    }
    return null;
  }

  function normalizeMexicoCoords(rawLat, rawLng) {
    const nLat = parseFloat(String(rawLat).trim());
    const nLng = parseFloat(String(rawLng).trim());
    if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) {
      return { lat: String(rawLat).trim(), lng: String(rawLng).trim() };
    }
    if (nLat < -50 && nLng > 10 && nLng < 40) {
      return { lat: String(nLng), lng: String(nLat) };
    }
    return { lat: String(nLat), lng: String(nLng) };
  }

  async function applyCoordinates(rawLat, rawLng) {
    if (isRunning) return;
    isRunning = true;

    try {
      // Limpiar pending de storage inmediatamente para no repetir
      if (chrome?.storage?.local) {
        chrome.storage.local.remove('pendingSigedCoords').catch(() => {});
      }

      const { lat, lng } = normalizeMexicoCoords(rawLat, rawLng);
      console.log('[SIGED Geo Helper] Aplicando coordenadas:', lat, lng);
      showToast(`⚡ Ubicando en SIGED: ${lat}, ${lng}...`);

      // Esperar a que cargue el cuerpo/mapa del visualizador
      await waitForElement(() => document.body && document.body.children.length > 0, 8000);

      // 1. Abrir "Búsqueda avanzada" si no está abierta
      let dialog = findAdvancedSearchDialog();
      if (!dialog) {
        const searchBtn = await waitForElement(findSearchTriggerButton, 10000);
        if (!searchBtn) {
          console.warn('[SIGED Geo Helper] No se encontró botón de búsqueda 🔍');
          showToast('No se encontró la lupa 🔍 (abre el menú lateral de SIGED e intenta de nuevo).', true);
          return;
        }
        console.log('[SIGED Geo Helper] Clic en lupa:', searchBtn);
        clickElement(searchBtn);
        dialog = await waitForElement(findAdvancedSearchDialog, 5000);
        if (!dialog) {
          showToast('No se abrió el modal de Búsqueda avanzada.', true);
          return;
        }
      }

      // 2. Asegurar Tipo de búsqueda = "Ubicación Por Coordenada"
      await ensureCoordinateSearchType(dialog);

      // 3. Esperar inputs de Latitud y Longitud
      const inputs = await waitForElement(() => {
        const pair = findLatLngInputs(dialog);
        return pair.latInput && pair.lngInput ? pair : null;
      }, 4000);

      if (!inputs) {
        showToast('No se encontraron los campos Latitud / Longitud.', true);
        return;
      }

      // 4. Rellenar Latitud y Longitud
      setReactInputValue(inputs.latInput, lat);
      await sleep(80);
      setReactInputValue(inputs.lngInput, lng);
      await sleep(150);

      // 5. Hacer clic en "Aceptar"
      const acceptBtn = await waitForElement(() => {
        const btn = findAcceptButton(dialog);
        return btn && !btn.disabled ? btn : null;
      }, 3000);

      if (!acceptBtn) {
        showToast('Coordenadas llenadas. Presiona Aceptar.', false);
        return;
      }

      clickElement(acceptBtn);
      showToast(`✅ Punto ubicado en SIGED: ${lat}, ${lng}`);
    } finally {
      if (window.location.hash && window.location.hash.includes('geo_lat=')) {
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
          // Ignorar
        }
      }
      isRunning = false;
    }
  }

  async function checkPendingCoords() {
    const fromHash = capturedInitialCoords || extractCoordsFromLocation();
    capturedInitialCoords = null;
    if (fromHash) {
      applyCoordinates(fromHash.lat, fromHash.lng);
      return;
    }

    if (chrome?.storage?.local) {
      try {
        const res = await chrome.storage.local.get('pendingSigedCoords');
        const pending = res?.pendingSigedCoords;
        if (pending && pending.lat && pending.lng && Date.now() - (pending.ts || 0) < 30000) {
          applyCoordinates(pending.lat, pending.lng);
        }
      } catch {
        // Ignorar
      }
    }
  }

  // Escuchar mensajes directos desde background.js
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.type === 'SIGED_GOTO_COORDS' && msg.lat && msg.lng) {
        applyCoordinates(msg.lat, msg.lng);
        sendResponse({ ok: true });
      }
    });
  }

  window.addEventListener('hashchange', () => {
    const fromHash = extractCoordsFromLocation();
    if (fromHash) applyCoordinates(fromHash.lat, fromHash.lng);
  });

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(checkPendingCoords, 600);
  } else {
    window.addEventListener('DOMContentLoaded', () => setTimeout(checkPendingCoords, 800));
  }
})();
