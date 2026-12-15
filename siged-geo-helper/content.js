(function () {
  const TOAST_ID = 'control-obras-siged-toast';
  let isRunning = false;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function normalize(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function showToast(message, isError = false) {
    let el = document.getElementById(TOAST_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = TOAST_ID;
      Object.assign(el.style, {
        position: 'fixed',
        bottom: '20px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '999999',
        padding: '10px 18px',
        borderRadius: '10px',
        color: '#ffffff',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '13px',
        fontWeight: '700',
        boxShadow: '0 8px 24px rgba(0,0,0,0.28)',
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
    }, 3200);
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
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findAdvancedSearchDialog() {
    // Buscar contenedor de diálogo que contenga "Búsqueda avanzada" o los inputs de Latitud/Longitud
    const dialogs = Array.from(
      document.querySelectorAll('[role="dialog"], .MuiDialog-paper, .MuiModal-root'),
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

    // Respaldo: cualquier elemento visible que contenga un input con placeholder de Latitud
    const latInput = findLatLngInputs(document).latInput;
    if (latInput) {
      return latInput.closest('[role="dialog"], .MuiPaper-root, form') || document.body;
    }

    return null;
  }

  function findSearchTriggerButton() {
    // 1. Icono MUI SearchIcon explícito
    const searchIcon = document.querySelector('[data-testid="SearchIcon"]');
    if (searchIcon) {
      const btn = searchIcon.closest('button, [role="button"]');
      if (btn && isVisible(btn)) return btn;
    }

    // 2. Botón por aria-label o title
    const byAttr = Array.from(
      document.querySelectorAll('button, [role="button"]'),
    ).find((el) => {
      if (!isVisible(el)) return false;
      const label = normalize(
        (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || ''),
      );
      return label.includes('busc') || label.includes('search');
    });
    if (byAttr) return byAttr;

    // 3. SVG con path estándar de lupa de Material UI (M15.5 14h-.79...) en la parte superior izquierda
    const svgs = Array.from(document.querySelectorAll('svg')).filter(isVisible);
    for (const svg of svgs) {
      const rect = svg.getBoundingClientRect();
      if (rect.top > 120 || rect.left > 420) continue; // Barra superior del panel izquierdo
      const paths = Array.from(svg.querySelectorAll('path')).map((p) => p.getAttribute('d') || '');
      if (paths.some((d) => d.startsWith('M15.5 14') || d.includes('15.5 14'))) {
        return svg.closest('button, [role="button"]') || svg;
      }
    }

    // 4. Botón/SVG en la fila de cabecera junto al texto "MENÚ" (a la izquierda del botón X)
    const menuNode = Array.from(document.querySelectorAll('span, div, p, h1, h2, h3, h4, h5, h6'))
      .filter(isVisible)
      .find((el) => normalize(el.textContent) === 'menu');

    if (menuNode) {
      let header = menuNode.parentElement;
      for (let depth = 0; depth < 4 && header; depth++) {
        const candidates = Array.from(header.querySelectorAll('button, [role="button"], svg'))
          .filter(isVisible)
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left > menuNode.getBoundingClientRect().right;
          });
        if (candidates.length >= 2) {
          // El primero a la derecha de MENÚ es la lupa 🔍, el último es la X
          const target = candidates[0];
          return target.closest('button, [role="button"]') || target;
        }
        header = header.parentElement;
      }
    }

    return null;
  }

  function findLatLngInputs(root) {
    const inputs = Array.from(root.querySelectorAll('input')).filter(
      (i) => isVisible(i) && i.type !== 'hidden' && i.type !== 'checkbox' && i.type !== 'radio',
    );

    let latInput = null;
    let lngInput = null;

    for (const input of inputs) {
      const containerText = normalize(
        [
          input.placeholder,
          input.name,
          input.id,
          input.getAttribute('aria-label'),
          input.closest('.MuiFormControl-root, label, div')?.textContent,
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

  async function ensureCoordinateSearchType(dialog) {
    // Si los inputs de Latitud y Longitud ya están visibles, ya está seleccionado "Ubicación Por Coordenada"
    const existing = findLatLngInputs(dialog);
    if (existing.latInput && existing.lngInput) {
      return true;
    }

    // Buscar el Select de "Tipo de búsqueda"
    const selectTrigger =
      dialog.querySelector('[role="combobox"]') ||
      dialog.querySelector('.MuiSelect-select') ||
      dialog.querySelector('[aria-haspopup="listbox"]');

    if (!selectTrigger) return false;

    const currentText = normalize(selectTrigger.textContent);
    if (currentText.includes('coordenada')) {
      return true;
    }

    // En MUI v5, el Select abre con mousedown + click
    selectTrigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    selectTrigger.click();

    // Esperar que abra el menú desplegable
    for (let attempt = 0; attempt < 20; attempt++) {
      await sleep(100);
      const options = Array.from(
        document.querySelectorAll('[role="option"], li.MuiMenuItem-root'),
      ).filter(isVisible);

      const coordOption = options.find((opt) => {
        const t = normalize(opt.textContent);
        return t.includes('coordenada');
      });

      if (coordOption) {
        coordOption.click();
        await sleep(200);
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

  async function waitForElement(finder, timeoutMs = 8000) {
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
      const { lat, lng } = normalizeMexicoCoords(rawLat, rawLng);
      showToast(`⚡ Ubicando en SIGED: ${lat}, ${lng}...`);

      // 1. Abrir "Búsqueda avanzada" si no está abierta
      let dialog = findAdvancedSearchDialog();
      if (!dialog) {
        const searchBtn = await waitForElement(findSearchTriggerButton, 8000);
        if (!searchBtn) {
          showToast('No se encontró el botón de búsqueda (🔍) en SIGED.', true);
          return;
        }
        searchBtn.click();
        dialog = await waitForElement(findAdvancedSearchDialog, 5000);
        if (!dialog) {
          showToast('No se abrió el modal de Búsqueda avanzada.', true);
          return;
        }
      }

      // 2. Asegurar Tipo de búsqueda = "Ubicación Por Coordenada"
      await ensureCoordinateSearchType(dialog);

      // 3. Esperar los inputs de Latitud y Longitud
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
      await sleep(60);
      setReactInputValue(inputs.lngInput, lng);
      await sleep(120);

      // 5. Hacer clic en "Aceptar"
      const acceptBtn = await waitForElement(() => {
        const btn = findAcceptButton(dialog);
        return btn && !btn.disabled ? btn : null;
      }, 3000);

      if (!acceptBtn) {
        showToast('Coordenadas llenadas. Presiona Aceptar.', false);
        return;
      }

      acceptBtn.click();
      showToast(`✅ Punto ubicado en SIGED: ${lat}, ${lng}`);
    } finally {
      // Limpiar el hash para evitar re-ejecución al recargar
      if (window.location.hash && window.location.hash.includes('geo_lat=')) {
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
          // Ignorar si la SPA restringe replaceState
        }
      }
      isRunning = false;
    }
  }

  function checkCurrentHash() {
    const hash = (window.location.hash || '').replace(/^#/, '');
    if (!hash.includes('geo_lat=')) return;
    const params = new URLSearchParams(hash);
    const lat = params.get('geo_lat');
    const lng = params.get('geo_lng');
    if (lat && lng) {
      applyCoordinates(lat, lng);
    }
  }

  // Escuchar mensajes directos desde background.js (cuando reutiliza tu pestaña abierta)
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.type === 'SIGED_GOTO_COORDS' && msg.lat && msg.lng) {
        applyCoordinates(msg.lat, msg.lng);
        sendResponse({ ok: true });
      }
    });
  }

  // Escuchar cambios de hash y carga inicial
  window.addEventListener('hashchange', checkCurrentHash);
  if (document.readyState === 'complete') {
    setTimeout(checkCurrentHash, 500);
  } else {
    window.addEventListener('load', () => setTimeout(checkCurrentHash, 700));
  }
})();
