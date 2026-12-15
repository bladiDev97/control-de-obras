import { Obra } from '../../obras/types/obra.types';
import {
  DayOfWeekIndex,
  DaySchedule,
  DistanceSource,
  SupervisionConfig,
  SupervisionObraItem,
  UrgencyLevel,
  WeeklyScheduleResult,
} from '../types/supervision.types';

export const DAY_META: Array<{
  dayIndex: DayOfWeekIndex;
  dayName: string;
  shortName: string;
  color: string;
  isWeekend: boolean;
}> = [
  { dayIndex: 0, dayName: 'Lunes', shortName: 'Lun', color: '#2563eb', isWeekend: false },
  { dayIndex: 1, dayName: 'Martes', shortName: 'Mar', color: '#008E60', isWeekend: false },
  { dayIndex: 2, dayName: 'Miércoles', shortName: 'Mié', color: '#ea580c', isWeekend: false },
  { dayIndex: 3, dayName: 'Jueves', shortName: 'Jue', color: '#7c3aed', isWeekend: false },
  { dayIndex: 4, dayName: 'Viernes', shortName: 'Vie', color: '#db2777', isWeekend: false },
  { dayIndex: 5, dayName: 'Sábado', shortName: 'Sáb', color: '#0891b2', isWeekend: true },
  { dayIndex: 6, dayName: 'Domingo', shortName: 'Dom', color: '#64748b', isWeekend: true },
];

export const DEFAULT_SUPERVISION_CONFIG: SupervisionConfig = {
  activeDays: [0, 1, 2, 3, 4], // Regularmente Lunes a Viernes
  radiusKm: 25,
  maxPerDay: 4,
  includeEnProceso: false,
};

const SHORT_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const normalizeText = (value?: string): string =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

export function parseLocalDate(raw?: string): Date | null {
  if (!raw) return null;
  const clean = String(raw).trim().split(' ')[0];
  if (!clean) return null;

  const parts = clean.split(/[-./]/);
  if (parts.length !== 3) return null;

  let year: number;
  let month: number;
  let day: number;

  if (parts[0].length === 4) {
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    day = parseInt(parts[2], 10);
  } else if (parts[2].length === 4) {
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    year = parseInt(parts[2], 10);
  } else {
    return null;
  }

  if (isNaN(year) || isNaN(month) || isNaN(day) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const d = new Date(year, month - 1, day);
  return isNaN(d.getTime()) ? null : d;
}

export function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeek(referenceDate: Date, weekOffset = 0): Date {
  const base = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const jsDay = base.getDay(); // 0=Dom, 1=Lun, ..., 6=Sab
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  base.setDate(base.getDate() + diffToMonday + weekOffset * 7);
  return base;
}

/** Valida coordenadas GPS (y corrige si lat/lng vienen invertidos para México) */
export function parseValidCoords(obra: Obra): { lat: number | null; lng: number | null; hasGps: boolean } {
  const rawY = Number(String(obra.coordenadaY ?? '').trim());
  const rawX = Number(String(obra.coordenadaX ?? '').trim());

  if (!Number.isFinite(rawY) || !Number.isFinite(rawX) || rawY === 0 || rawX === 0) {
    return { lat: null, lng: null, hasGps: false };
  }

  let lat = rawY;
  let lng = rawX;

  // Corrección automática si vienen invertidos (México: lat ~14..33, lng ~-119..-86)
  if (lat < -50 && lng > 10 && lng < 40) {
    lat = rawX;
    lng = rawY;
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { lat: null, lng: null, hasGps: false };
  }

  return { lat, lng, hasGps: true };
}

/** Fórmula geodésica de Haversine (retorna distancia en kilómetros) */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Distancia híbrida: GPS exacto (Haversine) o respaldo por Población / Municipio / Área */
export function computeProximity(
  a: SupervisionObraItem,
  b: SupervisionObraItem,
): { km: number; source: DistanceSource } {
  if (a.hasGps && b.hasGps && a.lat !== null && a.lng !== null && b.lat !== null && b.lng !== null) {
    return {
      km: Number(haversineKm(a.lat, a.lng, b.lat, b.lng).toFixed(1)),
      source: 'gps',
    };
  }

  const pobA = normalizeText(a.obra.poblacion);
  const pobB = normalizeText(b.obra.poblacion);
  if (pobA && pobB && pobA === pobB) {
    return { km: 2, source: 'poblacion' };
  }

  const mpioA = normalizeText(a.obra.municipio);
  const mpioB = normalizeText(b.obra.municipio);
  if (mpioA && mpioB && mpioA === mpioB) {
    return { km: 10, source: 'municipio' };
  }

  const areaA = normalizeText(a.obra.area || a.obra.nombreArea);
  const areaB = normalizeText(b.obra.area || b.obra.nombreArea);
  if (areaA && areaB && areaA === areaB) {
    return { km: 20, source: 'area' };
  }

  return { km: Number.POSITIVE_INFINITY, source: null };
}

/** Calcula días transcurridos desde fechaTerminoCampo */
export function calculateDiasSinSupervisar(obra: Obra, today: Date): number | null {
  const campoDate = parseLocalDate(obra.fechaTerminoCampo);
  if (!campoDate) return null;
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.floor((todayMidnight.getTime() - campoDate.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

/** Calcula días restantes para vencerse siguiendo las reglas del dominio CFE */
export function calculateDiasParaVencerse(obra: Obra, today: Date): number {
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const tipo = String(obra.tipoObra || '').trim().toUpperCase();
  const isSseebra = tipo === 'SSEEBRA' || tipo === 'APORTACIONES';

  if (isSseebra) {
    const pago = parseLocalDate(obra.fechaPago);
    if (!pago) return 999;
    const diasPlazo = Number(obra.diasObraAPORTACIONES) || 9;
    const limit = new Date(pago.getFullYear(), pago.getMonth(), pago.getDate() + diasPlazo);
    return Math.ceil((limit.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
  }

  const prog = parseLocalDate(obra.fechaProgramada || obra.fechaAsignacion);
  if (!prog) return 999;
  return Math.ceil((prog.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

function getUrgencyLevel(diasSinSupervisar: number | null, diasParaVencerse: number): UrgencyLevel {
  if (diasSinSupervisar !== null) {
    if (diasSinSupervisar >= 15) return 'CRITICA';
    if (diasSinSupervisar >= 7) return 'ALTA';
    return 'NORMAL';
  }
  if (diasParaVencerse <= 2) return 'CRITICA';
  if (diasParaVencerse <= 7) return 'ALTA';
  return 'NORMAL';
}

function comparePriority(a: SupervisionObraItem, b: SupervisionObraItem): number {
  // 1. Obras ya terminadas en campo siempre tienen prioridad sobre obras en proceso
  if (a.hasTerminoCampo !== b.hasTerminoCampo) {
    return a.hasTerminoCampo ? -1 : 1;
  }
  // 2. Entre obras terminadas en campo: primero las que llevan MÁS días sin supervisar
  if (a.hasTerminoCampo && b.hasTerminoCampo) {
    const dA = a.diasSinSupervisar ?? -1;
    const dB = b.diasSinSupervisar ?? -1;
    if (dA !== dB) return dB - dA;
  }
  // 3. Desempate por días para vencerse (más urgente primero) y AT/PO
  if (a.diasParaVencerse !== b.diasParaVencerse) {
    return a.diasParaVencerse - b.diasParaVencerse;
  }
  return (a.obra.at || a.obra.solicitudPo || '').localeCompare(
    b.obra.at || b.obra.solicitudPo || '',
  );
}

/** Calcula el centroide geográfico de las obras con GPS en un grupo */
function getGroupCentroid(items: SupervisionObraItem[]): { lat: number; lng: number } | null {
  const withGps = items.filter((i) => i.hasGps && i.lat !== null && i.lng !== null);
  if (withGps.length === 0) return null;
  const sumLat = withGps.reduce((acc, i) => acc + (i.lat as number), 0);
  const sumLng = withGps.reduce((acc, i) => acc + (i.lng as number), 0);
  return {
    lat: sumLat / withGps.length,
    lng: sumLng / withGps.length,
  };
}

/** Distancia de una obra candidata respecto a un grupo ya formado */
function distanceToGroup(
  candidate: SupervisionObraItem,
  group: SupervisionObraItem[],
): { km: number; source: DistanceSource } {
  if (group.length === 0) return { km: 0, source: null };

  const centroid = getGroupCentroid(group);
  if (candidate.hasGps && candidate.lat !== null && candidate.lng !== null && centroid) {
    const kmCentroid = haversineKm(candidate.lat, candidate.lng, centroid.lat, centroid.lng);
    // También considerar cercanía a cualquier miembro del grupo (encadenamiento en corredor carretero)
    let minMemberKm = kmCentroid;
    for (const member of group) {
      if (member.hasGps && member.lat !== null && member.lng !== null) {
        const d = haversineKm(candidate.lat, candidate.lng, member.lat, member.lng);
        if (d < minMemberKm) minMemberKm = d;
      }
    }
    return { km: Number(((kmCentroid + minMemberKm) / 2).toFixed(1)), source: 'gps' };
  }

  let best: { km: number; source: DistanceSource } = { km: Number.POSITIVE_INFINITY, source: null };
  for (const member of group) {
    const prox = computeProximity(candidate, member);
    if (prox.km < best.km) best = prox;
  }
  return best;
}

/** Ordena las paradas de un día con algoritmo Nearest Neighbor para minimizar km recorridos */
function optimizeDayRoute(items: SupervisionObraItem[]): {
  ordered: SupervisionObraItem[];
  totalKm: number;
} {
  if (items.length <= 1) {
    return {
      ordered: items.map((item, idx) => ({
        ...item,
        stopOrder: idx + 1,
        distanceFromPrevKm: null,
        distanceSource: null,
      })),
      totalKm: 0,
    };
  }

  // Iniciar con la obra más prioritaria del día (preferentemente con GPS si hay empate)
  const remaining = [...items].sort((a, b) => {
    if (a.hasGps !== b.hasGps) return a.hasGps ? -1 : 1;
    return comparePriority(a, b);
  });
  const first = remaining.shift()!;
  const ordered: SupervisionObraItem[] = [
    { ...first, stopOrder: 1, distanceFromPrevKm: null, distanceSource: null },
  ];

  let totalKm = 0;
  let current = first;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestProx = computeProximity(current, remaining[0]);

    for (let i = 1; i < remaining.length; i++) {
      const prox = computeProximity(current, remaining[i]);
      if (prox.km < bestProx.km) {
        bestProx = prox;
        bestIdx = i;
      }
    }

    const next = remaining.splice(bestIdx, 1)[0];
    const validKm = Number.isFinite(bestProx.km) ? bestProx.km : null;
    if (validKm !== null && bestProx.source === 'gps') {
      totalKm += validKm;
    }

    ordered.push({
      ...next,
      stopOrder: ordered.length + 1,
      distanceFromPrevKm: validKm,
      distanceSource: bestProx.source,
    });
    current = next;
  }

  return {
    ordered,
    totalKm: Number(totalKm.toFixed(1)),
  };
}

/** Genera enlace de Google Maps con todas las paradas del día en orden */
function buildGoogleMapsRouteUrl(items: SupervisionObraItem[]): string | null {
  const gpsStops = items.filter((i) => i.hasGps && i.lat !== null && i.lng !== null);
  if (gpsStops.length === 0) return null;

  if (gpsStops.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${gpsStops[0].lat},${gpsStops[0].lng}`;
  }

  const destination = gpsStops[gpsStops.length - 1];
  const waypoints = gpsStops
    .slice(0, -1)
    .map((s) => `${s.lat},${s.lng}`)
    .join('|');

  return `https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`;
}

function buildClusterLabel(items: SupervisionObraItem[]): string {
  if (items.length === 0) return 'Sin visitas programadas';
  const seen = new Set<string>();
  const labels: string[] = [];

  for (const item of items) {
    const raw = (item.obra.municipio || item.obra.poblacion || item.obra.area || '').trim();
    const norm = normalizeText(raw);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      labels.push(raw);
    }
  }

  if (labels.length === 0) return 'Ruta de supervisión';
  if (labels.length <= 2) return labels.join(' · ');
  return `${labels.slice(0, 2).join(' · ')} (+${labels.length - 2})`;
}

/**
 * Construye el calendario semanal de supervisión (Lunes a Domingo):
 * - Considera obras SIN fechaSupervision y CON fechaTerminoCampo (excluyendo CANCELADA y CAPITALIZADA).
 * - Opcionalmente puede incluir obras EN PROCESO (ASIGNADA sin fechaTerminoCampo) si includeEnProceso es true.
 * - Agrupa obras cercanas por día (Haversine + respaldo por población/municipio/área) alrededor de la obra con más días en campo.
 * - Muestra los 7 días, auto-asigna regularmente Lunes a Viernes y respeta movimientos manuales de esa semana.
 */
export function buildWeeklySupervisionSchedule(
  allObras: Obra[],
  config: SupervisionConfig,
  weekOffset = 0,
  manualOverrides: Record<string, DayOfWeekIndex> = {},
  referenceDate: Date = new Date(),
): WeeklyScheduleResult {
  const monday = getMondayOfWeek(referenceDate, weekOffset);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const todayKey = formatYmd(referenceDate);

  // 1. Filtrar obras elegibles: SIN fechaSupervision y CON fechaTerminoCampo (no CANCELADA ni CAPITALIZADA)
  const eligibleObras = (allObras || []).filter((obra) => {
    const hasSupervision = Boolean(obra.fechaSupervision && String(obra.fechaSupervision).trim() !== '');
    if (hasSupervision) return false;

    if (
      obra.estatus === 'CANCELADA' ||
      obra.estatus === 'CAPITALIZADA' ||
      Boolean(obra.fechaCapitalizacion && String(obra.fechaCapitalizacion).trim() !== '')
    ) {
      return false;
    }

    const hasTerminoCampo = Boolean(obra.fechaTerminoCampo && String(obra.fechaTerminoCampo).trim() !== '');
    if (hasTerminoCampo) {
      return true;
    }

    if (config.includeEnProceso && obra.estatus === 'ASIGNADA') {
      return true;
    }

    return false;
  });

  // 2. Enriquecer con coordenadas, días desde término en campo y urgencia
  const allCandidates: SupervisionObraItem[] = eligibleObras
    .map((obra) => {
      const coords = parseValidCoords(obra);
      const hasTerminoCampo = Boolean(obra.fechaTerminoCampo && String(obra.fechaTerminoCampo).trim() !== '');
      const diasSinSupervisar = hasTerminoCampo ? calculateDiasSinSupervisar(obra, referenceDate) : null;
      const diasParaVencerse = calculateDiasParaVencerse(obra, referenceDate);

      return {
        obra,
        lat: coords.lat,
        lng: coords.lng,
        hasGps: coords.hasGps,
        hasTerminoCampo,
        diasSinSupervisar,
        diasParaVencerse,
        urgency: getUrgencyLevel(diasSinSupervisar, diasParaVencerse),
        stopOrder: 0,
        distanceFromPrevKm: null,
        distanceSource: null,
        isManualOverride: false,
      };
    })
    .sort(comparePriority);

  // 3. Inicializar los 7 días (Lunes a Domingo)
  const buckets: Map<DayOfWeekIndex, SupervisionObraItem[]> = new Map();
  for (const meta of DAY_META) {
    buckets.set(meta.dayIndex, []);
  }

  // 4. Colocar primero las obras movidas manualmente en esta semana
  const unassigned: SupervisionObraItem[] = [];
  for (const item of allCandidates) {
    const overrideDay = manualOverrides[item.obra.id];
    if (overrideDay !== undefined && buckets.has(overrideDay)) {
      buckets.get(overrideDay)!.push({ ...item, isManualOverride: true });
    } else {
      unassigned.push(item);
    }
  }

  const activeDaySet = new Set<DayOfWeekIndex>(
    config.activeDays.length > 0 ? config.activeDays : [0, 1, 2, 3, 4],
  );
  const orderedActiveDays = DAY_META.map((m) => m.dayIndex).filter((d) => activeDaySet.has(d));
  const maxPerDay = Math.max(1, config.maxPerDay);
  const radiusKm = Math.max(1, config.radiusKm);

  // 5. Clustering geográfico por día activo (Obra Ancla con mayor rezago + obras cercanas dentro del radio)
  for (const dayIdx of orderedActiveDays) {
    const bucket = buckets.get(dayIdx)!;
    if (unassigned.length === 0) break;

    if (bucket.length === 0 && bucket.length < maxPerDay) {
      bucket.push(unassigned.shift()!);
    }

    while (bucket.length < maxPerDay && unassigned.length > 0) {
      let bestCandidateIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < unassigned.length; i++) {
        const candidate = unassigned[i];
        const prox = distanceToGroup(candidate, bucket);
        if (prox.km <= radiusKm) {
          const urgencyBonus = candidate.urgency === 'CRITICA' ? -4 : candidate.urgency === 'ALTA' ? -1.5 : 0;
          const score = prox.km + urgencyBonus;
          if (score < bestScore) {
            bestScore = score;
            bestCandidateIdx = i;
          }
        }
      }

      if (bestCandidateIdx === -1) {
        break;
      }

      bucket.push(unassigned.splice(bestCandidateIdx, 1)[0]);
    }
  }

  // 6. Segunda pasada: si quedaron obras sin asignar y todavía hay espacio en algún día activo,
  // asignarlas al día activo geográficamente más cercano con espacio disponible
  while (unassigned.length > 0) {
    const candidate = unassigned[0];
    let bestDay: DayOfWeekIndex | null = null;
    let bestKm = Number.POSITIVE_INFINITY;

    for (const dayIdx of orderedActiveDays) {
      const bucket = buckets.get(dayIdx)!;
      if (bucket.length >= maxPerDay) continue;
      if (bucket.length === 0) {
        bestDay = dayIdx;
        bestKm = 0;
        break;
      }
      const prox = distanceToGroup(candidate, bucket);
      if (prox.km < bestKm) {
        bestKm = prox.km;
        bestDay = dayIdx;
      }
    }

    if (bestDay === null) {
      // Si ninguna tenía distancia finita pero hay día con espacio (ej. obra sin municipio ni GPS), asignar al día con menos obras
      let fallbackDay: DayOfWeekIndex | null = null;
      let minLen = Number.POSITIVE_INFINITY;
      for (const dayIdx of orderedActiveDays) {
        const bucket = buckets.get(dayIdx)!;
        if (bucket.length < maxPerDay && bucket.length < minLen) {
          minLen = bucket.length;
          fallbackDay = dayIdx;
        }
      }
      if (fallbackDay === null) {
        break; // Capacidad semanal llena; el resto pasa a overflow (próxima semana)
      }
      bestDay = fallbackDay;
    }

    buckets.get(bestDay)!.push(unassigned.shift()!);
  }

  // 7. Construir DaySchedule final con ruta optimizada (Nearest Neighbor) y enlace Google Maps
  let totalScheduled = 0;
  let totalKm = 0;

  const days: DaySchedule[] = DAY_META.map((meta) => {
    const dayDate = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + meta.dayIndex);
    const dayKey = formatYmd(dayDate);
    const rawBucket = buckets.get(meta.dayIndex) || [];
    const { ordered, totalKm: dayKm } = optimizeDayRoute(rawBucket);

    totalScheduled += ordered.length;
    totalKm += dayKm;

    return {
      dayIndex: meta.dayIndex,
      dayKey,
      dayName: meta.dayName,
      shortName: meta.shortName,
      dateDisplay: `${dayDate.getDate()} ${SHORT_MONTHS[dayDate.getMonth()]}`,
      color: meta.color,
      isWeekend: meta.isWeekend,
      isActiveForAuto: activeDaySet.has(meta.dayIndex),
      isToday: dayKey === todayKey,
      items: ordered,
      totalKm: dayKm,
      clusterLabel: buildClusterLabel(ordered),
      googleMapsUrl: buildGoogleMapsRouteUrl(ordered),
    };
  });

  const weekLabel = `${monday.getDate()} ${SHORT_MONTHS[monday.getMonth()]} – ${sunday.getDate()} ${SHORT_MONTHS[sunday.getMonth()]} ${sunday.getFullYear()}`;

  return {
    weekStart: formatYmd(monday),
    weekEnd: formatYmd(sunday),
    weekLabel,
    days,
    overflow: unassigned,
    totalPending: allCandidates.length,
    totalScheduled,
    totalKm: Number(totalKm.toFixed(1)),
  };
}
