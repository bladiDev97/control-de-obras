import { useCallback, useEffect, useMemo, useState } from 'react';
import { obrasService } from '../../obras/services/obras.service';
import { Obra } from '../../obras/types/obra.types';
import { useAuth } from '../../auth/context/AuthContext';
import {
  buildWeeklySupervisionSchedule,
  DEFAULT_SUPERVISION_CONFIG,
  formatYmd,
  getMondayOfWeek,
} from '../services/supervisionAlgorithm';
import {
  DayOfWeekIndex,
  SupervisionConfig,
  WeeklyScheduleResult,
} from '../types/supervision.types';

const CONFIG_STORAGE_PREFIX = 'supervision_config_v2_';
const OVERRIDES_STORAGE_PREFIX = 'supervision_overrides_v1_';

function loadStoredConfig(zonaKey: string): SupervisionConfig {
  try {
    const raw = localStorage.getItem(`${CONFIG_STORAGE_PREFIX}${zonaKey}`);
    if (!raw) return DEFAULT_SUPERVISION_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SupervisionConfig>;
    const validDays = Array.isArray(parsed.activeDays)
      ? parsed.activeDays.filter(
          (d): d is DayOfWeekIndex => typeof d === 'number' && d >= 0 && d <= 6,
        )
      : DEFAULT_SUPERVISION_CONFIG.activeDays;

    return {
      activeDays: validDays.length > 0 ? validDays : DEFAULT_SUPERVISION_CONFIG.activeDays,
      radiusKm:
        typeof parsed.radiusKm === 'number' && parsed.radiusKm >= 5 && parsed.radiusKm <= 80
          ? parsed.radiusKm
          : DEFAULT_SUPERVISION_CONFIG.radiusKm,
      maxPerDay:
        typeof parsed.maxPerDay === 'number' && parsed.maxPerDay >= 1 && parsed.maxPerDay <= 12
          ? parsed.maxPerDay
          : DEFAULT_SUPERVISION_CONFIG.maxPerDay,
    };
  } catch {
    return DEFAULT_SUPERVISION_CONFIG;
  }
}

function loadStoredOverrides(
  zonaKey: string,
  weekStart: string,
): Record<string, DayOfWeekIndex> {
  try {
    const raw = localStorage.getItem(`${OVERRIDES_STORAGE_PREFIX}${zonaKey}_${weekStart}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, DayOfWeekIndex> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && val >= 0 && val <= 6) {
        clean[id] = val as DayOfWeekIndex;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function useSupervisionSchedule() {
  const { activeZonaId } = useAuth();
  const zonaKey = activeZonaId || 'default';

  const [obras, setObras] = useState<Obra[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState<number>(0);

  const [config, setConfig] = useState<SupervisionConfig>(() => loadStoredConfig(zonaKey));

  const currentWeekStart = useMemo(
    () => formatYmd(getMondayOfWeek(new Date(), weekOffset)),
    [weekOffset],
  );

  const [manualOverrides, setManualOverrides] = useState<Record<string, DayOfWeekIndex>>(() =>
    loadStoredOverrides(zonaKey, currentWeekStart),
  );

  // Recargar configuración y overrides al cambiar de zona o semana (cada lunes se refresca automáticamente)
  useEffect(() => {
    setConfig(loadStoredConfig(zonaKey));
  }, [zonaKey]);

  useEffect(() => {
    setManualOverrides(loadStoredOverrides(zonaKey, currentWeekStart));
  }, [zonaKey, currentWeekStart]);

  // Persistir configuración por zona
  useEffect(() => {
    try {
      localStorage.setItem(`${CONFIG_STORAGE_PREFIX}${zonaKey}`, JSON.stringify(config));
    } catch {
      // Ignorar si storage está lleno
    }
  }, [zonaKey, config]);

  // Persistir ajustes manuales solo para la semana activa
  useEffect(() => {
    try {
      const storageKey = `${OVERRIDES_STORAGE_PREFIX}${zonaKey}_${currentWeekStart}`;
      if (Object.keys(manualOverrides).length === 0) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, JSON.stringify(manualOverrides));
      }
    } catch {
      // Ignorar si storage está lleno
    }
  }, [zonaKey, currentWeekStart, manualOverrides]);

  const fetchObras = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await obrasService.getAll();
      setObras(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudieron cargar las obras pendientes.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchObras();
  }, [fetchObras, zonaKey]);

  const schedule: WeeklyScheduleResult = useMemo(
    () => buildWeeklySupervisionSchedule(obras, config, weekOffset, manualOverrides),
    [obras, config, weekOffset, manualOverrides],
  );

  const toggleActiveDay = useCallback((dayIndex: DayOfWeekIndex) => {
    setConfig((prev) => {
      const exists = prev.activeDays.includes(dayIndex);
      if (exists && prev.activeDays.length <= 1) {
        return prev; // Mantener al menos 1 día activo
      }
      const nextDays = exists
        ? prev.activeDays.filter((d) => d !== dayIndex)
        : ([...prev.activeDays, dayIndex].sort((a, b) => a - b) as DayOfWeekIndex[]);
      return { ...prev, activeDays: nextDays };
    });
  }, []);

  const setIncludeWeekend = useCallback((include: boolean) => {
    setConfig((prev) => {
      const withoutWeekend = prev.activeDays.filter((d) => d !== 5 && d !== 6);
      const baseDays: DayOfWeekIndex[] =
        withoutWeekend.length > 0 ? withoutWeekend : [0, 1, 2, 3, 4];
      const nextDays: DayOfWeekIndex[] = include
        ? ([...baseDays, 5, 6].sort((a, b) => a - b) as DayOfWeekIndex[])
        : baseDays;
      return { ...prev, activeDays: nextDays };
    });

    if (!include) {
      setManualOverrides((prev) => {
        const next: Record<string, DayOfWeekIndex> = {};
        for (const [id, dayIdx] of Object.entries(prev)) {
          if (dayIdx !== 5 && dayIdx !== 6) {
            next[id] = dayIdx;
          }
        }
        return next;
      });
    }
  }, []);

  const setRadiusKm = useCallback((radiusKm: number) => {
    setConfig((prev) => ({ ...prev, radiusKm }));
  }, []);

  const setMaxPerDay = useCallback((maxPerDay: number) => {
    setConfig((prev) => ({ ...prev, maxPerDay }));
  }, []);

  const moveObraToDay = useCallback((obraId: string, dayIndex: DayOfWeekIndex) => {
    setManualOverrides((prev) => ({
      ...prev,
      [obraId]: dayIndex,
    }));
  }, []);

  const resetWeekOverrides = useCallback(() => {
    setManualOverrides({});
  }, []);

  const markAsSupervised = useCallback(
    async (obra: Obra, fechaSupervision: string): Promise<boolean> => {
      const targetId = obra.solicitudPo || obra.id;
      setSavingId(obra.id);
      try {
        await obrasService.update({
          solicitudPo: targetId,
          fechaSupervision,
        });

        // Actualizar estado local inmediatamente para que desaparezca del calendario
        setObras((prev) =>
          prev.map((item) =>
            item.id === obra.id || item.solicitudPo === targetId
              ? { ...item, fechaSupervision }
              : item,
          ),
        );

        // Limpiar override manual si existía
        setManualOverrides((prev) => {
          if (!(obra.id in prev)) return prev;
          const next = { ...prev };
          delete next[obra.id];
          return next;
        });

        return true;
      } catch (err) {
        console.error('Error al marcar obra como supervisada:', err);
        return false;
      } finally {
        setSavingId(null);
      }
    },
    [],
  );

  const goToPrevWeek = useCallback(() => setWeekOffset((w) => w - 1), []);
  const goToCurrentWeek = useCallback(() => setWeekOffset(0), []);
  const goToNextWeek = useCallback(() => setWeekOffset((w) => w + 1), []);

  const hasManualOverrides = Object.keys(manualOverrides).length > 0;

  return {
    allObras: obras,
    schedule,
    loading,
    error,
    savingId,
    config,
    weekOffset,
    hasManualOverrides,
    goToPrevWeek,
    goToCurrentWeek,
    goToNextWeek,
    toggleActiveDay,
    setIncludeWeekend,
    setRadiusKm,
    setMaxPerDay,
    moveObraToDay,
    resetWeekOverrides,
    markAsSupervised,
    refresh: fetchObras,
  };
}
