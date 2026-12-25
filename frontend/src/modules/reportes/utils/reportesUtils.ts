export const formatDateSpanish = (dateStr: string): string => {
  if (!dateStr) return '';
  try {
    const datePart = dateStr.split('T')[0].replace(/\.+$/, '').trim();
    let parts: string[] = [];
    if (datePart.includes('-')) {
      parts = datePart.split('-');
    } else if (datePart.includes('/')) {
      parts = datePart.split('/');
    } else if (datePart.includes('.')) {
      parts = datePart.split('.');
    }
    
    if (parts.length !== 3) return dateStr;
    
    let year = parts[0];
    let monthIndex = parseInt(parts[1], 10) - 1;
    let day = parseInt(parts[2], 10);

    if (year.length < 4) {
      if (parts[2].length === 4) {
        year = parts[2];
        day = parseInt(parts[0], 10);
      } else {
        return dateStr;
      }
    }

    const months = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    if (monthIndex < 0 || monthIndex >= 12 || isNaN(day) || isNaN(monthIndex)) {
      return dateStr;
    }

    return `${day} de ${months[monthIndex]} de ${year}`;
  } catch {
    return dateStr;
  }
};

export const getLocalTodayIso = (): string => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const parseLocalDate = (dateStr?: string): Date | null => {
  if (!dateStr) return null;
  const datePart = String(dateStr).split('T')[0].split(' ')[0].replace(/\.+$/, '').trim();
  if (!datePart) return null;

  let parts: string[] = [];
  if (datePart.includes('-')) {
    parts = datePart.split('-');
  } else if (datePart.includes('/')) {
    parts = datePart.split('/');
  } else if (datePart.includes('.')) {
    parts = datePart.split('.');
  }
  if (parts.length !== 3) return null;

  let y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  let d = parseInt(parts[2], 10);

  if (parts[0].length < 4) {
    if (parts[2].length === 4) {
      y = parseInt(parts[2], 10);
      d = parseInt(parts[0], 10);
    } else {
      return null;
    }
  }

  if (isNaN(y) || isNaN(m) || isNaN(d) || m < 0 || m > 11 || d < 1 || d > 31) {
    return null;
  }

  const dt = new Date(y, m, d);
  return isNaN(dt.getTime()) ? null : dt;
};

export const formatLocalDateIso = (date: Date): string => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

/**
 * Suma días hábiles (lunes a viernes, omitiendo sábados y domingos) a una fecha base
 * y devuelve la fecha resultante en formato YYYY-MM-DD (hora local).
 */
export const addBusinessDaysIso = (dateStr?: string, businessDays?: number): string => {
  if (!dateStr || !businessDays || businessDays <= 0) return '';
  const baseDate = parseLocalDate(dateStr);
  if (!baseDate) return '';

  const result = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  let added = 0;
  while (added < businessDays) {
    result.setDate(result.getDate() + 1);
    const dayOfWeek = result.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      added += 1;
    }
  }
  return formatLocalDateIso(result);
};

/**
 * Calcula la Fecha Programada (Compromiso de Término) al asignar obra:
 * - SSEEBRA / APORTACIONES de 28 días: fechaPago + 20 días hábiles
 * - SSEEBRA / APORTACIONES de 9 días (o default): fechaPago + 9 días hábiles
 * - RPT / FSUE: se captura directamente en el campo fechaProgramada (retorna '')
 */
export const calculateFechaCompromisoTermino = (
  tipoObra?: string,
  fechaPago?: string,
  diasObraAPORTACIONES?: number | string,
): string => {
  const tipo = String(tipoObra || '').trim().toUpperCase();
  if (tipo !== 'SSEEBRA' && tipo !== 'APORTACIONES') {
    return '';
  }
  if (!fechaPago || String(fechaPago).trim() === '') {
    return '';
  }
  const diasHabiles = Number(diasObraAPORTACIONES) === 28 ? 20 : 9;
  return addBusinessDaysIso(fechaPago, diasHabiles);
};

/**
 * Resuelve la fecha compromiso de término a mostrar en el Oficio de Asignación:
 * 1. fechaProgramada guardada en la obra (capturada manualmente o calculada al asignar)
 * 2. Cálculo al vuelo con la regla SSEEBRA (fechaPago + 20 ó + 9 días hábiles) si aún no tenía fechaProgramada
 * 3. Respaldo a fechaFinConstruccion si existe
 */
export const resolveFechaCompromisoOficio = (obra?: {
  tipoObra?: string;
  fechaProgramada?: string;
  fechaPago?: string;
  diasObraAPORTACIONES?: number | string;
  fechaFinConstruccion?: string;
} | null): string => {
  if (!obra) return '';
  if (obra.fechaProgramada && String(obra.fechaProgramada).trim() !== '') {
    return String(obra.fechaProgramada).trim();
  }
  const calculated = calculateFechaCompromisoTermino(
    obra.tipoObra,
    obra.fechaPago,
    obra.diasObraAPORTACIONES,
  );
  if (calculated) return calculated;
  if (obra.fechaFinConstruccion && String(obra.fechaFinConstruccion).trim() !== '') {
    return String(obra.fechaFinConstruccion).trim();
  }
  return '';
};

export const getFechaConciliacion = (
  fechaCapitalizacion?: string,
  fechaTerminoCampo?: string,
  usarRegla: boolean = true,
): string => {
  if (!usarRegla) {
    // Si la regla está deshabilitada, aplica la fecha local de hoy (sin desfase UTC)
    return getLocalTodayIso();
  }

  if (!fechaCapitalizacion) return getLocalTodayIso();
  if (!fechaTerminoCampo) return fechaCapitalizacion;

  try {
    const parseDate = (str: string): Date | null => {
      const datePart = str.split('T')[0].replace(/\.+$/, '').trim();
      let parts: string[] = [];
      if (datePart.includes('-')) {
        parts = datePart.split('-');
      } else if (datePart.includes('/')) {
        parts = datePart.split('/');
      } else if (datePart.includes('.')) {
        parts = datePart.split('.');
      }
      if (parts.length !== 3) return null;
      let y = parseInt(parts[0], 10);
      let m = parseInt(parts[1], 10) - 1;
      let d = parseInt(parts[2], 10);

      if (y < 100) {
        if (parts[2].length === 4) {
          y = parseInt(parts[2], 10);
          d = parseInt(parts[0], 10);
        } else {
          return null;
        }
      }
      const dt = new Date(y, m, d);
      return isNaN(dt.getTime()) ? null : dt;
    };

    const capDate = parseDate(fechaCapitalizacion);
    const termDate = parseDate(fechaTerminoCampo);

    if (!capDate) return fechaCapitalizacion;
    if (!termDate) return fechaCapitalizacion;

    const diffTime = capDate.getTime() - termDate.getTime();
    const R = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    let resultDate: Date;
    if (R > 20) {
      resultDate = new Date(termDate.getTime());
      resultDate.setDate(resultDate.getDate() + 19);
    } else {
      resultDate = capDate;
    }

    const yyyy = resultDate.getFullYear();
    const mm = String(resultDate.getMonth() + 1).padStart(2, '0');
    const dd = String(resultDate.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  } catch {
    return fechaCapitalizacion;
  }
};
