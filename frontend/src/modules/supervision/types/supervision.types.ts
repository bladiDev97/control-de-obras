import { Obra } from '../../obras/types/obra.types';

/** 0 = Lunes, 1 = Martes, 2 = Miércoles, 3 = Jueves, 4 = Viernes, 5 = Sábado, 6 = Domingo */
export type DayOfWeekIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type UrgencyLevel = 'CRITICA' | 'ALTA' | 'NORMAL';

export type DistanceSource = 'gps' | 'poblacion' | 'municipio' | 'area' | null;

export interface SupervisionObraItem {
  obra: Obra;
  lat: number | null;
  lng: number | null;
  hasGps: boolean;
  /** Días naturales transcurridos desde fechaTerminoCampo sin supervisar */
  diasSinSupervisar: number;
  /** Días naturales restantes para vencer el límite de 18 días desde fechaTerminoCampo (negativo = vencida) */
  diasParaVencer: number;
  /** Fecha límite (YYYY-MM-DD) = fechaTerminoCampo + 18 días naturales */
  fechaLimiteSupervision: string | null;
  urgency: UrgencyLevel;
  stopOrder: number;
  distanceFromPrevKm: number | null;
  distanceSource: DistanceSource;
  isManualOverride: boolean;
}

export interface DaySchedule {
  dayIndex: DayOfWeekIndex;
  dayKey: string; // YYYY-MM-DD
  dayName: string;
  shortName: string;
  dateDisplay: string; // e.g. "14 Dic"
  color: string;
  isWeekend: boolean;
  isActiveForAuto: boolean;
  isToday: boolean;
  /** True si el día ya pasó respecto a la fecha actual (las obras se recorren a hoy en adelante) */
  isPast: boolean;
  items: SupervisionObraItem[];
  totalKm: number;
  clusterLabel: string;
  googleMapsUrl: string | null;
}

export interface SupervisionConfig {
  activeDays: DayOfWeekIndex[];
  radiusKm: number;
  maxPerDay: number;
}

export interface WeeklyScheduleResult {
  weekStart: string; // YYYY-MM-DD (Lunes)
  weekEnd: string;   // YYYY-MM-DD (Domingo)
  weekLabel: string;
  days: DaySchedule[];
  overflow: SupervisionObraItem[];
  totalPending: number;
  totalScheduled: number;
  totalKm: number;
}

export interface NearbyReferenceTarget {
  mode: 'obra' | 'coords';
  label: string;
  subtitle?: string;
  lat: number | null;
  lng: number | null;
  obra?: Obra;
}

export interface NearbySupervisionMatch {
  item: SupervisionObraItem;
  distanceKm: number;
  distanceSource: DistanceSource;
  scheduledDayName: string | null;
  scheduledDayKey: string | null;
  scheduledDayIndex: DayOfWeekIndex | null;
}

export interface NearbySupervisionResult {
  target: NearbyReferenceTarget;
  radiusKm: number;
  withinRadius: NearbySupervisionMatch[];
  closestOutside: NearbySupervisionMatch | null;
  googleMapsRouteUrl: string | null;
}
