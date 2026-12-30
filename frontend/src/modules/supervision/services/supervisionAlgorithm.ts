import { Obra } from '../../obras/types/obra.types';
import {
  DayOfWeekIndex,
  DaySchedule,
  DistanceSource,
  NearbyReferenceTarget,
  NearbySupervisionMatch,
  NearbySupervisionResult,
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

/** Plazo máximo (en días naturales desde fechaTerminoCampo) para supervisar una obra */
export const SUPERVISION_DEADLINE_DAYS = 18;

export const DEFAULT_SUPERVISION_CONFIG: SupervisionConfig = {
  activeDays: [0, 1, 2, 3, 4], // Regularmente Lunes a Viernes
  radiusKm: 25,
  maxPerDay: 4,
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

function jsDayToDayOfWeekIndex(jsDay: number): DayOfWeekIndex {
  return (jsDay === 0 ? 6 : jsDay - 1) as DayOfWeekIndex;
}

/**
 * Genera la ventana móvil de fechas a partir de HOY:
 * - Sin fin de semana: 5 días hábiles consecutivos (Lun–Vie), saltando Sáb y Dom.
 *   Ej. Hoy Mar 29 Dic -> [Mar 29, Mié 30, Jue 31, Vie 1, Lun 4].
 * - Con fin de semana: 7 días consecutivos a partir de HOY.
 * - pageOffset >= 0 avanza bloques de 5 días hábiles (o 7 días naturales).
 */
export function getRollingWindowDates(
  referenceDate: Date,
  includeWeekend: boolean,
  pageOffset = 0,
): Date[] {
  const safeOffset = Math.max(0, pageOffset);
  const windowSize = includeWeekend ? 7 : 5;
  const skipCount = safeOffset * windowSize;
  const cursor = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  const results: Date[] = [];
  let matched = 0;

  while (results.length < windowSize) {
    const jsDay = cursor.getDay();
    const isWeekend = jsDay === 0 || jsDay === 6;
    if (includeWeekend || !isWeekend) {
      if (matched >= skipCount) {
        results.push(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()));
      }
      matched++;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return results;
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

/** Calcula días naturales transcurridos desde fechaTerminoCampo */
export function calculateDiasSinSupervisar(obra: Obra, today: Date): number {
  const campoDate = parseLocalDate(obra.fechaTerminoCampo);
  if (!campoDate) return 0;
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.floor((todayMidnight.getTime() - campoDate.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

/** Calcula la fecha límite de supervisión (fechaTerminoCampo + 18 días naturales) */
export function calculateFechaLimiteSupervision(obra: Obra): string | null {
  const campoDate = parseLocalDate(obra.fechaTerminoCampo);
  if (!campoDate) return null;
  const limitDate = new Date(
    campoDate.getFullYear(),
    campoDate.getMonth(),
    campoDate.getDate() + SUPERVISION_DEADLINE_DAYS,
  );
  return formatYmd(limitDate);
}

/**
 * Nivel de urgencia respecto al límite de 18 días naturales:
 * - CRITICA: vencida, vence hoy o faltan <= 3 días (diasSinSupervisar >= 15)
 * - ALTA: faltan 4 a 7 días (diasSinSupervisar 11 a 14)
 * - NORMAL: faltan más de 7 días (diasSinSupervisar <= 10)
 */
function getUrgencyLevel(diasParaVencer: number): UrgencyLevel {
  if (diasParaVencer <= 3) return 'CRITICA';
  if (diasParaVencer <= 7) return 'ALTA';
  return 'NORMAL';
}

function comparePriority(a: SupervisionObraItem, b: SupervisionObraItem): number {
  // Prioridad estricta: primero las más vencidas o próximas a vencer el límite de 18 días
  if (a.diasParaVencer !== b.diasParaVencer) {
    return a.diasParaVencer - b.diasParaVencer;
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
 * Construye el calendario móvil de supervisión a partir de HOY:
 * - Incluye ÚNICAMENTE obras CON fechaTerminoCampo y SIN fechaSupervision (excluyendo CANCELADA y CAPITALIZADA).
 * - Se recorre automáticamente cada día: muestra siempre los próximos 5 días hábiles (Lun–Vie, saltando Sáb/Dom)
 *   o 7 días naturales consecutivos si Fin de semana está activo, comenzando desde HOY.
 * - Prioriza por límite de 18 días naturales desde fechaTerminoCampo (vencidas y próximas a vencer primero en HOY)
 *   y agrupa obras cercanas por día (Haversine + respaldo población/municipio/área).
 * - Respeta movimientos manuales por fecha (YYYY-MM-DD) mientras esa fecha siga vigente (>= hoy).
 */
export function buildWeeklySupervisionSchedule(
  allObras: Obra[],
  config: SupervisionConfig,
  weekOffset = 0,
  manualOverrides: Record<string, string> = {},
  referenceDate: Date = new Date(),
): WeeklyScheduleResult {
  const activeDaySet = new Set<DayOfWeekIndex>(
    config.activeDays.length > 0 ? config.activeDays : [0, 1, 2, 3, 4],
  );
  const includeWeekend = activeDaySet.has(5) || activeDaySet.has(6);
  const todayKey = formatYmd(referenceDate);
  const windowDates = getRollingWindowDates(referenceDate, includeWeekend, weekOffset);

  const windowSlots = windowDates.map((date) => {
    const dayIndex = jsDayToDayOfWeekIndex(date.getDay());
    const meta = DAY_META[dayIndex];
    const dayKey = formatYmd(date);
    return {
      date,
      dayKey,
      dayIndex,
      meta,
      isPast: dayKey < todayKey,
      isToday: dayKey === todayKey,
      isActiveForAuto: activeDaySet.has(dayIndex) && dayKey >= todayKey,
    };
  });

  // 1. Filtrar obras elegibles: ÚNICAMENTE con fechaTerminoCampo y sin fechaSupervision (no CANCELADA ni CAPITALIZADA)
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
    return hasTerminoCampo;
  });

  // 2. Enriquecer con coordenadas, días desde término en campo, días para vencer (18d naturales) y urgencia
  const allCandidates: SupervisionObraItem[] = eligibleObras
    .map((obra) => {
      const coords = parseValidCoords(obra);
      const diasSinSupervisar = calculateDiasSinSupervisar(obra, referenceDate);
      const diasParaVencer = SUPERVISION_DEADLINE_DAYS - diasSinSupervisar;
      const fechaLimiteSupervision = calculateFechaLimiteSupervision(obra);

      return {
        obra,
        lat: coords.lat,
        lng: coords.lng,
        hasGps: coords.hasGps,
        diasSinSupervisar,
        diasParaVencer,
        fechaLimiteSupervision,
        urgency: getUrgencyLevel(diasParaVencer),
        stopOrder: 0,
        distanceFromPrevKm: null,
        distanceSource: null,
        isManualOverride: false,
      };
    })
    .sort(comparePriority);

  // 3. Inicializar buckets por fecha (dayKey YYYY-MM-DD) de la ventana móvil
  const buckets: Map<string, SupervisionObraItem[]> = new Map();
  for (const slot of windowSlots) {
    buckets.set(slot.dayKey, []);
  }

  // 4. Colocar primero las obras movidas manualmente si su fecha destino está vigente en la ventana actual
  const unassigned: SupervisionObraItem[] = [];
  for (const item of allCandidates) {
    const overrideKey = manualOverrides[item.obra.id];
    if (overrideKey && overrideKey >= todayKey && buckets.has(overrideKey)) {
      buckets.get(overrideKey)!.push({ ...item, isManualOverride: true });
    } else {
      unassigned.push(item);
    }
  }

  const orderedActiveKeys = windowSlots
    .filter((s) => s.isActiveForAuto)
    .map((s) => s.dayKey);
  const maxPerDay = Math.max(1, config.maxPerDay);
  const radiusKm = Math.max(1, config.radiusKm);

  // 5. Clustering natural primero (Haversine GPS + respaldo población/municipio/área)
  //    y luego reparto equilibrado entre TODOS los días activos de la ventana móvil.
  const targetDayCount = orderedActiveKeys.length;
  const manualDayKeys = orderedActiveKeys.filter((k) => buckets.get(k)!.length > 0);
  const freeActiveKeys = orderedActiveKeys.filter((k) => buckets.get(k)!.length === 0);

  // 5a. Completar primero días que ya tienen obras movidas manualmente si hay vecinas dentro del radio
  for (const dayKey of manualDayKeys) {
    const bucket = buckets.get(dayKey)!;
    while (bucket.length < maxPerDay && unassigned.length > 0) {
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;
      for (let i = 0; i < unassigned.length; i++) {
        const prox = distanceToGroup(unassigned[i], bucket);
        if (prox.km <= radiusKm) {
          const bonus =
            unassigned[i].diasParaVencer <= 0
              ? -6
              : unassigned[i].diasParaVencer <= 3
                ? -3
                : unassigned[i].diasParaVencer <= 7
                  ? -1
                  : 0;
          if (prox.km + bonus < bestScore) {
            bestScore = prox.km + bonus;
            bestIdx = i;
          }
        }
      }
      if (bestIdx === -1) break;
      bucket.push(unassigned.splice(bestIdx, 1)[0]);
    }
  }

  // 5b. Para las obras restantes, formar clusters geográficos puros (sin mezclar municipios lejanos)
  const freeDayCount = freeActiveKeys.length;
  const maxFreeCapacity = freeDayCount * maxPerDay;
  const poolForFreeDays = unassigned.splice(0, maxFreeCapacity);
  const naturalClusters: SupervisionObraItem[][] = [];

  const idealClusterSize =
    freeDayCount > 0
      ? Math.max(1, Math.min(maxPerDay, Math.ceil(poolForFreeDays.length / freeDayCount)))
      : maxPerDay;

  const clusterPool = [...poolForFreeDays];
  while (clusterPool.length > 0) {
    const seed = clusterPool.shift()!;
    const group: SupervisionObraItem[] = [seed];

    // Jalar vecinas cercanas (dentro de radiusKm) hasta maxPerDay
    while (group.length < maxPerDay && clusterPool.length > 0) {
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < clusterPool.length; i++) {
        const candidate = clusterPool[i];
        const prox = distanceToGroup(candidate, group);
        if (prox.km <= radiusKm) {
          const urgencyBonus =
            candidate.diasParaVencer <= 0
              ? -6
              : candidate.diasParaVencer <= 3
                ? -3
                : candidate.diasParaVencer <= 7
                  ? -1
                  : 0;
          const score = prox.km + urgencyBonus;
          if (score < bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
      }

      if (bestIdx === -1) break;
      group.push(clusterPool.splice(bestIdx, 1)[0]);
    }

    naturalClusters.push(group);
  }

  // 5c. Si hay MÁS clusters naturales que días libres, fusionar los dos clusters más pequeños/cercanos
  //     que quepan dentro de maxPerDay
  while (naturalClusters.length > freeDayCount && freeDayCount > 0) {
    let bestMerge: { a: number; b: number; cost: number } | null = null;

    for (let a = 0; a < naturalClusters.length; a++) {
      for (let b = a + 1; b < naturalClusters.length; b++) {
        if (naturalClusters[a].length + naturalClusters[b].length > maxPerDay) continue;
        let minDist = Number.POSITIVE_INFINITY;
        for (const itemA of naturalClusters[a]) {
          const d = distanceToGroup(itemA, naturalClusters[b]).km;
          if (d < minDist) minDist = d;
        }
        const sizeSum = naturalClusters[a].length + naturalClusters[b].length;
        const cost = Number.isFinite(minDist) ? minDist : 500 + sizeSum * 10;
        if (!bestMerge || cost < bestMerge.cost) {
          bestMerge = { a, b, cost };
        }
      }
    }

    if (!bestMerge) {
      const smallestIdx = naturalClusters.reduce(
        (minIdx, g, idx, arr) => (g.length < arr[minIdx].length ? idx : minIdx),
        0,
      );
      const removed = naturalClusters.splice(smallestIdx, 1)[0];
      unassigned.unshift(...removed);
      break;
    }

    naturalClusters[bestMerge.a] = [
      ...naturalClusters[bestMerge.a],
      ...naturalClusters[bestMerge.b],
    ];
    naturalClusters.splice(bestMerge.b, 1);
  }

  // 5d. Si hay MENOS clusters que días libres, dividir los clusters más grandes para equilibrar la ventana
  while (naturalClusters.length < freeDayCount && naturalClusters.some((g) => g.length > 1)) {
    let splitIdx = -1;
    let maxLen = 1;
    for (let i = 0; i < naturalClusters.length; i++) {
      if (naturalClusters[i].length > maxLen) {
        maxLen = naturalClusters[i].length;
        splitIdx = i;
      }
    }
    if (splitIdx === -1) break;

    const group = naturalClusters[splitIdx];
    const { ordered } = optimizeDayRoute(group);
    const half = Math.ceil(ordered.length / 2);
    const firstHalf = ordered.slice(0, half);
    const secondHalf = ordered.slice(half);

    naturalClusters.splice(splitIdx, 1, firstHalf, secondHalf);
  }

  // 5e. Ordenar clusters por mayor prioridad (menor diasParaVencer primero) para asignar desde HOY en adelante
  naturalClusters.sort((gA, gB) => {
    const minA = Math.min(...gA.map((i) => i.diasParaVencer));
    const minB = Math.min(...gB.map((i) => i.diasParaVencer));
    if (minA !== minB) return minA - minB;
    const critA = gA.filter((i) => i.diasParaVencer <= 3).length;
    const critB = gB.filter((i) => i.diasParaVencer <= 3).length;
    if (critA !== critB) return critB - critA;
    return gB.length - gA.length;
  });

  // Asignar clusters a los días libres de la ventana móvil (HOY -> siguiente día hábil -> ...)
  for (let i = 0; i < freeActiveKeys.length && i < naturalClusters.length; i++) {
    buckets.get(freeActiveKeys[i])!.push(...naturalClusters[i]);
  }

  // 6. Si aún quedaron obras en unassigned y hay algún espacio residual
  while (unassigned.length > 0 && targetDayCount > 0) {
    const candidate = unassigned[0];
    let bestKey: string | null = null;
    let bestKm = Number.POSITIVE_INFINITY;

    for (const dayKey of orderedActiveKeys) {
      const bucket = buckets.get(dayKey)!;
      if (bucket.length >= maxPerDay) continue;
      if (bucket.length === 0) {
        bestKey = dayKey;
        bestKm = 0;
        break;
      }
      const prox = distanceToGroup(candidate, bucket);
      if (prox.km < bestKm) {
        bestKm = prox.km;
        bestKey = dayKey;
      }
    }

    if (bestKey === null) {
      let minLen = Number.POSITIVE_INFINITY;
      for (const dayKey of orderedActiveKeys) {
        const bucket = buckets.get(dayKey)!;
        if (bucket.length < maxPerDay && bucket.length < minLen) {
          minLen = bucket.length;
          bestKey = dayKey;
        }
      }
    }

    if (bestKey === null) break;
    buckets.get(bestKey)!.push(unassigned.shift()!);
  }

  void idealClusterSize;

  // 7. Construir DaySchedule final con ruta optimizada (Nearest Neighbor) y enlace Google Maps
  let totalScheduled = 0;
  let totalKm = 0;

  const days: DaySchedule[] = windowSlots.map((slot) => {
    const rawBucket = buckets.get(slot.dayKey) || [];
    const { ordered, totalKm: dayKm } = optimizeDayRoute(rawBucket);

    totalScheduled += ordered.length;
    totalKm += dayKm;

    return {
      dayIndex: slot.dayIndex,
      dayKey: slot.dayKey,
      dayName: slot.meta.dayName,
      shortName: slot.meta.shortName,
      dateDisplay: `${slot.date.getDate()} ${SHORT_MONTHS[slot.date.getMonth()]}`,
      color: slot.meta.color,
      isWeekend: slot.meta.isWeekend,
      isActiveForAuto: slot.isActiveForAuto,
      isToday: slot.isToday,
      isPast: slot.isPast,
      items: ordered,
      totalKm: dayKm,
      clusterLabel: buildClusterLabel(ordered),
      googleMapsUrl: buildGoogleMapsRouteUrl(ordered),
    };
  });

  const firstDate = windowDates[0];
  const lastDate = windowDates[windowDates.length - 1];
  const weekLabel = `${firstDate.getDate()} ${SHORT_MONTHS[firstDate.getMonth()]} – ${lastDate.getDate()} ${SHORT_MONTHS[lastDate.getMonth()]} ${lastDate.getFullYear()}`;

  return {
    weekStart: formatYmd(firstDate),
    weekEnd: formatYmd(lastDate),
    weekLabel,
    days,
    overflow: unassigned,
    totalPending: allCandidates.length,
    totalScheduled,
    totalKm: Number(totalKm.toFixed(1)),
  };
}

/**
 * Parsea coordenadas ingresadas manualmente como texto libre o enlace de Google Maps.
 * Soporta:
 * - "19.5142, -101.6091" / "19.5142 -101.6091" / "19.5142; -101.6091"
 * - Links de Google Maps con "@19.5142,-101.6091" o "query=19.5142,-101.6091" / "q=19.5142,-101.6091"
 * - Corrige automáticamente si vienen invertidas (lng, lat) para México.
 */
export function parseFreeformCoords(input: string): { lat: number; lng: number } | null {
  const raw = String(input || '').trim();
  if (!raw) return null;

  // 1. Intentar extraer desde URL de Google Maps (@lat,lng o query=lat,lng o q=lat,lng)
  const urlMatch = raw.match(/(?:@|[?&](?:q|query)=)\s*(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i);
  const pairMatch =
    urlMatch ||
    raw.match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]+\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);

  if (!pairMatch) return null;

  const first = Number(pairMatch[1]);
  const second = Number(pairMatch[2]);
  if (!Number.isFinite(first) || !Number.isFinite(second) || first === 0 || second === 0) {
    return null;
  }

  let lat = first;
  let lng = second;

  // Corrección automática si vienen invertidas (México: lat ~14..33, lng ~-119..-86)
  if (lat < -50 && lng > 10 && lng < 40) {
    lat = second;
    lng = first;
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }

  // Exigir al menos parte decimal o coordenadas válidas de México para no confundir folios numéricos
  if (!urlMatch && !raw.includes('.') && Math.abs(lat) > 35) {
    return null;
  }

  return { lat, lng };
}

/**
 * Busca obras pendientes de supervisar que queden de paso respecto a un punto GPS
 * o a una obra que el personal irá a construir.
 */
export function findNearbySupervisionObras(
  target: NearbyReferenceTarget,
  schedule: WeeklyScheduleResult,
  radiusKm: number,
): NearbySupervisionResult {
  const effectiveRadius = Math.max(1, radiusKm);

  // Mapa rápido para saber en qué día del calendario quedó programada cada obra pendiente
  const pendingWithDay: Array<{
    item: SupervisionObraItem;
    dayName: string | null;
    dayKey: string | null;
    dayIndex: DayOfWeekIndex | null;
  }> = [];

  for (const day of schedule.days) {
    for (const item of day.items) {
      pendingWithDay.push({
        item,
        dayName: `${day.shortName} ${day.dateDisplay}`,
        dayKey: day.dayKey,
        dayIndex: day.dayIndex,
      });
    }
  }
  for (const item of schedule.overflow) {
    pendingWithDay.push({
      item,
      dayName: 'Sin cupo',
      dayKey: null,
      dayIndex: null,
    });
  }

  const targetHasGps = target.lat !== null && target.lng !== null;
  const targetPob = normalizeText(target.obra?.poblacion);
  const targetMpio = normalizeText(target.obra?.municipio);
  const targetArea = normalizeText(target.obra?.area || target.obra?.nombreArea);

  const allMatches: NearbySupervisionMatch[] = [];

  for (const entry of pendingWithDay) {
    const { item } = entry;
    // Excluir la misma obra si el usuario buscó una que ya está en pendientes
    if (target.obra && item.obra.id === target.obra.id) continue;

    let distanceKm = Number.POSITIVE_INFINITY;
    let distanceSource: DistanceSource = null;

    if (targetHasGps && item.hasGps && item.lat !== null && item.lng !== null) {
      distanceKm = Number(haversineKm(target.lat as number, target.lng as number, item.lat, item.lng).toFixed(1));
      distanceSource = 'gps';
    } else if (target.obra) {
      const itemPob = normalizeText(item.obra.poblacion);
      const itemMpio = normalizeText(item.obra.municipio);
      const itemArea = normalizeText(item.obra.area || item.obra.nombreArea);

      if (targetPob && itemPob && targetPob === itemPob) {
        distanceKm = 2;
        distanceSource = 'poblacion';
      } else if (targetMpio && itemMpio && targetMpio === itemMpio) {
        distanceKm = 10;
        distanceSource = 'municipio';
      } else if (targetArea && itemArea && targetArea === itemArea) {
        distanceKm = 20;
        distanceSource = 'area';
      }
    }

    if (Number.isFinite(distanceKm)) {
      allMatches.push({
        item,
        distanceKm,
        distanceSource,
        scheduledDayName: entry.dayName,
        scheduledDayKey: entry.dayKey,
        scheduledDayIndex: entry.dayIndex,
      });
    }
  }

  allMatches.sort((a, b) => {
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return b.item.diasSinSupervisar - a.item.diasSinSupervisar;
  });

  const withinRadius = allMatches.filter((m) => m.distanceKm <= effectiveRadius);
  const closestOutside = allMatches.find((m) => m.distanceKm > effectiveRadius) || null;

  // Construir ruta de Google Maps saliendo desde el punto/obra de construcción pasando por las obras cercanas con GPS
  let googleMapsRouteUrl: string | null = null;
  const gpsNearby = withinRadius.filter(
    (m) => m.item.hasGps && m.item.lat !== null && m.item.lng !== null,
  );

  if (targetHasGps && gpsNearby.length > 0) {
    // Ordenar paradas desde el punto de referencia con Nearest Neighbor
    const remaining = [...gpsNearby];
    const orderedStops: Array<{ lat: number; lng: number }> = [];
    let curLat = target.lat as number;
    let curLng = target.lng as number;

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = haversineKm(curLat, curLng, remaining[0].item.lat as number, remaining[0].item.lng as number);
      for (let i = 1; i < remaining.length; i++) {
        const d = haversineKm(curLat, curLng, remaining[i].item.lat as number, remaining[i].item.lng as number);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = remaining.splice(bestIdx, 1)[0];
      curLat = next.item.lat as number;
      curLng = next.item.lng as number;
      orderedStops.push({ lat: curLat, lng: curLng });
    }

    const destination = orderedStops[orderedStops.length - 1];
    const waypoints = orderedStops
      .slice(0, -1)
      .map((s) => `${s.lat},${s.lng}`)
      .join('|');
    const origin = `${target.lat},${target.lng}`;
    googleMapsRouteUrl =
      waypoints.length > 0
        ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${destination.lat},${destination.lng}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`
        : `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${destination.lat},${destination.lng}&travelmode=driving`;
  } else if (gpsNearby.length > 0) {
    googleMapsRouteUrl = buildGoogleMapsRouteUrl(gpsNearby.map((m) => m.item));
  }

  return {
    target,
    radiusKm: effectiveRadius,
    withinRadius,
    closestOutside,
    googleMapsRouteUrl,
  };
}
