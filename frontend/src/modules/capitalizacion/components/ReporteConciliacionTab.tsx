import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Box,
  Button,
  Chip,
  IconButton,
  Popover,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import { obrasService } from '../../obras/services/obras.service';
import { Obra } from '../../obras/types/obra.types';
import ReusableTable, { Column } from '../../../components/Table/ReusableTable';

interface ConciliacionRow extends Obra {
  fechaTerminoSistema: string;
  fechaConciliacion: string;
  conciliacionAnio: number;
  conciliacionMes: number;
  oficioDisplay: string;
}

const MESES: Array<{ value: number; label: string; short: string }> = [
  { value: 0, label: 'Todo el año', short: 'Todos' },
  { value: 1, label: 'Enero', short: 'Ene' },
  { value: 2, label: 'Febrero', short: 'Feb' },
  { value: 3, label: 'Marzo', short: 'Mar' },
  { value: 4, label: 'Abril', short: 'Abr' },
  { value: 5, label: 'Mayo', short: 'May' },
  { value: 6, label: 'Junio', short: 'Jun' },
  { value: 7, label: 'Julio', short: 'Jul' },
  { value: 8, label: 'Agosto', short: 'Ago' },
  { value: 9, label: 'Septiembre', short: 'Sep' },
  { value: 10, label: 'Octubre', short: 'Oct' },
  { value: 11, label: 'Noviembre', short: 'Nov' },
  { value: 12, label: 'Diciembre', short: 'Dic' },
];

/** Parsea fechaFinConstruccion en hora local (soporta YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD y DD/MM/YYYY) */
function parseLocalDate(raw?: string): Date | null {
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
  if (isNaN(d.getTime())) return null;
  return d;
}

function addDaysLocal(date: Date, days: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + days);
  return result;
}

function formatYmd(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const ReporteConciliacionTab: React.FC = () => {
  const now = new Date();
  const [allObras, setAllObras] = useState<Obra[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [pickerAnchor, setPickerAnchor] = useState<HTMLElement | null>(null);

  const fetchAllObras = useCallback(async () => {
    setLoading(true);
    try {
      const data = await obrasService.getAll();
      setAllObras(data || []);
    } catch (err) {
      console.error('Error cargando obras para reporte de conciliación:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllObras();
  }, [fetchAllObras]);

  // Calcular Fecha de Conciliación = fechaFinConstruccion + 20 días naturales (ignorando fechaTerminoCampo)
  const obrasConConciliacion = useMemo<ConciliacionRow[]>(() => {
    const rows: ConciliacionRow[] = [];

    for (const obra of allObras) {
      if (obra.estatus === 'CANCELADA') continue;

      const rawFechaTermino = obra.fechaFinConstruccion
        ? String(obra.fechaFinConstruccion).trim()
        : '';
      if (!rawFechaTermino) continue;

      const parsedTermino = parseLocalDate(rawFechaTermino);
      if (!parsedTermino) continue;

      const fechaConcDate = addDaysLocal(parsedTermino, 20);
      const padding = obra.oficioConsecutivo
        ? String(obra.oficioConsecutivo).padStart(4, '0')
        : '';
      const oficioDisplay =
        obra.numeroOficio ||
        (padding ? `CONS. ZONA -${padding}/${obra.anio || parsedTermino.getFullYear()}` : '') ||
        obra.oficio ||
        '-';

      rows.push({
        ...obra,
        fechaTerminoSistema: formatYmd(parsedTermino),
        fechaConciliacion: formatYmd(fechaConcDate),
        conciliacionAnio: fechaConcDate.getFullYear(),
        conciliacionMes: fechaConcDate.getMonth() + 1,
        oficioDisplay,
      });
    }

    return rows.sort((a, b) => a.fechaConciliacion.localeCompare(b.fechaConciliacion));
  }, [allObras]);

  // Años disponibles dinámicamente (incluyendo año actual y años encontrados)
  const availableYears = useMemo<number[]>(() => {
    const yearsSet = new Set<number>([now.getFullYear()]);
    for (const row of obrasConConciliacion) {
      yearsSet.add(row.conciliacionAnio);
    }
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [obrasConConciliacion, now]);

  // Obras filtradas por Año y Mes de Fecha de Conciliación
  const filteredRows = useMemo<ConciliacionRow[]>(() => {
    return obrasConConciliacion.filter((row) => {
      if (row.conciliacionAnio !== selectedYear) return false;
      if (selectedMonth !== 0 && row.conciliacionMes !== selectedMonth) return false;
      return true;
    });
  }, [obrasConConciliacion, selectedYear, selectedMonth]);

  const totalCount = filteredRows.length;

  const monthLabel = MESES.find((m) => m.value === selectedMonth)?.label || 'Todos';
  const monthSlug =
    selectedMonth === 0
      ? 'todos'
      : monthLabel
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();

  const columns: Column<ConciliacionRow>[] = [
    { key: 'solicitudPo', label: 'Solicitud/PO' },
    { key: 'at', label: 'AT' },
    { key: 'obra', label: 'Obra' },
    { key: 'anio', label: 'Año' },
    { key: 'activo', label: 'Activo' },
    { key: 'orden', label: 'Orden' },
    { key: 'fechaAsignacion', label: 'Fecha de Inicio' },
    { key: 'fechaTerminoSistema', label: 'Fecha de Término' },
    {
      key: 'estatus',
      label: 'Status',
      render: (row) => {
        const isCap = row.estatus === 'CAPITALIZADA';
        return (
          <span
            style={{
              backgroundColor: isCap ? '#dcfce7' : '#ffedd5',
              color: isCap ? '#166534' : '#9a3412',
              padding: '3px 8px',
              borderRadius: '8px',
              fontWeight: 700,
              fontSize: '0.78rem',
            }}
          >
            {row.estatus}
          </span>
        );
      },
    },
  ];

  const handleStepMonth = (delta: -1 | 1) => {
    if (selectedMonth === 0) {
      setSelectedYear((y) => y + delta);
      return;
    }
    let nextMonth = selectedMonth + delta;
    let nextYear = selectedYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setSelectedYear(nextYear);
    setSelectedMonth(nextMonth);
  };

  const monthCountsByYear = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const row of obrasConConciliacion) {
      if (row.conciliacionAnio === selectedYear) {
        counts[row.conciliacionMes] = (counts[row.conciliacionMes] || 0) + 1;
      }
    }
    return counts;
  }, [obrasConConciliacion, selectedYear]);

  const pickerOpen = Boolean(pickerAnchor);
  const periodDisplay =
    selectedMonth === 0 ? `Todo ${selectedYear}` : `${monthLabel} ${selectedYear}`;

  const periodoToolbar = (
    <Stack
      direction="row"
      spacing={1.25}
      alignItems="center"
      justifyContent="space-between"
      sx={{ width: '100%', flexWrap: 'wrap', gap: 1 }}
    >
      {/* Selector compacto de Periodo: ‹ | 📅 Mes Año ▾ | › */}
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          height: 38,
          borderRadius: '10px',
          border: pickerOpen ? '1.5px solid #008E60' : '1px solid #cbd5e1',
          bgcolor: '#f8fafc',
          overflow: 'hidden',
          transition: 'border-color 0.18s ease',
        }}
      >
        <Tooltip title={selectedMonth === 0 ? 'Año anterior' : 'Mes anterior'}>
          <IconButton
            size="small"
            onClick={() => handleStepMonth(-1)}
            sx={{ borderRadius: 0, height: '100%', px: 0.75, color: '#475569', '&:hover': { bgcolor: '#e2e8f0' } }}
          >
            <ChevronLeftIcon fontSize="small" />
          </IconButton>
        </Tooltip>

        <Box sx={{ width: '1px', height: 20, bgcolor: '#e2e8f0' }} />

        <Button
          size="small"
          onClick={(e) => setPickerAnchor(e.currentTarget)}
          startIcon={<CalendarMonthIcon sx={{ fontSize: 16, color: '#008E60' }} />}
          endIcon={
            <KeyboardArrowDownIcon
              sx={{
                fontSize: 17,
                color: '#64748b',
                transform: pickerOpen ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.18s ease',
              }}
            />
          }
          sx={{
            height: '100%',
            px: 1.5,
            borderRadius: 0,
            textTransform: 'none',
            fontWeight: 700,
            fontSize: '0.82rem',
            color: '#0f172a',
            minWidth: 162,
            '&:hover': { bgcolor: '#f1f5f9' },
          }}
        >
          {periodDisplay}
        </Button>

        <Box sx={{ width: '1px', height: 20, bgcolor: '#e2e8f0' }} />

        <Tooltip title={selectedMonth === 0 ? 'Año siguiente' : 'Mes siguiente'}>
          <IconButton
            size="small"
            onClick={() => handleStepMonth(1)}
            sx={{ borderRadius: 0, height: '100%', px: 0.75, color: '#475569', '&:hover': { bgcolor: '#e2e8f0' } }}
          >
            <ChevronRightIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>

      {/* Popover compacto con cuadrícula 3x4 de meses (sin lista gigante) */}
      <Popover
        open={pickerOpen}
        anchorEl={pickerAnchor}
        onClose={() => setPickerAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        PaperProps={{
          sx: {
            mt: 0.75,
            p: 1.75,
            width: 280,
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
            bgcolor: '#ffffff',
          },
        }}
      >
        {/* Selector de Año */}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.25 }}>
          <IconButton
            size="small"
            onClick={() => setSelectedYear((y) => y - 1)}
            sx={{ border: '1px solid #e2e8f0', borderRadius: '8px', width: 28, height: 28 }}
          >
            <ChevronLeftIcon sx={{ fontSize: 17 }} />
          </IconButton>

          <Stack direction="row" spacing={0.5} alignItems="center">
            {availableYears.length <= 3 ? (
              availableYears.map((yr) => {
                const active = yr === selectedYear;
                return (
                  <Button
                    key={yr}
                    size="small"
                    onClick={() => setSelectedYear(yr)}
                    sx={{
                      minWidth: 0,
                      px: 1.1,
                      py: 0.3,
                      borderRadius: '8px',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      bgcolor: active ? '#ecfdf5' : 'transparent',
                      color: active ? '#008E60' : '#475569',
                      '&:hover': { bgcolor: '#ecfdf5' },
                    }}
                  >
                    {yr}
                  </Button>
                );
              })
            ) : (
              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                {selectedYear}
              </Typography>
            )}
          </Stack>

          <IconButton
            size="small"
            onClick={() => setSelectedYear((y) => y + 1)}
            sx={{ border: '1px solid #e2e8f0', borderRadius: '8px', width: 28, height: 28 }}
          >
            <ChevronRightIcon sx={{ fontSize: 17 }} />
          </IconButton>
        </Box>

        {/* Cuadrícula 3x4 de meses */}
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0.75 }}>
          {MESES.filter((m) => m.value > 0).map((m) => {
            const isSelected = selectedMonth === m.value;
            const count = monthCountsByYear[m.value] || 0;
            return (
              <Button
                key={m.value}
                size="small"
                onClick={() => {
                  setSelectedMonth(m.value);
                  setPickerAnchor(null);
                }}
                sx={{
                  textTransform: 'none',
                  borderRadius: '9px',
                  py: 0.75,
                  px: 0.5,
                  fontWeight: isSelected ? 800 : 600,
                  fontSize: '0.78rem',
                  display: 'flex',
                  flexDirection: 'column',
                  lineHeight: 1.15,
                  bgcolor: isSelected ? '#008E60' : '#f8fafc',
                  color: isSelected ? '#ffffff' : count > 0 ? '#0f172a' : '#94a3b8',
                  border: isSelected ? '1px solid #008E60' : '1px solid #e2e8f0',
                  '&:hover': {
                    bgcolor: isSelected ? '#007650' : '#ecfdf5',
                    borderColor: '#008E60',
                  },
                }}
              >
                <span>{m.short}</span>
                {count > 0 && (
                  <span
                    style={{
                      fontSize: '0.64rem',
                      fontWeight: 700,
                      opacity: isSelected ? 0.9 : 0.7,
                      marginTop: 2,
                    }}
                  >
                    {count}
                  </span>
                )}
              </Button>
            );
          })}
        </Box>

        {/* Acciones rápidas abajo */}
        <Stack direction="row" spacing={1} sx={{ mt: 1.25, pt: 1.25, borderTop: '1px solid #f1f5f9' }}>
          <Button
            size="small"
            fullWidth
            variant={selectedMonth === 0 ? 'contained' : 'outlined'}
            onClick={() => {
              setSelectedMonth(0);
              setPickerAnchor(null);
            }}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '0.75rem',
              borderRadius: '8px',
              ...(selectedMonth === 0
                ? { bgcolor: '#008E60', '&:hover': { bgcolor: '#007650' } }
                : { borderColor: '#cbd5e1', color: '#334155', '&:hover': { borderColor: '#008E60', color: '#008E60' } }),
            }}
          >
            Todo {selectedYear}
          </Button>
          <Button
            size="small"
            fullWidth
            variant="text"
            onClick={() => {
              setSelectedYear(now.getFullYear());
              setSelectedMonth(now.getMonth() + 1);
              setPickerAnchor(null);
            }}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '0.75rem',
              borderRadius: '8px',
              color: '#008E60',
              '&:hover': { bgcolor: '#ecfdf5' },
            }}
          >
            Mes actual
          </Button>
        </Stack>
      </Popover>

      <Chip
        label={`${totalCount} ${totalCount === 1 ? 'obra' : 'obras'}`}
        size="small"
        sx={{
          fontWeight: 800,
          fontSize: '0.76rem',
          height: 28,
          bgcolor: '#ecfdf5',
          color: '#047857',
          border: '1px solid #a7f3d0',
        }}
      />
    </Stack>
  );

  return (
    <Box>
      {loading ? (
        <Typography>Cargando reporte de conciliaciones...</Typography>
      ) : (
        <ReusableTable
          columns={columns}
          rows={filteredRows}
          defaultOrderBy="fechaConciliacion"
          defaultOrderDir="asc"
          showStatusFilter={false}
          showTipoObraFilter={false}
          showAnioFilter={false}
          showAdvancedFilters={false}
          showColorFilter={false}
          toolbarExtra={periodoToolbar}
          emptyMessage={
            <>
              No hay obras cuya Fecha de Conciliación corresponda a{' '}
              <b>
                {monthLabel} {selectedYear}
              </b>
              .
            </>
          }
          exportFileName={`reporte_conciliacion_${selectedYear}_${monthSlug}`}
        />
      )}
    </Box>
  );
};
