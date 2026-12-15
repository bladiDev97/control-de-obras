import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Slider,
  Snackbar,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import TodayIcon from '@mui/icons-material/Today';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import RefreshIcon from '@mui/icons-material/Refresh';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import DirectionsIcon from '@mui/icons-material/Directions';
import PlaceIcon from '@mui/icons-material/Place';
import RouteIcon from '@mui/icons-material/Route';
import TuneIcon from '@mui/icons-material/Tune';
import MapIcon from '@mui/icons-material/Map';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import { useSupervisionSchedule } from '../hooks/useSupervisionSchedule';
import { SupervisionRouteMap } from '../components/SupervisionRouteMap';
import { DAY_META, formatYmd } from '../services/supervisionAlgorithm';
import {
  DayOfWeekIndex,
  DaySchedule,
  SupervisionObraItem,
} from '../types/supervision.types';

function formatUrgencyBadge(item: SupervisionObraItem): {
  label: string;
  bg: string;
  color: string;
} {
  if (item.hasTerminoCampo && item.diasSinSupervisar !== null) {
    const d = item.diasSinSupervisar;
    if (d >= 15) {
      return { label: `${d}d en campo`, bg: '#fee2e2', color: '#b91c1c' };
    }
    if (d >= 7) {
      return { label: `${d}d en campo`, bg: '#fef3c7', color: '#b45309' };
    }
    return { label: d === 0 ? 'Hoy en campo' : `${d}d en campo`, bg: '#ecfdf5', color: '#047857' };
  }

  if (item.diasParaVencerse >= 999) {
    return { label: 'En proceso', bg: '#f1f5f9', color: '#475569' };
  }
  if (item.diasParaVencerse < 0) {
    return {
      label: `Vencida (${Math.abs(item.diasParaVencerse)}d)`,
      bg: '#fee2e2',
      color: '#b91c1c',
    };
  }
  if (item.diasParaVencerse <= 2) {
    return {
      label: item.diasParaVencerse === 0 ? 'Vence hoy' : `En ${item.diasParaVencerse}d`,
      bg: '#fee2e2',
      color: '#b91c1c',
    };
  }
  if (item.diasParaVencerse <= 7) {
    return {
      label: `En ${item.diasParaVencerse}d`,
      bg: '#fef3c7',
      color: '#b45309',
    };
  }
  return {
    label: `En ${item.diasParaVencerse}d`,
    bg: '#ecfdf5',
    color: '#047857',
  };
}

function formatProximityLabel(item: SupervisionObraItem): string {
  if (item.stopOrder === 1) return 'Inicio de ruta';
  if (item.distanceSource === 'gps' && item.distanceFromPrevKm !== null) {
    return `+${item.distanceFromPrevKm} km`;
  }
  if (item.distanceSource === 'poblacion') return 'Misma población';
  if (item.distanceSource === 'municipio') return 'Mismo municipio';
  if (item.distanceSource === 'area') return 'Misma área';
  return 'Sin GPS';
}

export default function SupervisionPage() {
  const {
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
    setRadiusKm,
    setMaxPerDay,
    setIncludeEnProceso,
    moveObraToDay,
    resetWeekOverrides,
    markAsSupervised,
    refresh,
  } = useSupervisionSchedule();

  const [selectedMapDay, setSelectedMapDay] = useState<DayOfWeekIndex | 'ALL'>('ALL');
  const [showMap, setShowMap] = useState<boolean>(true);
  const [showFilters, setShowFilters] = useState<boolean>(true);

  const [supervisingItem, setSupervisingItem] = useState<SupervisionObraItem | null>(null);
  const [supervisionDate, setSupervisionDate] = useState<string>(() => formatYmd(new Date()));
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info';
  }>({ open: false, message: '', severity: 'success' });

  const weekdays = schedule.days.filter((d) => !d.isWeekend);
  const weekendDays = schedule.days.filter((d) => d.isWeekend);

  const handleOpenSuperviseModal = (item: SupervisionObraItem, suggestedDayKey?: string) => {
    setSupervisingItem(item);
    setSupervisionDate(suggestedDayKey || formatYmd(new Date()));
  };

  const handleConfirmSupervision = async () => {
    if (!supervisingItem || !supervisionDate) return;
    const ok = await markAsSupervised(supervisingItem.obra, supervisionDate);
    if (ok) {
      setSnackbar({
        open: true,
        message: `Supervisión registrada (${supervisionDate}) para ${supervisingItem.obra.at || supervisingItem.obra.solicitudPo}.`,
        severity: 'success',
      });
      setSupervisingItem(null);
    } else {
      setSnackbar({
        open: true,
        message: 'No se pudo guardar la fecha de supervisión. Intenta de nuevo.',
        severity: 'error',
      });
    }
  };

  const handleResetOverrides = () => {
    resetWeekOverrides();
    setSnackbar({
      open: true,
      message: 'Semana re-optimizada por cercanía geográfica.',
      severity: 'info',
    });
  };

  const renderDayCard = (day: DaySchedule) => {
    const isMapFocused = selectedMapDay === day.dayIndex;

    return (
      <Paper
        key={day.dayKey}
        elevation={0}
        sx={{
          borderRadius: 3,
          border: day.isToday
            ? `2px solid ${day.color}`
            : isMapFocused
              ? `2px solid ${day.color}`
              : '1px solid #e2e8f0',
          bgcolor: day.isWeekend && !day.isActiveForAuto && day.items.length === 0 ? '#f8fafc' : '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'box-shadow 0.2s ease, border-color 0.2s ease',
          '&:hover': {
            boxShadow: '0 6px 20px rgba(15, 23, 42, 0.06)',
          },
        }}
      >
        {/* Franja de color del día */}
        <Box sx={{ height: 5, bgcolor: day.color, opacity: day.isActiveForAuto || day.items.length > 0 ? 1 : 0.35 }} />

        {/* Encabezado del día */}
        <Box
          onClick={() =>
            setSelectedMapDay((prev) => (prev === day.dayIndex ? 'ALL' : day.dayIndex))
          }
          sx={{
            px: 1.75,
            py: 1.4,
            borderBottom: '1px solid #f1f5f9',
            cursor: 'pointer',
            bgcolor: isMapFocused ? `${day.color}0D` : 'transparent',
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Box>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                  {day.dayName}
                </Typography>
                {day.isToday && (
                  <Chip
                    label="Hoy"
                    size="small"
                    sx={{
                      height: 20,
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      bgcolor: day.color,
                      color: '#ffffff',
                    }}
                  />
                )}
              </Stack>
              <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>
                {day.dateDisplay}
                {day.isWeekend && !day.isActiveForAuto ? ' · Solo manual' : ''}
              </Typography>
            </Box>

            <Chip
              label={`${day.items.length}`}
              size="small"
              sx={{
                fontWeight: 800,
                minWidth: 30,
                bgcolor: day.items.length > 0 ? `${day.color}1A` : '#f1f5f9',
                color: day.items.length > 0 ? day.color : '#94a3b8',
              }}
            />
          </Stack>

          {/* Resumen de cluster y km */}
          {day.items.length > 0 && (
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1 }} spacing={1}>
              <Typography
                variant="caption"
                noWrap
                title={day.clusterLabel}
                sx={{ color: '#334155', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 0.4 }}
              >
                <PlaceIcon sx={{ fontSize: 14, color: day.color }} />
                {day.clusterLabel}
              </Typography>
              {day.totalKm > 0 && (
                <Chip
                  size="small"
                  label={`${day.totalKm} km`}
                  sx={{
                    height: 20,
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    bgcolor: '#f1f5f9',
                    color: '#334155',
                  }}
                />
              )}
            </Stack>
          )}
        </Box>

        {/* Lista de obras del día */}
        <Box sx={{ p: 1.5, flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          {day.items.length === 0 ? (
            <Box
              sx={{
                py: 3,
                px: 1.5,
                textAlign: 'center',
                borderRadius: 2,
                border: '1px dashed #e2e8f0',
                bgcolor: '#fafbfc',
                my: 'auto',
              }}
            >
              <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', fontWeight: 500 }}>
                {day.isActiveForAuto
                  ? 'Sin obras asignadas este día'
                  : 'Día libre (puedes mover obras aquí manualmente)'}
              </Typography>
            </Box>
          ) : (
            day.items.map((item) => {
              const urgency = formatUrgencyBadge(item);
              const proxLabel = formatProximityLabel(item);
              const isSaving = savingId === item.obra.id;

              return (
                <Box
                  key={item.obra.id}
                  sx={{
                    p: 1.25,
                    borderRadius: 2,
                    border: '1px solid #e2e8f0',
                    bgcolor: '#ffffff',
                    position: 'relative',
                    transition: 'border-color 0.15s ease',
                    '&:hover': { borderColor: day.color },
                  }}
                >
                  {/* Fila superior: parada + AT/Obra + urgencia */}
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={0.75}>
                    <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
                      <Box
                        sx={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          bgcolor: day.color,
                          color: '#ffffff',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {item.stopOrder}
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          variant="body2"
                          noWrap
                          title={`${item.obra.at || ''} ${item.obra.obra || ''}`}
                          sx={{ fontWeight: 800, color: '#0f172a', fontSize: '0.84rem', lineHeight: 1.2 }}
                        >
                          {item.obra.at || item.obra.solicitudPo}
                          {item.obra.obra ? ` · ${item.obra.obra}` : ''}
                        </Typography>
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{ color: '#64748b', display: 'block', fontSize: '0.71rem' }}
                        >
                          {item.obra.solicitudPo}
                        </Typography>
                      </Box>
                    </Stack>

                    <Chip
                      label={urgency.label}
                      size="small"
                      sx={{
                        height: 20,
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        bgcolor: urgency.bg,
                        color: urgency.color,
                        flexShrink: 0,
                      }}
                    />
                  </Stack>

                  {/* Ubicación y descripción breve */}
                  <Typography
                    variant="caption"
                    sx={{
                      display: 'block',
                      color: '#334155',
                      fontWeight: 600,
                      mt: 0.75,
                      fontSize: '0.74rem',
                    }}
                  >
                    📍 {[item.obra.municipio, item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin municipio'}
                  </Typography>

                  {/* Fecha término en campo y descripción breve */}
                  {item.obra.fechaTerminoCampo && (
                    <Typography
                      variant="caption"
                      sx={{
                        display: 'block',
                        color: '#0f766e',
                        fontWeight: 600,
                        mt: 0.35,
                        fontSize: '0.71rem',
                      }}
                    >
                      🗓 Término campo: {item.obra.fechaTerminoCampo}
                    </Typography>
                  )}

                  {item.obra.rd && (
                    <Typography
                      variant="caption"
                      sx={{
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        color: '#64748b',
                        fontSize: '0.71rem',
                        mt: 0.25,
                      }}
                      title={item.obra.rd}
                    >
                      {item.obra.rd}
                    </Typography>
                  )}

                  {/* Badges de proximidad / estatus / manual */}
                  <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.85 }}>
                    <Chip
                      label={proxLabel}
                      size="small"
                      sx={{
                        height: 19,
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        bgcolor: item.stopOrder === 1 ? '#eff6ff' : '#f0fdf4',
                        color: item.stopOrder === 1 ? '#1d4ed8' : '#15803d',
                      }}
                    />
                    {!item.hasTerminoCampo && (
                      <Chip
                        label="EN PROCESO"
                        size="small"
                        sx={{
                          height: 19,
                          fontSize: '0.64rem',
                          fontWeight: 700,
                          bgcolor: '#e0f2fe',
                          color: '#0369a1',
                        }}
                      />
                    )}
                    {item.isManualOverride && (
                      <Chip
                        label="Manual"
                        size="small"
                        sx={{
                          height: 19,
                          fontSize: '0.64rem',
                          fontWeight: 700,
                          bgcolor: '#f3e8ff',
                          color: '#7e22ce',
                        }}
                      />
                    )}
                  </Stack>

                  <Divider sx={{ my: 1 }} />

                  {/* Acciones de la tarjeta: Mover de día + Marcar supervisada */}
                  <Stack direction="row" spacing={0.75} alignItems="center" justifyContent="space-between">
                    <Select
                      size="small"
                      value={day.dayIndex}
                      onChange={(e) =>
                        moveObraToDay(item.obra.id, Number(e.target.value) as DayOfWeekIndex)
                      }
                      aria-label="Mover obra de día"
                      sx={{
                        fontSize: '0.72rem',
                        height: 28,
                        minWidth: 96,
                        borderRadius: 1.5,
                        '& .MuiSelect-select': { py: 0.35, px: 1 },
                      }}
                    >
                      {DAY_META.map((d) => (
                        <MenuItem key={d.dayIndex} value={d.dayIndex} sx={{ fontSize: '0.8rem' }}>
                          {d.dayName}
                        </MenuItem>
                      ))}
                    </Select>

                    <Tooltip title="Registrar fecha de supervisión">
                      <span>
                        <Button
                          size="small"
                          variant="contained"
                          disabled={isSaving}
                          onClick={() => handleOpenSuperviseModal(item, day.dayKey)}
                          startIcon={
                            isSaving ? (
                              <CircularProgress size={13} color="inherit" />
                            ) : (
                              <CheckCircleOutlineIcon sx={{ fontSize: 15 }} />
                            )
                          }
                          sx={{
                            bgcolor: '#008E60',
                            '&:hover': { bgcolor: '#00724d' },
                            textTransform: 'none',
                            fontWeight: 700,
                            fontSize: '0.72rem',
                            py: 0.35,
                            px: 1.1,
                            minHeight: 28,
                            borderRadius: 1.5,
                          }}
                        >
                          Supervisada
                        </Button>
                      </span>
                    </Tooltip>
                  </Stack>
                </Box>
              );
            })
          )}
        </Box>

        {/* Footer del día: abrir ruta completa en Google Maps */}
        {day.googleMapsUrl && (
          <Box sx={{ px: 1.5, pb: 1.5, pt: 0.25 }}>
            <Button
              fullWidth
              size="small"
              variant="outlined"
              component="a"
              href={day.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              startIcon={<DirectionsIcon sx={{ fontSize: 16 }} />}
              sx={{
                borderColor: day.color,
                color: day.color,
                fontWeight: 700,
                textTransform: 'none',
                fontSize: '0.76rem',
                borderRadius: 2,
                '&:hover': {
                  borderColor: day.color,
                  bgcolor: `${day.color}12`,
                },
              }}
            >
              Abrir ruta en Google Maps
            </Button>
          </Box>
        )}
      </Paper>
    );
  };

  return (
    <Box sx={{ pb: 4 }}>
      {/* Encabezado principal */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', md: 'center' }}
        spacing={2}
        sx={{ mb: 2.5 }}
      >
        <Box>
          <Stack direction="row" spacing={1.25} alignItems="center">
            <CalendarMonthIcon sx={{ color: '#008E60', fontSize: 30 }} />
            <Typography variant="h5" sx={{ fontWeight: 850, color: '#0f172a', letterSpacing: '-0.01em' }}>
              Calendario de Supervisión
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ color: '#64748b', mt: 0.4 }}>
            Agrupa por cercanía geográfica las obras terminadas en campo que aún no tienen fecha de supervisión y se renueva cada semana.
          </Typography>
        </Box>

        {/* Navegación de semana y acciones rápidas */}
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Paper
            elevation={0}
            sx={{
              display: 'flex',
              alignItems: 'center',
              border: '1px solid #cbd5e1',
              borderRadius: 2,
              bgcolor: '#ffffff',
              px: 0.5,
            }}
          >
            <Tooltip title="Semana anterior">
              <IconButton size="small" onClick={goToPrevWeek}>
                <ChevronLeftIcon />
              </IconButton>
            </Tooltip>
            <Typography
              variant="body2"
              sx={{ fontWeight: 800, color: '#0f172a', px: 1.25, minWidth: 165, textAlign: 'center' }}
            >
              {schedule.weekLabel}
            </Typography>
            <Tooltip title="Siguiente semana">
              <IconButton size="small" onClick={goToNextWeek}>
                <ChevronRightIcon />
              </IconButton>
            </Tooltip>
          </Paper>

          {weekOffset !== 0 && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<TodayIcon />}
              onClick={goToCurrentWeek}
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
            >
              Hoy
            </Button>
          )}

          <Tooltip title="Deshacer ajustes manuales de esta semana y recalcular por cercanía">
            <span>
              <Button
                size="small"
                variant={hasManualOverrides ? 'contained' : 'outlined'}
                color={hasManualOverrides ? 'secondary' : 'inherit'}
                startIcon={<AutoFixHighIcon />}
                onClick={handleResetOverrides}
                disabled={!hasManualOverrides}
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
              >
                Re-optimizar semana
              </Button>
            </span>
          </Tooltip>

          <Tooltip title="Recargar obras">
            <IconButton
              onClick={refresh}
              disabled={loading}
              sx={{
                border: '1px solid #cbd5e1',
                borderRadius: 2,
                bgcolor: '#ffffff',
              }}
            >
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {/* Tarjetas resumen KPI */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, 1fr)',
            md: 'repeat(4, 1fr)',
          },
          gap: 1.75,
          mb: 2.5,
        }}
      >
        <Card elevation={0} sx={{ borderRadius: 3, border: '1px solid #e2e8f0' }}>
          <CardContent sx={{ py: 1.75, '&:last-child': { pb: 1.75 } }}>
            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
              SIN FECHA DE SUPERVISIÓN
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 850, color: '#0f172a', mt: 0.25 }}>
              {schedule.totalPending}
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              {config.includeEnProceso
                ? 'Término en campo + En proceso'
                : 'Terminadas en campo sin supervisión'}
            </Typography>
          </CardContent>
        </Card>

        <Card elevation={0} sx={{ borderRadius: 3, border: '1px solid #e2e8f0' }}>
          <CardContent sx={{ py: 1.75, '&:last-child': { pb: 1.75 } }}>
            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
              PROGRAMADAS ESTA SEMANA
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 850, color: '#008E60', mt: 0.25 }}>
              {schedule.totalScheduled}
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              En {schedule.days.filter((d) => d.items.length > 0).length} día(s) con ruta
            </Typography>
          </CardContent>
        </Card>

        <Card elevation={0} sx={{ borderRadius: 3, border: '1px solid #e2e8f0' }}>
          <CardContent sx={{ py: 1.75, '&:last-child': { pb: 1.75 } }}>
            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
              RECORRIDO ESTIMADO (GPS)
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="baseline" sx={{ mt: 0.25 }}>
              <Typography variant="h4" sx={{ fontWeight: 850, color: '#2563eb' }}>
                {schedule.totalKm}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#64748b' }}>
                km
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              Radio de cercanía: {config.radiusKm} km
            </Typography>
          </CardContent>
        </Card>

        <Card
          elevation={0}
          sx={{
            borderRadius: 3,
            border: schedule.overflow.length > 0 ? '1px solid #fbbf24' : '1px solid #e2e8f0',
            bgcolor: schedule.overflow.length > 0 ? '#fffbeb' : '#ffffff',
          }}
        >
          <CardContent sx={{ py: 1.75, '&:last-child': { pb: 1.75 } }}>
            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
              PARA SIGUIENTE SEMANA
            </Typography>
            <Typography
              variant="h4"
              sx={{
                fontWeight: 850,
                color: schedule.overflow.length > 0 ? '#b45309' : '#64748b',
                mt: 0.25,
              }}
            >
              {schedule.overflow.length}
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              {schedule.overflow.length > 0
                ? 'Capacidad semanal alcanzada'
                : 'Todas caben esta semana'}
            </Typography>
          </CardContent>
        </Card>
      </Box>

      {/* Panel de configuración del algoritmo */}
      <Paper
        elevation={0}
        sx={{
          borderRadius: 3,
          border: '1px solid #e2e8f0',
          mb: 2.5,
          overflow: 'hidden',
          bgcolor: '#ffffff',
        }}
      >
        <Box
          sx={{
            px: 2.5,
            py: 1.25,
            bgcolor: '#f8fafc',
            borderBottom: showFilters ? '1px solid #e2e8f0' : 'none',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <TuneIcon sx={{ fontSize: 19, color: '#008E60' }} />
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
              Parámetros de Optimización por Cercanía
            </Typography>
          </Stack>

          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="text"
              startIcon={<MapIcon />}
              onClick={() => setShowMap((v) => !v)}
              sx={{ textTransform: 'none', fontWeight: 700, color: '#334155' }}
            >
              {showMap ? 'Ocultar mapa' : 'Mostrar mapa'}
            </Button>
            <Button
              size="small"
              variant="text"
              onClick={() => setShowFilters((v) => !v)}
              sx={{ textTransform: 'none', fontWeight: 700, color: '#008E60' }}
            >
              {showFilters ? 'Ocultar ajustes' : 'Mostrar ajustes'}
            </Button>
          </Stack>
        </Box>

        <Collapse in={showFilters}>
          <Box
            sx={{
              p: 2.5,
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                md: '1.4fr 1fr 0.7fr 1fr',
              },
              gap: 2.5,
              alignItems: 'center',
            }}
          >
            {/* Días activos para auto-programación */}
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 800, color: '#334155', display: 'block', mb: 0.75 }}>
                DÍAS ACTIVOS PARA ASIGNACIÓN AUTOMÁTICA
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
              <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                Por defecto Lunes a Viernes; Sáb y Dom siguen visibles abajo.
              </Typography>
            </Box>

            {/* Radio de cercanía */}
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

            {/* Máximo por día */}
            <FormControl size="small" fullWidth>
              <InputLabel id="max-per-day-label">Máx. obras / día</InputLabel>
              <Select
                labelId="max-per-day-label"
                label="Máx. obras / día"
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

            {/* Switch incluir obras EN PROCESO sin término en campo */}
            <Box>
              <FormControlLabel
                control={
                  <Switch
                    checked={config.includeEnProceso}
                    onChange={(e) => setIncludeEnProceso(e.target.checked)}
                    color="success"
                  />
                }
                label={
                  <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a', fontSize: '0.82rem' }}>
                    Incluir EN PROCESO sin término en campo
                  </Typography>
                }
              />
              <Typography variant="caption" sx={{ color: '#64748b', display: 'block', pl: 1 }}>
                Desactivado: solo obras con fecha de término en campo y sin supervisión.
              </Typography>
            </Box>
          </Box>
        </Collapse>
      </Paper>

      {/* Estado de carga o vacío */}
      {loading ? (
        <Box sx={{ py: 8, textAlign: 'center' }}>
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
              sx={{ mb: 2.5, borderRadius: 2.5, fontWeight: 600 }}
            >
              ¡Excelente! No hay obras pendientes sin fecha de supervisión con los filtros actuales.
            </Alert>
          )}

          {/* Mapa interactivo de rutas */}
          <Collapse in={showMap} unmountOnExit={false}>
            <Box sx={{ mb: 3 }}>
              <SupervisionRouteMap
                days={schedule.days}
                selectedDayIndex={selectedMapDay}
                onSelectDay={setSelectedMapDay}
              />
            </Box>
          </Collapse>

          {/* Calendario Lunes a Viernes (5 columnas en escritorio) */}
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
            <RouteIcon sx={{ color: '#008E60', fontSize: 20 }} />
            <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
              Jornada Regular (Lunes a Viernes)
            </Typography>
          </Stack>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                md: 'repeat(3, 1fr)',
                xl: 'repeat(5, 1fr)',
              },
              gap: 1.75,
              mb: 3,
              alignItems: 'stretch',
            }}
          >
            {weekdays.map(renderDayCard)}
          </Box>

          {/* Fin de semana (Sábado y Domingo siempre visibles) */}
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
            <CalendarMonthIcon sx={{ color: '#0891b2', fontSize: 20 }} />
            <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
              Fin de Semana (Sábado y Domingo)
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              Disponibles para reprogramación manual o activables arriba en el algoritmo
            </Typography>
          </Stack>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
              },
              gap: 1.75,
              mb: schedule.overflow.length > 0 ? 3 : 0,
            }}
          >
            {weekendDays.map(renderDayCard)}
          </Box>

          {/* Obras excedentes (capacidad semanal llena) */}
          {schedule.overflow.length > 0 && (
            <Paper
              elevation={0}
              sx={{
                p: 2.5,
                borderRadius: 3,
                border: '1px solid #fcd34d',
                bgcolor: '#fffbeb',
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <WarningAmberIcon sx={{ color: '#d97706' }} />
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#92400e' }}>
                  Pendientes sin cupo esta semana ({schedule.overflow.length})
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ color: '#92400e', mb: 2 }}>
                Se alcanzó el límite de {config.maxPerDay} obras por día activo. Puedes aumentar el máximo diario, activar fin de semana o asignar manualmente cualquier obra a un día:
              </Typography>

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' },
                  gap: 1.25,
                }}
              >
                {schedule.overflow.map((item) => {
                  const urgency = formatUrgencyBadge(item);
                  return (
                    <Paper
                      key={item.obra.id}
                      elevation={0}
                      sx={{ p: 1.5, borderRadius: 2, border: '1px solid #fde68a', bgcolor: '#ffffff' }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Typography variant="body2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                          {item.obra.at || item.obra.solicitudPo}
                          {item.obra.obra ? ` · ${item.obra.obra}` : ''}
                        </Typography>
                        <Chip
                          label={urgency.label}
                          size="small"
                          sx={{ height: 20, fontSize: '0.66rem', fontWeight: 700, bgcolor: urgency.bg, color: urgency.color }}
                        />
                      </Stack>
                      <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.4 }}>
                        📍 {[item.obra.municipio, item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación'}
                      </Typography>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.25 }}>
                        <Select
                          size="small"
                          displayEmpty
                          value=""
                          onChange={(e) => {
                            if (e.target.value !== '') {
                              moveObraToDay(item.obra.id, Number(e.target.value) as DayOfWeekIndex);
                            }
                          }}
                          sx={{ fontSize: '0.75rem', height: 30, flexGrow: 1 }}
                        >
                          <MenuItem value="" disabled>
                            Asignar a un día...
                          </MenuItem>
                          {DAY_META.map((d) => (
                            <MenuItem key={d.dayIndex} value={d.dayIndex}>
                              {d.dayName}
                            </MenuItem>
                          ))}
                        </Select>
                        <Button
                          size="small"
                          variant="outlined"
                          color="success"
                          onClick={() => handleOpenSuperviseModal(item)}
                          sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.73rem', height: 30 }}
                        >
                          Supervisada
                        </Button>
                      </Stack>
                    </Paper>
                  );
                })}
              </Box>
            </Paper>
          )}
        </>
      )}

      {/* Modal para registrar fecha de supervisión */}
      <Dialog
        open={Boolean(supervisingItem)}
        onClose={() => (savingId ? undefined : setSupervisingItem(null))}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>Registrar Supervisión</DialogTitle>
        <DialogContent>
          {supervisingItem && (
            <Stack spacing={2} sx={{ mt: 0.5 }}>
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                  {supervisingItem.obra.at || supervisingItem.obra.solicitudPo}
                  {supervisingItem.obra.obra ? ` · ${supervisingItem.obra.obra}` : ''}
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                  {supervisingItem.obra.solicitudPo}
                </Typography>
                <Typography variant="caption" sx={{ color: '#334155', display: 'block', mt: 0.5 }}>
                  📍 {[supervisingItem.obra.municipio, supervisingItem.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación'}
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
            onClick={() => setSupervisingItem(null)}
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
        autoHideDuration={4000}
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
