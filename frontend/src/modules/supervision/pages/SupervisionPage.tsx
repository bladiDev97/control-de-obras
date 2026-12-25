import React, { useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Popover,
  Select,
  Slider,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ViewWeekIcon from '@mui/icons-material/ViewWeek';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import TodayIcon from '@mui/icons-material/Today';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import RefreshIcon from '@mui/icons-material/Refresh';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import DirectionsIcon from '@mui/icons-material/Directions';
import TuneIcon from '@mui/icons-material/Tune';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import CloseIcon from '@mui/icons-material/Close';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import PlaceIcon from '@mui/icons-material/Place';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import WeekendIcon from '@mui/icons-material/Weekend';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import NearMeIcon from '@mui/icons-material/NearMe';
import SearchIcon from '@mui/icons-material/Search';
import { useSupervisionSchedule } from '../hooks/useSupervisionSchedule';
import {
  DAY_META,
  findNearbySupervisionObras,
  formatYmd,
  parseFreeformCoords,
  parseLocalDate,
  parseValidCoords,
} from '../services/supervisionAlgorithm';
import { Obra } from '../../obras/types/obra.types';
import {
  DayOfWeekIndex,
  DaySchedule,
  DistanceSource,
  NearbyReferenceTarget,
  SupervisionObraItem,
} from '../types/supervision.types';

type CalendarViewMode = 'week' | 'agenda';

const SHORT_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function formatShortDate(raw?: string): string {
  const parsed = parseLocalDate(raw);
  if (!parsed) return raw || '-';
  return `${parsed.getDate()} ${SHORT_MONTHS[parsed.getMonth()]}`;
}

function getUrgencyStyle(days: number): { label: string; bg: string; color: string; dot: string } {
  if (days >= 15) {
    return { label: `${days}d`, bg: '#fef2f2', color: '#dc2626', dot: '#dc2626' };
  }
  if (days >= 7) {
    return { label: `${days}d`, bg: '#fffbeb', color: '#d97706', dot: '#f59e0b' };
  }
  return {
    label: days === 0 ? 'Hoy' : `${days}d`,
    bg: '#ecfdf5',
    color: '#059669',
    dot: '#10b981',
  };
}

function formatProximityChip(item: SupervisionObraItem): string {
  if (item.stopOrder === 1) return 'Inicio';
  if (item.distanceSource === 'gps' && item.distanceFromPrevKm !== null) {
    return `+${item.distanceFromPrevKm} km`;
  }
  if (item.distanceSource === 'poblacion') return 'Misma pob.';
  if (item.distanceSource === 'municipio') return 'Mismo mpio.';
  if (item.distanceSource === 'area') return 'Misma área';
  return 'Sin GPS';
}

export default function SupervisionPage() {
  const {
    allObras,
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
    refresh,
  } = useSupervisionSchedule();

  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [agendaDayFilter, setAgendaDayFilter] = useState<DayOfWeekIndex | 'ALL'>('ALL');
  const [settingsAnchor, setSettingsAnchor] = useState<HTMLElement | null>(null);

  // Drag & Drop state
  const [draggingObraId, setDraggingObraId] = useState<string | null>(null);
  const [dragOverDay, setDragOverDay] = useState<DayOfWeekIndex | null>(null);

  // Drawer de detalle de obra
  const [detailTarget, setDetailTarget] = useState<{
    item: SupervisionObraItem;
    dayIndex: DayOfWeekIndex | null;
    dayKey: string;
  } | null>(null);

  // Modal rápido para marcar supervisada
  const [supervisingTarget, setSupervisingTarget] = useState<{
    item: SupervisionObraItem;
    suggestedDate: string;
  } | null>(null);
  const [supervisionDate, setSupervisionDate] = useState<string>(() => formatYmd(new Date()));

  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info';
  }>({ open: false, message: '', severity: 'success' });

  // Estado del buscador de obras "de paso" (por obra o coordenadas manuales)
  const [nearbyInputText, setNearbyInputText] = useState<string>('');
  const [nearbySelectedObra, setNearbySelectedObra] = useState<Obra | null>(null);
  const [nearbyTarget, setNearbyTarget] = useState<NearbyReferenceTarget | null>(null);
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number>(15);

  const searchableObras = useMemo(() => {
    return (allObras || [])
      .filter((o) => o.estatus !== 'CANCELADA')
      .sort((a, b) => {
        const aActive = a.estatus === 'ASIGNADA' || a.estatus === 'PENDIENTE' ? 0 : 1;
        const bActive = b.estatus === 'ASIGNADA' || b.estatus === 'PENDIENTE' ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        return (b.obra || b.solicitudPo || '').localeCompare(a.obra || a.solicitudPo || '');
      });
  }, [allObras]);

  const nearbyResult = useMemo(() => {
    if (!nearbyTarget) return null;
    return findNearbySupervisionObras(nearbyTarget, schedule, nearbyRadiusKm);
  }, [nearbyTarget, schedule, nearbyRadiusKm]);

  const nearbyDistanceMap = useMemo(() => {
    const map = new Map<string, { km: number; source: DistanceSource }>();
    if (!nearbyResult) return map;
    for (const match of nearbyResult.withinRadius) {
      map.set(match.item.obra.id, { km: match.distanceKm, source: match.distanceSource });
    }
    return map;
  }, [nearbyResult]);

  const buildTargetFromObra = (obra: Obra): NearbyReferenceTarget => {
    const coords = parseValidCoords(obra);
    const idLabel = [obra.at, obra.obra].filter(Boolean).join(' · ') || obra.solicitudPo;
    const loc = [obra.municipio, obra.poblacion].filter(Boolean).join(' · ');
    return {
      mode: 'obra',
      label: idLabel,
      subtitle: loc || obra.rd || obra.solicitudPo,
      lat: coords.lat,
      lng: coords.lng,
      obra,
    };
  };

  const handleApplyNearbySearch = (overrideText?: string, overrideObra?: Obra | null) => {
    if (overrideObra) {
      setNearbySelectedObra(overrideObra);
      setNearbyTarget(buildTargetFromObra(overrideObra));
      return;
    }

    const text = (overrideText !== undefined ? overrideText : nearbyInputText).trim();
    if (!text) {
      setNearbyTarget(null);
      setNearbySelectedObra(null);
      return;
    }

    // 1. Intentar interpretar como coordenadas (lat, lng o URL de Google Maps)
    const parsedCoords = parseFreeformCoords(text);
    if (parsedCoords) {
      setNearbySelectedObra(null);
      setNearbyTarget({
        mode: 'coords',
        label: `${parsedCoords.lat.toFixed(5)}, ${parsedCoords.lng.toFixed(5)}`,
        subtitle: 'Punto manual / Coordenadas GPS',
        lat: parsedCoords.lat,
        lng: parsedCoords.lng,
      });
      return;
    }

    // 2. Intentar coincidir con una obra existente por AT, Obra, Solicitud/PO o Población
    const needle = text.toUpperCase();
    const matchedObra = searchableObras.find((o) => {
      const fields = [o.at, o.obra, o.solicitudPo, o.rd, o.poblacion, o.municipio]
        .filter(Boolean)
        .join(' ')
        .toUpperCase();
      return fields.includes(needle);
    });

    if (matchedObra) {
      setNearbySelectedObra(matchedObra);
      setNearbyTarget(buildTargetFromObra(matchedObra));
      return;
    }

    setSnackbar({
      open: true,
      message: 'Ingresa coordenadas válidas (ej. 19.5142, -101.6091) o selecciona una obra de la lista.',
      severity: 'info',
    });
  };

  const handleClearNearby = () => {
    setNearbyInputText('');
    setNearbySelectedObra(null);
    setNearbyTarget(null);
  };

  // Mantener actualizado el item del Drawer si se mueve de día
  const activeDetail = useMemo(() => {
    if (!detailTarget) return null;
    for (const day of schedule.days) {
      const found = day.items.find((i) => i.obra.id === detailTarget.item.obra.id);
      if (found) {
        return { item: found, dayIndex: day.dayIndex, dayKey: day.dayKey, dayColor: day.color };
      }
    }
    const overflowFound = schedule.overflow.find((i) => i.obra.id === detailTarget.item.obra.id);
    if (overflowFound) {
      return {
        item: overflowFound,
        dayIndex: null as DayOfWeekIndex | null,
        dayKey: formatYmd(new Date()),
        dayColor: '#d97706',
      };
    }
    return null;
  }, [detailTarget, schedule]);

  // Mostrar fin de semana si está activado en los días activos o si tiene alguna obra asignada manualmente
  const hasWeekendItems = useMemo(
    () => schedule.days.some((d) => d.isWeekend && d.items.length > 0),
    [schedule.days],
  );
  const showWeekend = useMemo(
    () => config.activeDays.includes(5) || config.activeDays.includes(6) || hasWeekendItems,
    [config.activeDays, hasWeekendItems],
  );

  const displayedDays = useMemo(
    () => (showWeekend ? schedule.days : schedule.days.filter((d) => !d.isWeekend)),
    [schedule.days, showWeekend],
  );

  const handleToggleWeekend = () => {
    setIncludeWeekend(!showWeekend);
  };

  const handleOpenSuperviseModal = (
    e: React.MouseEvent | null,
    item: SupervisionObraItem,
    suggestedDayKey?: string,
  ) => {
    if (e) e.stopPropagation();
    const targetDate = suggestedDayKey || formatYmd(new Date());
    setSupervisingTarget({ item, suggestedDate: targetDate });
    setSupervisionDate(targetDate);
  };

  const handleConfirmSupervision = async () => {
    if (!supervisingTarget || !supervisionDate) return;
    const { item } = supervisingTarget;
    const ok = await markAsSupervised(item.obra, supervisionDate);
    if (ok) {
      setSnackbar({
        open: true,
        message: `Supervisión guardada (${supervisionDate}) para ${item.obra.at || item.obra.solicitudPo}.`,
        severity: 'success',
      });
      setSupervisingTarget(null);
      if (detailTarget?.item.obra.id === item.obra.id) {
        setDetailTarget(null);
      }
    } else {
      setSnackbar({
        open: true,
        message: 'No se pudo guardar la fecha de supervisión. Intenta de nuevo.',
        severity: 'error',
      });
    }
  };

  const handleDragStart = (e: React.DragEvent, obraId: string) => {
    setDraggingObraId(obraId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', obraId);
  };

  const handleDragOverDay = (e: React.DragEvent, dayIndex: DayOfWeekIndex) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverDay !== dayIndex) {
      setDragOverDay(dayIndex);
    }
  };

  const handleDropOnDay = (e: React.DragEvent, dayIndex: DayOfWeekIndex) => {
    e.preventDefault();
    const obraId = e.dataTransfer.getData('text/plain') || draggingObraId;
    setDragOverDay(null);
    setDraggingObraId(null);
    if (!obraId) return;
    moveObraToDay(obraId, dayIndex);
    const targetMeta = DAY_META.find((d) => d.dayIndex === dayIndex);
    setSnackbar({
      open: true,
      message: `Obra movida a ${targetMeta?.dayName || 'día seleccionado'}. Ruta recalculada.`,
      severity: 'info',
    });
  };

  const handleDragEnd = () => {
    setDraggingObraId(null);
    setDragOverDay(null);
  };

  const handleResetOverrides = () => {
    resetWeekOverrides();
    setSnackbar({
      open: true,
      message: 'Semana re-optimizada por cercanía geográfica.',
      severity: 'info',
    });
  };

  const renderCompactCard = (day: DaySchedule, item: SupervisionObraItem) => {
    const urg = getUrgencyStyle(item.diasSinSupervisar);
    const prox = formatProximityChip(item);
    const isSaving = savingId === item.obra.id;
    const isDragging = draggingObraId === item.obra.id;
    const nearbyHit = nearbyDistanceMap.get(item.obra.id);
    const locationStr =
      [item.obra.municipio, item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación';

    return (
      <Box
        key={item.obra.id}
        draggable
        onDragStart={(e) => handleDragStart(e, item.obra.id)}
        onDragEnd={handleDragEnd}
        onClick={() =>
          setDetailTarget({ item, dayIndex: day.dayIndex, dayKey: day.dayKey })
        }
        sx={{
          p: showWeekend ? 0.85 : 1.15,
          borderRadius: 2,
          bgcolor: nearbyHit ? '#f0fdf4' : '#ffffff',
          border: nearbyHit ? '1.5px solid #10b981' : '1px solid #e2e8f0',
          borderLeft: `3.5px solid ${nearbyHit ? '#059669' : day.color}`,
          boxShadow: nearbyHit ? '0 0 0 2px rgba(16, 185, 129, 0.14)' : 'none',
          cursor: 'grab',
          minWidth: 0,
          opacity: isDragging ? 0.45 : 1,
          transition: 'all 0.16s ease',
          '&:hover': {
            borderColor: nearbyHit ? '#059669' : day.color,
            boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
            transform: 'translateY(-1px)',
          },
          '&:active': { cursor: 'grabbing' },
        }}
      >
        {nearbyHit && (
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.35,
              px: 0.65,
              py: 0.15,
              mb: 0.55,
              borderRadius: 1,
              bgcolor: '#059669',
              color: '#ffffff',
              fontSize: '0.62rem',
              fontWeight: 800,
            }}
          >
            <NearMeIcon sx={{ fontSize: 11 }} />
            De paso · {nearbyHit.source === 'gps' ? `${nearbyHit.km} km` : nearbyHit.source === 'poblacion' ? 'Misma pob.' : nearbyHit.source === 'municipio' ? 'Mismo mpio.' : 'Misma área'}
          </Box>
        )}
        {/* Fila 1: Parada + AT/Obra + Días en campo */}
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={0.4}>
          <Stack direction="row" alignItems="center" spacing={0.45} sx={{ minWidth: 0 }}>
            {!showWeekend && (
              <DragIndicatorIcon sx={{ fontSize: 13, color: '#cbd5e1', ml: -0.4, flexShrink: 0 }} />
            )}
            <Box
              sx={{
                width: showWeekend ? 17 : 19,
                height: showWeekend ? 17 : 19,
                borderRadius: '50%',
                bgcolor: day.color,
                color: '#ffffff',
                fontSize: showWeekend ? '0.62rem' : '0.67rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {item.stopOrder}
            </Box>
            <Typography
              variant="body2"
              noWrap
              title={`${item.obra.at || ''} ${item.obra.obra || ''}`}
              sx={{
                fontWeight: 800,
                color: '#0f172a',
                fontSize: showWeekend ? '0.73rem' : '0.8rem',
                lineHeight: 1.2,
              }}
            >
              {item.obra.at || item.obra.obra || item.obra.solicitudPo}
              {item.obra.at && item.obra.obra ? ` · ${item.obra.obra}` : ''}
            </Typography>
          </Stack>

          <Tooltip title={`${item.diasSinSupervisar} días desde término en campo (${item.obra.fechaTerminoCampo})`}>
            <Box
              sx={{
                px: showWeekend ? 0.5 : 0.7,
                py: 0.15,
                borderRadius: 1,
                bgcolor: urg.bg,
                color: urg.color,
                fontSize: showWeekend ? '0.62rem' : '0.66rem',
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              {urg.label}
            </Box>
          </Tooltip>
        </Stack>

        {/* Fila 2: Municipio / Población */}
        <Typography
          variant="caption"
          noWrap
          title={locationStr}
          sx={{
            display: 'block',
            color: '#475569',
            fontWeight: 600,
            fontSize: showWeekend ? '0.67rem' : '0.72rem',
            mt: 0.5,
          }}
        >
          {locationStr}
        </Typography>

        {/* Fila 3: Proximidad + Fecha campo + Acción rápida Supervisada */}
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          spacing={0.4}
          sx={{ mt: 0.65, pt: 0.55, borderTop: '1px dashed #f1f5f9' }}
        >
          <Stack direction="row" spacing={0.4} alignItems="center" sx={{ minWidth: 0, overflow: 'hidden' }}>
            <Box
              sx={{
                px: 0.55,
                py: 0.15,
                borderRadius: 1,
                bgcolor: item.stopOrder === 1 ? '#eff6ff' : '#f0fdf4',
                color: item.stopOrder === 1 ? '#1d4ed8' : '#15803d',
                fontSize: showWeekend ? '0.6rem' : '0.64rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              {prox}
            </Box>
            <Typography variant="caption" noWrap sx={{ color: '#94a3b8', fontSize: showWeekend ? '0.62rem' : '0.66rem' }}>
              {formatShortDate(item.obra.fechaTerminoCampo)}
            </Typography>
          </Stack>

          <Tooltip title="Marcar como supervisada">
            <span>
              <IconButton
                size="small"
                disabled={isSaving}
                onClick={(e) => handleOpenSuperviseModal(e, item, day.dayKey)}
                sx={{
                  p: 0.35,
                  color: '#008E60',
                  bgcolor: '#ecfdf5',
                  '&:hover': { bgcolor: '#008E60', color: '#ffffff' },
                }}
              >
                {isSaving ? (
                  <CircularProgress size={14} color="inherit" />
                ) : (
                  <CheckCircleOutlineIcon sx={{ fontSize: 16 }} />
                )}
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
      </Box>
    );
  };

  const renderWeekColumn = (day: DaySchedule) => {
    const isDropTarget = dragOverDay === day.dayIndex;
    const isCollapsedWeekend = day.isWeekend && !day.isActiveForAuto && day.items.length === 0;
    const dateNumber = day.dateDisplay.split(' ')[0];
    const dateMonth = day.dateDisplay.split(' ')[1] || '';

    return (
      <Box
        key={day.dayKey}
        onDragOver={(e) => handleDragOverDay(e, day.dayIndex)}
        onDragLeave={() => {
          if (dragOverDay === day.dayIndex) setDragOverDay(null);
        }}
        onDrop={(e) => handleDropOnDay(e, day.dayIndex)}
        sx={{
          borderRadius: 2.5,
          border: isDropTarget
            ? `2px dashed ${day.color}`
            : day.isToday
              ? `2px solid ${day.color}`
              : '1px solid #e2e8f0',
          bgcolor: isDropTarget
            ? `${day.color}0D`
            : isCollapsedWeekend
              ? '#f8fafc'
              : '#fbfcfd',
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          minHeight: 420,
          transition: 'background-color 0.15s ease, border-color 0.15s ease',
          overflow: 'hidden',
        }}
      >
        {/* Cabecera estilo calendario (altura uniforme para alinear todas las columnas) */}
        <Box
          sx={{
            px: showWeekend ? 1 : 1.35,
            py: 1.15,
            minHeight: 78,
            bgcolor: day.isToday ? `${day.color}12` : '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            borderTop: `4px solid ${day.color}`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={0.5}>
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={0.6} alignItems="baseline">
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: day.isToday ? day.color : '#64748b',
                    fontSize: '0.7rem',
                  }}
                >
                  {day.shortName}
                </Typography>
                <Typography
                  variant="h6"
                  sx={{
                    fontWeight: 850,
                    color: day.isToday ? day.color : '#0f172a',
                    lineHeight: 1,
                    fontSize: '1.15rem',
                  }}
                >
                  {dateNumber}
                </Typography>
                <Typography variant="caption" sx={{ color: '#94a3b8', fontWeight: 600, fontSize: '0.7rem' }}>
                  {dateMonth}
                </Typography>
              </Stack>

              {day.items.length > 0 ? (
                <Typography
                  variant="caption"
                  noWrap
                  title={day.clusterLabel}
                  sx={{
                    display: 'block',
                    mt: 0.45,
                    color: '#334155',
                    fontWeight: 700,
                    fontSize: '0.7rem',
                  }}
                >
                  {day.clusterLabel}
                </Typography>
              ) : (
                <Typography variant="caption" sx={{ display: 'block', mt: 0.45, color: '#94a3b8', fontSize: '0.68rem' }}>
                  {day.isWeekend && !day.isActiveForAuto ? 'Fin de semana' : 'Disponible'}
                </Typography>
              )}
            </Box>

            <Stack direction="row" spacing={0.4} alignItems="center" flexShrink={0}>
              {day.googleMapsUrl && (
                <Tooltip title={`Abrir ruta del ${day.dayName} en Google Maps (${day.totalKm} km)`}>
                  <IconButton
                    size="small"
                    component="a"
                    href={day.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    sx={{
                      p: 0.45,
                      color: day.color,
                      bgcolor: `${day.color}14`,
                      '&:hover': { bgcolor: day.color, color: '#ffffff' },
                    }}
                  >
                    <DirectionsIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              )}
              <Box
                sx={{
                  minWidth: 22,
                  height: 22,
                  px: 0.6,
                  borderRadius: '11px',
                  bgcolor: day.items.length > 0 ? day.color : '#f1f5f9',
                  color: day.items.length > 0 ? '#ffffff' : '#94a3b8',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {day.items.length}
              </Box>
            </Stack>
          </Stack>

          {/* Barra secundaria compacta de km / Hoy */}
          <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mt: 0.5, minHeight: 16 }}>
            {day.totalKm > 0 && (
              <Typography variant="caption" sx={{ color: '#0f766e', fontWeight: 700, fontSize: '0.65rem' }}>
                🚗 {day.totalKm} km
              </Typography>
            )}
            {day.isToday && (
              <Box
                sx={{
                  px: 0.55,
                  py: 0.05,
                  borderRadius: 1,
                  bgcolor: day.color,
                  color: '#ffffff',
                  fontSize: '0.58rem',
                  fontWeight: 800,
                }}
              >
                HOY
              </Box>
            )}
          </Stack>
        </Box>

        {/* Cuerpo de tarjetas */}
        <Box
          sx={{
            p: showWeekend ? 0.75 : 1,
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: showWeekend ? 0.7 : 0.9,
          }}
        >
          {day.items.length === 0 ? (
            <Box
              sx={{
                flexGrow: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                p: 1.5,
                borderRadius: 2,
                border: isDropTarget ? `1px dashed ${day.color}` : '1px dashed transparent',
              }}
            >
              <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.72rem' }}>
                {isDropTarget
                  ? 'Soltar aquí'
                  : isCollapsedWeekend
                    ? 'Arrastra aquí si requieres visita'
                    : 'Sin visitas'}
              </Typography>
            </Box>
          ) : (
            day.items.map((item) => renderCompactCard(day, item))
          )}
        </Box>
      </Box>
    );
  };

  const renderAgendaView = () => {
    const filteredDays =
      agendaDayFilter === 'ALL'
        ? displayedDays
        : displayedDays.filter((d) => d.dayIndex === agendaDayFilter);

    return (
      <Stack spacing={2}>
        {/* Selector rápido de día en Agenda */}
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <Chip
            label={showWeekend ? 'Lun – Dom' : 'Lun – Vie'}
            size="small"
            clickable
            onClick={() => setAgendaDayFilter('ALL')}
            sx={{
              fontWeight: 700,
              bgcolor: agendaDayFilter === 'ALL' ? '#0f172a' : '#ffffff',
              color: agendaDayFilter === 'ALL' ? '#ffffff' : '#334155',
              border: '1px solid #cbd5e1',
            }}
          />
          {displayedDays.map((d) => (
            <Chip
              key={d.dayKey}
              label={`${d.shortName} ${d.dateDisplay.split(' ')[0]} (${d.items.length})`}
              size="small"
              clickable
              onClick={() => setAgendaDayFilter(d.dayIndex)}
              sx={{
                fontWeight: 700,
                border: `1.5px solid ${d.color}`,
                bgcolor: agendaDayFilter === d.dayIndex ? d.color : '#ffffff',
                color: agendaDayFilter === d.dayIndex ? '#ffffff' : d.color,
                opacity: d.items.length === 0 && agendaDayFilter !== d.dayIndex ? 0.55 : 1,
              }}
            />
          ))}
        </Stack>

        {filteredDays.map((day) => (
          <Paper
            key={day.dayKey}
            elevation={0}
            sx={{
              borderRadius: 3,
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              bgcolor: '#ffffff',
            }}
          >
            <Box
              sx={{
                px: 2.25,
                py: 1.4,
                borderBottom: day.items.length > 0 ? '1px solid #f1f5f9' : 'none',
                borderLeft: `5px solid ${day.color}`,
                bgcolor: '#f8fafc',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
              }}
            >
              <Stack direction="row" spacing={1.25} alignItems="center">
                <Typography variant="subtitle1" sx={{ fontWeight: 850, color: '#0f172a' }}>
                  {day.dayName} {day.dateDisplay}
                </Typography>
                {day.isToday && (
                  <Chip
                    label="Hoy"
                    size="small"
                    sx={{ height: 20, fontWeight: 800, bgcolor: day.color, color: '#ffffff' }}
                  />
                )}
                {day.items.length > 0 && (
                  <Typography variant="body2" sx={{ color: '#475569', fontWeight: 600 }}>
                    · {day.clusterLabel}
                    {day.totalKm > 0 ? ` · ${day.totalKm} km` : ''}
                  </Typography>
                )}
              </Stack>

              {day.googleMapsUrl && (
                <Button
                  size="small"
                  variant="outlined"
                  component="a"
                  href={day.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  startIcon={<DirectionsIcon />}
                  sx={{
                    borderColor: day.color,
                    color: day.color,
                    textTransform: 'none',
                    fontWeight: 700,
                    borderRadius: 2,
                  }}
                >
                  Abrir ruta en Google Maps
                </Button>
              )}
            </Box>

            {day.items.length === 0 ? (
              <Box sx={{ px: 2.5, py: 2, color: '#94a3b8' }}>
                <Typography variant="body2">Sin visitas programadas este día.</Typography>
              </Box>
            ) : (
              <Stack divider={<Divider flexItem />}>
                {day.items.map((item) => {
                  const urg = getUrgencyStyle(item.diasSinSupervisar);
                  const prox = formatProximityChip(item);
                  const isSaving = savingId === item.obra.id;
                  return (
                    <Box
                      key={item.obra.id}
                      onClick={() =>
                        setDetailTarget({ item, dayIndex: day.dayIndex, dayKey: day.dayKey })
                      }
                      sx={{
                        px: 2.25,
                        py: 1.5,
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        cursor: 'pointer',
                        '&:hover': { bgcolor: '#f8fafc' },
                      }}
                    >
                      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flex: '1 1 320px', minWidth: 0 }}>
                        <Box
                          sx={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            bgcolor: day.color,
                            color: '#ffffff',
                            fontWeight: 800,
                            fontSize: '0.8rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {item.stopOrder}
                        </Box>

                        <Box sx={{ minWidth: 0 }}>
                          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                              {item.obra.at || item.obra.solicitudPo}
                              {item.obra.obra ? ` · ${item.obra.obra}` : ''}
                            </Typography>
                            <Chip
                              label={`${item.diasSinSupervisar}d en campo`}
                              size="small"
                              sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: urg.bg, color: urg.color }}
                            />
                            <Chip
                              label={prox}
                              size="small"
                              sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#f0fdf4', color: '#15803d' }}
                            />
                          </Stack>
                          <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.25 }}>
                            📍 {[item.obra.municipio, item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación'}
                            {' · '}Término campo: {item.obra.fechaTerminoCampo}
                            {item.obra.rd ? ` · ${item.obra.rd}` : ''}
                          </Typography>
                        </Box>
                      </Stack>

                      <Stack direction="row" spacing={1} alignItems="center" onClick={(e) => e.stopPropagation()}>
                        <Select
                          size="small"
                          value={day.dayIndex}
                          onChange={(e) =>
                            moveObraToDay(item.obra.id, Number(e.target.value) as DayOfWeekIndex)
                          }
                          sx={{ fontSize: '0.78rem', height: 32, minWidth: 112, borderRadius: 2 }}
                        >
                          {DAY_META.map((d) => (
                            <MenuItem key={d.dayIndex} value={d.dayIndex} sx={{ fontSize: '0.82rem' }}>
                              {d.dayName}
                            </MenuItem>
                          ))}
                        </Select>

                        <Button
                          size="small"
                          variant="contained"
                          disabled={isSaving}
                          onClick={(e) => handleOpenSuperviseModal(e, item, day.dayKey)}
                          startIcon={
                            isSaving ? (
                              <CircularProgress size={14} color="inherit" />
                            ) : (
                              <CheckCircleOutlineIcon sx={{ fontSize: 16 }} />
                            )
                          }
                          sx={{
                            bgcolor: '#008E60',
                            '&:hover': { bgcolor: '#00724d' },
                            textTransform: 'none',
                            fontWeight: 700,
                            borderRadius: 2,
                            height: 32,
                          }}
                        >
                          Supervisada
                        </Button>
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Paper>
        ))}
      </Stack>
    );
  };

  return (
    <Box sx={{ pb: 4 }}>
      {/* Barra superior compacta todo-en-uno */}
      <Paper
        elevation={0}
        sx={{
          px: 2.25,
          py: 1.75,
          mb: 2,
          borderRadius: 3,
          border: '1px solid #e2e8f0',
          bgcolor: '#ffffff',
        }}
      >
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', lg: 'center' }}
          spacing={1.5}
        >
          {/* Título + métricas inline */}
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <CalendarMonthIcon sx={{ color: '#008E60', fontSize: 26 }} />
              <Typography variant="h6" sx={{ fontWeight: 850, color: '#0f172a', letterSpacing: '-0.01em' }}>
                Calendario de Supervisión
              </Typography>
              <Chip
                size="small"
                label={`${schedule.totalPending} pendientes`}
                sx={{ fontWeight: 800, bgcolor: '#ecfdf5', color: '#047857', height: 24 }}
              />
              {schedule.totalKm > 0 && (
                <Chip
                  size="small"
                  label={`${schedule.totalKm} km estimados`}
                  sx={{ fontWeight: 700, bgcolor: '#eff6ff', color: '#1d4ed8', height: 24 }}
                />
              )}
              {schedule.overflow.length > 0 && (
                <Chip
                  size="small"
                  icon={<WarningAmberIcon sx={{ fontSize: 15 }} />}
                  label={`${schedule.overflow.length} sin cupo`}
                  sx={{ fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e', height: 24 }}
                />
              )}
            </Stack>
            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.35 }}>
              Obras con fecha de término en campo y sin supervisión · Arrastra una obra a otro día o haz clic para ver detalles.
            </Typography>
          </Box>

          {/* Controles de navegación, vista y ajustes */}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            {/* Selector de semana */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                border: '1px solid #cbd5e1',
                borderRadius: 2,
                bgcolor: '#f8fafc',
                px: 0.25,
                height: 34,
              }}
            >
              <Tooltip title="Semana anterior">
                <IconButton size="small" onClick={goToPrevWeek}>
                  <ChevronLeftIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Typography
                variant="caption"
                sx={{ fontWeight: 800, color: '#0f172a', px: 1, minWidth: 148, textAlign: 'center', fontSize: '0.78rem' }}
              >
                {schedule.weekLabel}
              </Typography>
              <Tooltip title="Siguiente semana">
                <IconButton size="small" onClick={goToNextWeek}>
                  <ChevronRightIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>

            {weekOffset !== 0 && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<TodayIcon sx={{ fontSize: 16 }} />}
                onClick={goToCurrentWeek}
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2, height: 34 }}
              >
                Hoy
              </Button>
            )}

            {/* Toggle Semana / Agenda */}
            <ToggleButtonGroup
              size="small"
              exclusive
              value={viewMode}
              onChange={(_e, next: CalendarViewMode | null) => {
                if (next) setViewMode(next);
              }}
              sx={{ height: 34 }}
            >
              <ToggleButton value="week" sx={{ textTransform: 'none', fontWeight: 700, px: 1.25, fontSize: '0.78rem' }}>
                <ViewWeekIcon sx={{ fontSize: 16, mr: 0.5 }} />
                Semana
              </ToggleButton>
              <ToggleButton value="agenda" sx={{ textTransform: 'none', fontWeight: 700, px: 1.25, fontSize: '0.78rem' }}>
                <ViewAgendaIcon sx={{ fontSize: 16, mr: 0.5 }} />
                Agenda
              </ToggleButton>
            </ToggleButtonGroup>

            {/* Botón para incluir / ocultar Fin de Semana */}
            <Tooltip
              title={
                showWeekend
                  ? 'Ocultar Sábado y Domingo (solo Lunes a Viernes)'
                  : 'Incluir Sábado y Domingo en el calendario'
              }
            >
              <Button
                size="small"
                variant={showWeekend ? 'contained' : 'outlined'}
                startIcon={<WeekendIcon sx={{ fontSize: 16 }} />}
                onClick={handleToggleWeekend}
                sx={{
                  textTransform: 'none',
                  fontWeight: 700,
                  borderRadius: 2,
                  height: 34,
                  fontSize: '0.78rem',
                  ...(showWeekend
                    ? {
                        bgcolor: '#0891b2',
                        color: '#ffffff',
                        '&:hover': { bgcolor: '#0e7490' },
                      }
                    : {
                        borderColor: '#cbd5e1',
                        color: '#334155',
                        '&:hover': { borderColor: '#0891b2', color: '#0891b2' },
                      }),
                }}
              >
                {showWeekend ? 'Fin de semana: Sí' : 'Fin de semana: No'}
              </Button>
            </Tooltip>

            {/* Botón Ajustes (abre Popover limpio) */}
            <Button
              size="small"
              variant="outlined"
              startIcon={<TuneIcon sx={{ fontSize: 16 }} />}
              onClick={(e) => setSettingsAnchor(e.currentTarget)}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                borderRadius: 2,
                height: 34,
                borderColor: '#cbd5e1',
                color: '#334155',
              }}
            >
              Ajustes ({config.radiusKm} km · {config.maxPerDay}/día)
            </Button>

            {hasManualOverrides && (
              <Tooltip title="Restaurar asignación automática por cercanía">
                <Button
                  size="small"
                  variant="contained"
                  color="secondary"
                  startIcon={<AutoFixHighIcon sx={{ fontSize: 16 }} />}
                  onClick={handleResetOverrides}
                  sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2, height: 34 }}
                >
                  Re-optimizar
                </Button>
              </Tooltip>
            )}

            <Tooltip title="Recargar obras">
              <IconButton
                size="small"
                onClick={refresh}
                disabled={loading}
                sx={{ border: '1px solid #cbd5e1', borderRadius: 2, height: 34, width: 34 }}
              >
                <RefreshIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>

        {/* Buscador de obras pendientes "de paso" respecto a una obra en construcción o coordenadas */}
        <Divider sx={{ my: 1.4, borderColor: '#f1f5f9' }} />
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.25}
          alignItems={{ xs: 'stretch', md: 'center' }}
        >
          <Stack direction="row" spacing={0.75} alignItems="center" flexShrink={0}>
            <MyLocationIcon sx={{ color: '#008E60', fontSize: 19 }} />
            <Typography variant="caption" sx={{ fontWeight: 800, color: '#0f172a', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
              Obras de paso:
            </Typography>
          </Stack>

          <Autocomplete<Obra, false, false, true>
            freeSolo
            size="small"
            sx={{ flex: 1, minWidth: { xs: '100%', md: 280 } }}
            options={searchableObras}
            value={nearbySelectedObra}
            inputValue={nearbyInputText}
            onInputChange={(_e, newInput, reason) => {
              setNearbyInputText(newInput);
              if (reason === 'clear' || newInput.trim() === '') {
                setNearbySelectedObra(null);
                setNearbyTarget(null);
              }
            }}
            onChange={(_e, value) => {
              if (!value) {
                handleClearNearby();
              } else if (typeof value === 'string') {
                handleApplyNearbySearch(value, null);
              } else {
                handleApplyNearbySearch(undefined, value);
              }
            }}
            getOptionLabel={(option) => {
              if (typeof option === 'string') return option;
              const idPart = [option.at, option.obra].filter(Boolean).join(' · ') || option.solicitudPo;
              const locPart = [option.municipio, option.poblacion].filter(Boolean).join(' · ');
              return locPart ? `${idPart} — ${locPart}` : idPart;
            }}
            filterOptions={(options, state) => {
              const q = state.inputValue.trim().toUpperCase();
              if (!q) return options.slice(0, 25);
              if (parseFreeformCoords(state.inputValue)) return [];
              return options
                .filter((o) => {
                  const hay = [o.at, o.obra, o.solicitudPo, o.poblacion, o.municipio, o.rd]
                    .filter(Boolean)
                    .join(' ')
                    .toUpperCase();
                  return hay.includes(q);
                })
                .slice(0, 25);
            }}
            renderOption={(props, option) => {
              const coords = parseValidCoords(option);
              const idPart = [option.at, option.obra].filter(Boolean).join(' · ') || option.solicitudPo;
              const locPart = [option.municipio, option.poblacion].filter(Boolean).join(' · ') || option.rd || '';
              return (
                <Box
                  component="li"
                  {...props}
                  key={option.id}
                  sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, py: 0.7 }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" noWrap sx={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a' }}>
                      {idPart}
                    </Typography>
                    <Typography variant="caption" noWrap sx={{ display: 'block', color: '#64748b', fontSize: '0.72rem' }}>
                      {locPart || option.solicitudPo}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={0.5} alignItems="center" flexShrink={0}>
                    <Chip
                      size="small"
                      label={option.estatus}
                      sx={{ height: 19, fontSize: '0.62rem', fontWeight: 700, bgcolor: '#f1f5f9', color: '#334155' }}
                    />
                    <Chip
                      size="small"
                      label={coords.hasGps ? 'GPS' : 'Sin GPS'}
                      sx={{
                        height: 19,
                        fontSize: '0.62rem',
                        fontWeight: 700,
                        bgcolor: coords.hasGps ? '#ecfdf5' : '#fef3c7',
                        color: coords.hasGps ? '#047857' : '#92400e',
                      }}
                    />
                  </Stack>
                </Box>
              );
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder="Pega coordenadas (ej. 19.5142, -101.6091) o busca una obra a construir (AT, Obra, Población)..."
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && nearbyInputText.trim()) {
                    const parsed = parseFreeformCoords(nearbyInputText);
                    if (parsed) {
                      e.preventDefault();
                      handleApplyNearbySearch(nearbyInputText, null);
                    }
                  }
                }}
                InputProps={{
                  ...params.InputProps,
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
                    </InputAdornment>
                  ),
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2,
                    bgcolor: '#f8fafc',
                    fontSize: '0.82rem',
                  },
                }}
              />
            )}
          />

          <FormControl size="small" sx={{ minWidth: 108 }}>
            <InputLabel id="nearby-radius-label" sx={{ fontSize: '0.78rem' }}>Radio</InputLabel>
            <Select
              labelId="nearby-radius-label"
              label="Radio"
              value={nearbyRadiusKm}
              onChange={(e) => setNearbyRadiusKm(Number(e.target.value))}
              sx={{ borderRadius: 2, height: 37, fontSize: '0.8rem', bgcolor: '#f8fafc' }}
            >
              <MenuItem value={5}>5 km</MenuItem>
              <MenuItem value={10}>10 km</MenuItem>
              <MenuItem value={15}>15 km</MenuItem>
              <MenuItem value={25}>25 km</MenuItem>
              <MenuItem value={40}>40 km</MenuItem>
            </Select>
          </FormControl>

          <Stack direction="row" spacing={0.75} flexShrink={0}>
            <Button
              size="small"
              variant="contained"
              startIcon={<NearMeIcon sx={{ fontSize: 16 }} />}
              onClick={() => handleApplyNearbySearch()}
              disabled={!nearbyInputText.trim() && !nearbySelectedObra}
              sx={{
                bgcolor: '#008E60',
                '&:hover': { bgcolor: '#00724d' },
                textTransform: 'none',
                fontWeight: 700,
                borderRadius: 2,
                height: 37,
                px: 1.75,
                whiteSpace: 'nowrap',
              }}
            >
              Buscar de paso
            </Button>

            {nearbyTarget && (
              <Tooltip title="Limpiar búsqueda de paso">
                <IconButton
                  size="small"
                  onClick={handleClearNearby}
                  sx={{ border: '1px solid #cbd5e1', borderRadius: 2, height: 37, width: 37 }}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Stack>
      </Paper>

      {/* Panel de resultados: Obras pendientes de supervisar que quedan de paso */}
      {nearbyResult && (
        <Paper
          elevation={0}
          sx={{
            mb: 2,
            borderRadius: 3,
            border: '1.5px solid #a7f3d0',
            bgcolor: '#f0fdf4',
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              px: 2.25,
              py: 1.35,
              bgcolor: '#ecfdf5',
              borderBottom: '1px solid #bbf7d0',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.25,
            }}
          >
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <NearMeIcon sx={{ color: '#047857', fontSize: 20 }} />
              <Typography variant="subtitle2" sx={{ fontWeight: 850, color: '#064e3b' }}>
                {nearbyResult.target.mode === 'obra' ? 'Destino obra:' : 'Punto de referencia:'}{' '}
                {nearbyResult.target.label}
              </Typography>
              {nearbyResult.target.subtitle && (
                <Typography variant="caption" sx={{ color: '#065f46', fontWeight: 600 }}>
                  ({nearbyResult.target.subtitle})
                </Typography>
              )}
              <Chip
                size="small"
                label={
                  nearbyResult.withinRadius.length === 0
                    ? `0 de paso (≤ ${nearbyResult.radiusKm} km)`
                    : `${nearbyResult.withinRadius.length} ${nearbyResult.withinRadius.length === 1 ? 'obra de paso' : 'obras de paso'} (≤ ${nearbyResult.radiusKm} km)`
                }
                sx={{
                  height: 22,
                  fontWeight: 800,
                  bgcolor: nearbyResult.withinRadius.length > 0 ? '#059669' : '#d97706',
                  color: '#ffffff',
                  fontSize: '0.72rem',
                }}
              />
            </Stack>

            <Stack direction="row" spacing={1} alignItems="center">
              {nearbyResult.googleMapsRouteUrl && (
                <Button
                  size="small"
                  variant="contained"
                  component="a"
                  href={nearbyResult.googleMapsRouteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  startIcon={<DirectionsIcon sx={{ fontSize: 16 }} />}
                  sx={{
                    bgcolor: '#047857',
                    '&:hover': { bgcolor: '#065f46' },
                    textTransform: 'none',
                    fontWeight: 700,
                    borderRadius: 2,
                    fontSize: '0.76rem',
                  }}
                >
                  Ruta en Google Maps
                </Button>
              )}
              <IconButton size="small" onClick={handleClearNearby} sx={{ color: '#065f46' }}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>

          <Box sx={{ p: 1.75 }}>
            {nearbyResult.target.mode === 'obra' && nearbyResult.target.lat === null && (
              <Alert severity="info" sx={{ mb: 1.25, borderRadius: 2, py: 0.25 }}>
                Esta obra destino no tiene coordenadas GPS registradas; la cercanía se estimó por coincidencia de población, municipio o área.
              </Alert>
            )}

            {nearbyResult.withinRadius.length === 0 ? (
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                justifyContent="space-between"
                spacing={1.25}
                sx={{ px: 0.5, py: 0.5 }}
              >
                <Typography variant="body2" sx={{ color: '#065f46', fontWeight: 600 }}>
                  No hay obras pendientes de supervisar dentro de <strong>{nearbyResult.radiusKm} km</strong> de este punto.
                  {nearbyResult.closestOutside && (
                    <>
                      {' '}La más cercana es{' '}
                      <strong>
                        {nearbyResult.closestOutside.item.obra.at || nearbyResult.closestOutside.item.obra.obra}
                      </strong>{' '}
                      ({[nearbyResult.closestOutside.item.obra.municipio, nearbyResult.closestOutside.item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación'}) a{' '}
                      <strong>{nearbyResult.closestOutside.distanceKm} km</strong>.
                    </>
                  )}
                </Typography>

                {nearbyResult.closestOutside && nearbyResult.closestOutside.distanceKm <= 60 && (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => {
                      const nextRad = Math.min(40, Math.max(25, Math.ceil(nearbyResult.closestOutside!.distanceKm / 5) * 5));
                      setNearbyRadiusKm(nextRad);
                    }}
                    sx={{
                      borderColor: '#059669',
                      color: '#047857',
                      textTransform: 'none',
                      fontWeight: 700,
                      borderRadius: 2,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Ampliar radio
                  </Button>
                )}
              </Stack>
            ) : (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: '1fr',
                    md: 'repeat(2, minmax(0, 1fr))',
                    xl: 'repeat(3, minmax(0, 1fr))',
                  },
                  gap: 1.25,
                }}
              >
                {nearbyResult.withinRadius.map((match) => {
                  const { item } = match;
                  const urg = getUrgencyStyle(item.diasSinSupervisar);
                  const isSaving = savingId === item.obra.id;
                  const distBadgeColor =
                    match.distanceKm <= 5
                      ? { bg: '#dcfce7', color: '#15803d' }
                      : match.distanceKm <= 15
                        ? { bg: '#dbeafe', color: '#1d4ed8' }
                        : { bg: '#fef3c7', color: '#b45309' };
                  const distLabel =
                    match.distanceSource === 'gps'
                      ? `${match.distanceKm} km`
                      : match.distanceSource === 'poblacion'
                        ? 'Misma población'
                        : match.distanceSource === 'municipio'
                          ? 'Mismo municipio'
                          : 'Misma área';

                  const singleMapUrl =
                    item.hasGps && item.lat !== null && item.lng !== null
                      ? nearbyResult.target.lat !== null && nearbyResult.target.lng !== null
                        ? `https://www.google.com/maps/dir/?api=1&origin=${nearbyResult.target.lat},${nearbyResult.target.lng}&destination=${item.lat},${item.lng}&travelmode=driving`
                        : `https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`
                      : null;

                  return (
                    <Box
                      key={item.obra.id}
                      onClick={() =>
                        setDetailTarget({
                          item,
                          dayIndex: match.scheduledDayIndex,
                          dayKey: match.scheduledDayKey || formatYmd(new Date()),
                        })
                      }
                      sx={{
                        p: 1.35,
                        borderRadius: 2,
                        bgcolor: '#ffffff',
                        border: '1px solid #bbf7d0',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        '&:hover': {
                          borderColor: '#059669',
                          boxShadow: '0 4px 12px rgba(5, 150, 105, 0.12)',
                        },
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={0.75}>
                        <Typography variant="body2" noWrap sx={{ fontWeight: 800, color: '#0f172a' }}>
                          {item.obra.at || item.obra.solicitudPo}
                          {item.obra.obra ? ` · ${item.obra.obra}` : ''}
                        </Typography>
                        <Stack direction="row" spacing={0.5} flexShrink={0}>
                          <Chip
                            size="small"
                            label={distLabel}
                            sx={{
                              height: 20,
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              bgcolor: distBadgeColor.bg,
                              color: distBadgeColor.color,
                            }}
                          />
                          <Chip
                            size="small"
                            label={urg.label}
                            sx={{
                              height: 20,
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              bgcolor: urg.bg,
                              color: urg.color,
                            }}
                          />
                        </Stack>
                      </Stack>

                      <Typography variant="caption" noWrap sx={{ display: 'block', color: '#475569', fontWeight: 600, mt: 0.4 }}>
                        📍 {[item.obra.municipio, item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación'}
                        {item.obra.rd ? ` · ${item.obra.rd}` : ''}
                      </Typography>

                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        spacing={0.75}
                        sx={{ mt: 0.9, pt: 0.75, borderTop: '1px dashed #e2e8f0' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.7rem' }}>
                          {match.scheduledDayName ? `📅 ${match.scheduledDayName}` : 'Pendiente'}
                          {' · '}Campo: {formatShortDate(item.obra.fechaTerminoCampo)}
                        </Typography>

                        <Stack direction="row" spacing={0.5}>
                          {singleMapUrl && (
                            <Tooltip title="Ver ruta desde destino hasta esta obra en Google Maps">
                              <IconButton
                                size="small"
                                component="a"
                                href={singleMapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                sx={{ p: 0.4, color: '#2563eb', bgcolor: '#eff6ff', '&:hover': { bgcolor: '#2563eb', color: '#ffffff' } }}
                              >
                                <DirectionsIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Button
                            size="small"
                            variant="contained"
                            disabled={isSaving}
                            onClick={(e) => handleOpenSuperviseModal(e, item, formatYmd(new Date()))}
                            startIcon={
                              isSaving ? (
                                <CircularProgress size={12} color="inherit" />
                              ) : (
                                <CheckCircleOutlineIcon sx={{ fontSize: 14 }} />
                              )
                            }
                            sx={{
                              bgcolor: '#008E60',
                              '&:hover': { bgcolor: '#00724d' },
                              textTransform: 'none',
                              fontWeight: 700,
                              fontSize: '0.7rem',
                              borderRadius: 1.5,
                              py: 0.2,
                              px: 1,
                              minWidth: 0,
                            }}
                          >
                            Supervisada
                          </Button>
                        </Stack>
                      </Stack>
                    </Box>
                  );
                })}
              </Box>
            )}
          </Box>
        </Paper>
      )}

      {/* Popover de parámetros del algoritmo */}
      <Popover
        open={Boolean(settingsAnchor)}
        anchorEl={settingsAnchor}
        onClose={() => setSettingsAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { p: 2.5, width: 340, borderRadius: 3, mt: 0.75 } }}
      >
        <Stack spacing={2.25}>
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
              Parámetros de Optimización
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              Se guardan automáticamente para tu zona.
            </Typography>
          </Box>

          <Box>
            <Typography variant="caption" sx={{ fontWeight: 800, color: '#334155', display: 'block', mb: 0.75 }}>
              DÍAS ACTIVOS (AUTO-ASIGNACIÓN)
            </Typography>
            <Stack direction="row" spacing={0.6} flexWrap="wrap" useFlexGap>
              {DAY_META.map((day) => {
                const active = config.activeDays.includes(day.dayIndex);
                return (
                  <Chip
                    key={day.dayIndex}
                    label={day.shortName}
                    size="small"
                    clickable
                    onClick={() => toggleActiveDay(day.dayIndex)}
                    sx={{
                      fontWeight: 800,
                      border: `1.5px solid ${active ? day.color : '#cbd5e1'}`,
                      bgcolor: active ? day.color : '#ffffff',
                      color: active ? '#ffffff' : '#64748b',
                    }}
                  />
                );
              })}
            </Stack>
          </Box>

          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" sx={{ fontWeight: 800, color: '#334155' }}>
                RADIO DE CERCANÍA
              </Typography>
              <Chip
                size="small"
                label={`${config.radiusKm} km`}
                sx={{ height: 20, fontWeight: 800, bgcolor: '#ecfdf5', color: '#047857' }}
              />
            </Stack>
            <Slider
              value={config.radiusKm}
              min={5}
              max={50}
              step={5}
              onChange={(_e, val) => setRadiusKm(val as number)}
              sx={{ color: '#008E60', mt: 0.5 }}
            />
          </Box>

          <FormControl size="small" fullWidth>
            <InputLabel id="popover-max-per-day">Máx. obras por día</InputLabel>
            <Select
              labelId="popover-max-per-day"
              label="Máx. obras por día"
              value={config.maxPerDay}
              onChange={(e) => setMaxPerDay(Number(e.target.value))}
            >
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <MenuItem key={n} value={n}>
                  {n} obras / día
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </Popover>

      {error && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {/* Contenido principal */}
      {loading ? (
        <Box sx={{ py: 10, textAlign: 'center' }}>
          <CircularProgress sx={{ color: '#008E60' }} />
          <Typography variant="body2" sx={{ color: '#64748b', mt: 1.5, fontWeight: 600 }}>
            Calculando rutas óptimas de supervisión...
          </Typography>
        </Box>
      ) : (
        <>
          {schedule.totalPending === 0 && (
            <Alert
              severity="success"
              icon={<EventAvailableIcon />}
              sx={{ mb: 2, borderRadius: 2.5, fontWeight: 600 }}
            >
              ¡Excelente! No hay obras terminadas en campo pendientes de fecha de supervisión.
            </Alert>
          )}

          {viewMode === 'week' ? (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, minmax(0, 1fr))',
                  md: showWeekend
                    ? 'repeat(7, minmax(0, 1fr))'
                    : 'repeat(5, minmax(0, 1fr))',
                },
                gap: showWeekend ? 0.9 : 1.25,
                alignItems: 'stretch',
                width: '100%',
              }}
            >
              {displayedDays.map(renderWeekColumn)}
            </Box>
          ) : (
            renderAgendaView()
          )}

          {/* Sección de obras excedentes si se llena el cupo semanal */}
          {schedule.overflow.length > 0 && (
            <Paper
              elevation={0}
              sx={{
                mt: 2.5,
                p: 2,
                borderRadius: 3,
                border: '1px solid #fcd34d',
                bgcolor: '#fffbeb',
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                <WarningAmberIcon sx={{ color: '#d97706', fontSize: 20 }} />
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#92400e' }}>
                  Pendientes sin cupo esta semana ({schedule.overflow.length})
                </Typography>
              </Stack>
              <Typography variant="caption" sx={{ color: '#92400e', display: 'block', mb: 1.5 }}>
                Se alcanzó el límite de {config.maxPerDay} obras por día. Arrastra o asigna cualquiera a un día, o aumenta el límite en Ajustes.
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {schedule.overflow.map((item) => (
                  <Chip
                    key={item.obra.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, item.obra.id)}
                    onDragEnd={handleDragEnd}
                    onClick={() =>
                      setDetailTarget({
                        item,
                        dayIndex: null,
                        dayKey: formatYmd(new Date()),
                      })
                    }
                    label={`${item.obra.at || item.obra.obra} · ${item.obra.municipio || 'Sin mpio.'} (${item.diasSinSupervisar}d)`}
                    sx={{
                      bgcolor: '#ffffff',
                      border: '1px solid #f59e0b',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </Stack>
            </Paper>
          )}
        </>
      )}

      {/* Modal centrado de detalle completo de la obra */}
      <Dialog
        open={Boolean(activeDetail)}
        onClose={() => setDetailTarget(null)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3.5,
            overflow: 'hidden',
            boxShadow: '0 24px 60px rgba(15, 23, 42, 0.22)',
          },
        }}
      >
        {activeDetail && (
          <>
            {/* Franja superior del color del día */}
            <Box sx={{ height: 5, bgcolor: activeDetail.dayColor }} />

            <Box
              sx={{
                px: 3,
                pt: 2.25,
                pb: 1.75,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 2,
                borderBottom: '1px solid #f1f5f9',
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 0.75 }}>
                  <Chip
                    size="small"
                    label={`${activeDetail.item.diasSinSupervisar} días desde término en campo`}
                    sx={{
                      height: 22,
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      bgcolor: getUrgencyStyle(activeDetail.item.diasSinSupervisar).bg,
                      color: getUrgencyStyle(activeDetail.item.diasSinSupervisar).color,
                    }}
                  />
                  {activeDetail.dayIndex !== null && (
                    <Chip
                      size="small"
                      label={DAY_META[activeDetail.dayIndex]?.dayName}
                      sx={{
                        height: 22,
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        bgcolor: `${activeDetail.dayColor}1A`,
                        color: activeDetail.dayColor,
                      }}
                    />
                  )}
                </Stack>
                <Typography variant="h6" sx={{ fontWeight: 850, color: '#0f172a', lineHeight: 1.2 }}>
                  {activeDetail.item.obra.at || activeDetail.item.obra.solicitudPo}
                  {activeDetail.item.obra.obra ? ` · ${activeDetail.item.obra.obra}` : ''}
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>
                  {activeDetail.item.obra.solicitudPo}
                </Typography>
              </Box>

              <IconButton
                size="small"
                onClick={() => setDetailTarget(null)}
                sx={{
                  bgcolor: '#f1f5f9',
                  color: '#475569',
                  '&:hover': { bgcolor: '#e2e8f0' },
                }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>

            <DialogContent sx={{ px: 3, py: 2.5 }}>
              <Stack spacing={2.25}>
                {/* Ubicación + Descripción */}
                <Box>
                  <Stack direction="row" spacing={0.6} alignItems="center">
                    <PlaceIcon sx={{ fontSize: 17, color: '#008E60' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                      {[activeDetail.item.obra.municipio, activeDetail.item.obra.poblacion]
                        .filter(Boolean)
                        .join(' · ') || 'Sin ubicación registrada'}
                    </Typography>
                  </Stack>
                  {activeDetail.item.obra.rd && (
                    <Typography variant="body2" sx={{ color: '#475569', mt: 0.6, lineHeight: 1.45 }}>
                      {activeDetail.item.obra.rd}
                    </Typography>
                  )}
                </Box>

                {/* Grid limpio de metadatos */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
                    gap: 1.5,
                    p: 1.75,
                    borderRadius: 2.5,
                    bgcolor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <Box>
                    <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, fontSize: '0.68rem' }}>
                      TÉRMINO EN CAMPO
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.2 }}>
                      {activeDetail.item.obra.fechaTerminoCampo || '-'}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, fontSize: '0.68rem' }}>
                      TIPO / ORDEN
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.2 }}>
                      {[activeDetail.item.obra.tipoObra, activeDetail.item.obra.orden]
                        .filter(Boolean)
                        .join(' · ') || '-'}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, fontSize: '0.68rem' }}>
                      CONTRATISTA
                    </Typography>
                    <Typography variant="body2" noWrap title={activeDetail.item.obra.contratista || '-'} sx={{ fontWeight: 800, color: '#0f172a', mt: 0.2 }}>
                      {activeDetail.item.obra.contratista || '-'}
                    </Typography>
                  </Box>
                </Box>

                {/* Botón Google Maps en una sola línea limpia */}
                {activeDetail.item.hasGps && activeDetail.item.lat !== null && activeDetail.item.lng !== null && (
                  <Button
                    fullWidth
                    size="small"
                    variant="outlined"
                    component="a"
                    href={`https://www.google.com/maps/search/?api=1&query=${activeDetail.item.lat},${activeDetail.item.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    startIcon={<DirectionsIcon sx={{ fontSize: 17 }} />}
                    endIcon={<OpenInNewIcon sx={{ fontSize: 14 }} />}
                    sx={{
                      textTransform: 'none',
                      fontWeight: 700,
                      borderRadius: 2,
                      py: 0.85,
                      borderColor: '#cbd5e1',
                      color: '#0f172a',
                      '&:hover': { borderColor: '#008E60', color: '#008E60', bgcolor: '#f0fdf4' },
                    }}
                  >
                    Abrir ubicación en Google Maps
                  </Button>
                )}

                {/* Reprogramar a otro día: 7 botones alineados en 1 sola fila */}
                <Box>
                  <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 800, display: 'block', mb: 1, fontSize: '0.7rem' }}>
                    MOVER A OTRO DÍA DE ESTA SEMANA
                  </Typography>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                      gap: 0.75,
                    }}
                  >
                    {DAY_META.map((d) => {
                      const selected = activeDetail.dayIndex === d.dayIndex;
                      return (
                        <Button
                          key={d.dayIndex}
                          size="small"
                          variant={selected ? 'contained' : 'outlined'}
                          onClick={() => moveObraToDay(activeDetail.item.obra.id, d.dayIndex)}
                          sx={{
                            minWidth: 0,
                            px: 0.5,
                            py: 0.6,
                            borderRadius: 2,
                            textTransform: 'none',
                            fontWeight: 800,
                            fontSize: '0.75rem',
                            ...(selected
                              ? {
                                  bgcolor: d.color,
                                  color: '#ffffff',
                                  '&:hover': { bgcolor: d.color },
                                }
                              : {
                                  borderColor: '#e2e8f0',
                                  color: '#475569',
                                  '&:hover': { borderColor: d.color, color: d.color, bgcolor: `${d.color}0D` },
                                }),
                          }}
                        >
                          {d.shortName}
                        </Button>
                      );
                    })}
                  </Box>
                </Box>
              </Stack>
            </DialogContent>

            <DialogActions
              sx={{
                px: 3,
                py: 2,
                bgcolor: '#f8fafc',
                borderTop: '1px solid #f1f5f9',
                justifyContent: 'space-between',
              }}
            >
              <Button
                onClick={() => setDetailTarget(null)}
                sx={{ textTransform: 'none', fontWeight: 700, color: '#64748b' }}
              >
                Cerrar
              </Button>
              <Button
                variant="contained"
                startIcon={<CheckCircleIcon />}
                onClick={() =>
                  handleOpenSuperviseModal(null, activeDetail.item, activeDetail.dayKey)
                }
                sx={{
                  bgcolor: '#008E60',
                  '&:hover': { bgcolor: '#00724d' },
                  textTransform: 'none',
                  fontWeight: 800,
                  borderRadius: 2,
                  px: 2.5,
                }}
              >
                Registrar Fecha de Supervisión
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* Modal para confirmar fecha de supervisión */}
      <Dialog
        open={Boolean(supervisingTarget)}
        onClose={() => (savingId ? undefined : setSupervisingTarget(null))}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>Registrar Supervisión</DialogTitle>
        <DialogContent>
          {supervisingTarget && (
            <Stack spacing={2} sx={{ mt: 0.5 }}>
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                  {supervisingTarget.item.obra.at || supervisingTarget.item.obra.solicitudPo}
                  {supervisingTarget.item.obra.obra ? ` · ${supervisingTarget.item.obra.obra}` : ''}
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                  {supervisingTarget.item.obra.solicitudPo}
                </Typography>
                <Typography variant="caption" sx={{ color: '#334155', display: 'block', mt: 0.5 }}>
                  📍 {[supervisingTarget.item.obra.municipio, supervisingTarget.item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación'}
                </Typography>
              </Box>

              <TextField
                label="Fecha de Supervisión"
                type="date"
                value={supervisionDate}
                onChange={(e) => setSupervisionDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
              <Typography variant="caption" sx={{ color: '#64748b' }}>
                Al guardar, esta obra se actualizará en el sistema y saldrá automáticamente del calendario de pendientes.
              </Typography>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setSupervisingTarget(null)}
            disabled={Boolean(savingId)}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmSupervision}
            disabled={!supervisionDate || Boolean(savingId)}
            sx={{
              bgcolor: '#008E60',
              '&:hover': { bgcolor: '#00724d' },
              textTransform: 'none',
              fontWeight: 700,
            }}
          >
            {savingId ? 'Guardando...' : 'Confirmar Supervisión'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
          sx={{ borderRadius: 2, fontWeight: 600 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
