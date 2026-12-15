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
export function calculateDiasSinSupervisar(obra: Obra, today: Date): number {
  const campoDate = parseLocalDate(obra.fechaTerminoCampo);
  if (!campoDate) return 0;
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.floor((todayMidnight.getTime() - campoDate.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

function getUrgencyLevel(diasSinSupervisar: number): UrgencyLevel {
  if (diasSinSupervisar >= 15) return 'CRITICA';
  if (diasSinSupervisar >= 7) return 'ALTA';
  return 'NORMAL';
}

function comparePriority(a: SupervisionObraItem, b: SupervisionObraItem): number {
  // Primero las que llevan MÁS días terminadas en campo sin supervisar
  if (a.diasSinSupervisar !== b.diasSinSupervisar) {
    return b.diasSinSupervisar - a.diasSinSupervisar;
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
 * Construye el calendario semanal de supervisión (Lunes a Domingo):
 * - Incluye ÚNICAMENTE obras CON fechaTerminoCampo y SIN fechaSupervision (excluyendo CANCELADA y CAPITALIZADA).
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

  // 2. Enriquecer con coordenadas, días desde término en campo y urgencia
  const allCandidates: SupervisionObraItem[] = eligibleObras
    .map((obra) => {
      const coords = parseValidCoords(obra);
      const diasSinSupervisar = calculateDiasSinSupervisar(obra, referenceDate);

      return {
        obra,
        lat: coords.lat,
        lng: coords.lng,
        hasGps: coords.hasGps,
        diasSinSupervisar,
        urgency: getUrgencyLevel(diasSinSupervisar),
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

  // 5. Clustering natural primero (Haversine GPS + respaldo población/municipio/área)
  //    y luego reparto equilibrado entre TODOS los días activos (5 días Lun-Vie o 7 días con fin de semana).
  const targetDayCount = orderedActiveDays.length;
  const manualDays = orderedActiveDays.filter((d) => buckets.get(d)!.length > 0);
  const freeActiveDays = orderedActiveDays.filter((d) => buckets.get(d)!.length === 0);

  // 5a. Completar primero días que ya tienen obras movidas manualmente si hay vecinas dentro del radio
  for (const dayIdx of manualDays) {
    const bucket = buckets.get(dayIdx)!;
    while (bucket.length < maxPerDay && unassigned.length > 0) {
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;
      for (let i = 0; i < unassigned.length; i++) {
        const prox = distanceToGroup(unassigned[i], bucket);
        if (prox.km <= radiusKm) {
          const bonus = unassigned[i].urgency === 'CRITICA' ? -2 : 0;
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
  const freeDayCount = freeActiveDays.length;
  const maxFreeCapacity = freeDayCount * maxPerDay;
  const poolForFreeDays = unassigned.splice(0, maxFreeCapacity);
  const naturalClusters: SupervisionObraItem[][] = [];

  // Tope natural por cluster: si hay más días libres que clusters esperados, evitar clusters sobredimensionados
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
          const urgencyBonus = candidate.urgency === 'CRITICA' ? -2 : candidate.urgency === 'ALTA' ? -0.8 : 0;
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
        // Calcular distancia mínima entre clusters
        let minDist = Number.POSITIVE_INFINITY;
        for (const itemA of naturalClusters[a]) {
          const d = distanceToGroup(itemA, naturalClusters[b]).km;
          if (d < minDist) minDist = d;
        }
        // Si ninguno tiene distancia finita (sin GPS), preferir juntar los dos grupos más pequeños
        const sizeSum = naturalClusters[a].length + naturalClusters[b].length;
        const cost = Number.isFinite(minDist) ? minDist : 500 + sizeSum * 10;
        if (!bestMerge || cost < bestMerge.cost) {
          bestMerge = { a, b, cost };
        }
      }
    }

    if (!bestMerge) {
      // Si no se puede fusionar respetando maxPerDay, mover elementos sobrantes al final para overflow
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

  // 5d. Si hay MENOS clusters que días libres (ej. al activar Fin de semana = 7 días),
  //     dividir los clusters más grandes por cercanía interna para repartir las obras en TODOS los días activos
  while (naturalClusters.length < freeDayCount && naturalClusters.some((g) => g.length > 1)) {
    // Elegir el cluster más grande (desempatando por mayor dispersión interna)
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

  // 5e. Ordenar clusters por mayor rezago en campo para asignar primero a Lunes -> Martes -> ...
  naturalClusters.sort((gA, gB) => {
    const maxA = Math.max(...gA.map((i) => i.diasSinSupervisar));
    const maxB = Math.max(...gB.map((i) => i.diasSinSupervisar));
    if (maxA !== maxB) return maxB - maxA;
    return gB.length - gA.length;
  });

  // Asignar clusters a los días libres
  for (let i = 0; i < freeActiveDays.length && i < naturalClusters.length; i++) {
    buckets.get(freeActiveDays[i])!.push(...naturalClusters[i]);
  }

  // 6. Si aún quedaron obras en unassigned y hay algún espacio residual (en días manuales o libres < idealClusterSize/maxPerDay)
  while (unassigned.length > 0 && targetDayCount > 0) {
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
      let minLen = Number.POSITIVE_INFINITY;
      for (const dayIdx of orderedActiveDays) {
        const bucket = buckets.get(dayIdx)!;
        if (bucket.length < maxPerDay && bucket.length < minLen) {
          minLen = bucket.length;
          bestDay = dayIdx;
        }
      }
    }

    if (bestDay === null) break;
    buckets.get(bestDay)!.push(unassigned.shift()!);
  }

  void idealClusterSize;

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
