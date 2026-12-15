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
  hasTerminoCampo: boolean;
  /** Días transcurridos desde fechaTerminoCampo sin supervisar (null si aún está en proceso) */
  diasSinSupervisar: number | null;
  diasParaVencerse: number;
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
  items: SupervisionObraItem[];
  totalKm: number;
  clusterLabel: string;
  googleMapsUrl: string | null;
}

export interface SupervisionConfig {
  activeDays: DayOfWeekIndex[];
  radiusKm: number;
  maxPerDay: number;
  includeEnProceso: boolean;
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
