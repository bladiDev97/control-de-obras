import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
  Alert,
} from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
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

const MESES: Array<{ value: number; label: string }> = [
  { value: 0, label: 'Todos los meses' },
  { value: 1, label: 'Enero' },
  { value: 2, label: 'Febrero' },
  { value: 3, label: 'Marzo' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Mayo' },
  { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Septiembre' },
  { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' },
  { value: 12, label: 'Diciembre' },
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

  const stats = useMemo(() => {
    const capitalizadas = filteredRows.filter((r) => r.estatus === 'CAPITALIZADA').length;
    const pendientes = filteredRows.length - capitalizadas;
    return { total: filteredRows.length, capitalizadas, pendientes };
  }, [filteredRows]);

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
    { key: 'oficioDisplay', label: 'Oficio' },
    { key: 'activo', label: 'Activo' },
    { key: 'orden', label: 'Orden' },
    { key: 'contratista', label: 'Contratista' },
    { key: 'fechaTerminoSistema', label: 'Fecha de Término' },
    {
      key: 'fechaConciliacion',
      label: 'Fecha de Conciliación (+20d)',
      render: (row) => (
        <span
          style={{
            backgroundColor: '#e0f2fe',
            color: '#0369a1',
            padding: '3px 8px',
            borderRadius: '8px',
            fontWeight: 700,
            whiteSpace: 'nowrap',
          }}
        >
          {row.fechaConciliacion}
        </span>
      ),
    },
    { key: 'fechaCapitalizacion', label: 'Fecha de Capitalización' },
    {
      key: 'estatus',
      label: 'Estatus',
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

  return (
    <Box>
      <Card
        sx={{
          mb: 3,
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 4px rgba(0,0,0,0.03)',
        }}
      >
        <CardContent sx={{ p: 2.5 }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={2}
            alignItems={{ xs: 'stretch', md: 'center' }}
            justifyContent="space-between"
          >
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ xs: 'stretch', sm: 'center' }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <CalendarMonthIcon sx={{ color: '#008E60' }} />
                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f172a' }}>
                  Periodo de Conciliación:
                </Typography>
              </Stack>

              <TextField
                select
                label="Año"
                size="small"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                sx={{ minWidth: 120, bgcolor: '#ffffff' }}
              >
                {availableYears.map((yr) => (
                  <MenuItem key={yr} value={yr}>
                    {yr}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                label="Mes"
                size="small"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                sx={{ minWidth: 170, bgcolor: '#ffffff' }}
              >
                {MESES.map((m) => (
                  <MenuItem key={m.value} value={m.value}>
                    {m.label}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip
                label={`Total: ${stats.total}`}
                color="primary"
                size="small"
                sx={{ fontWeight: 700 }}
              />
              <Chip
                label={`Terminadas: ${stats.pendientes}`}
                size="small"
                sx={{ fontWeight: 700, bgcolor: '#ffedd5', color: '#9a3412' }}
              />
              <Chip
                label={`Capitalizadas: ${stats.capitalizadas}`}
                size="small"
                sx={{ fontWeight: 700, bgcolor: '#dcfce7', color: '#166534' }}
              />
            </Stack>
          </Stack>

          <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: '#64748b' }}>
            Regla aplicada: <b>Fecha de Conciliación = Fecha de Término en sistema + 20 días naturales</b> (no considera Fecha de Término en Campo).
          </Typography>
        </CardContent>
      </Card>

      {loading ? (
        <Typography>Cargando reporte de conciliaciones...</Typography>
      ) : filteredRows.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: '10px' }}>
          No hay obras cuya Fecha de Conciliación (+20 días desde Fecha de Término) corresponda a{' '}
          <b>
            {monthLabel} {selectedYear}
          </b>
          .
        </Alert>
      ) : (
        <ReusableTable
          columns={columns}
          rows={filteredRows}
          defaultOrderBy="fechaConciliacion"
          defaultOrderDir="asc"
          showTipoObraFilter={true}
          showAnioFilter={false}
          showAdvancedFilters={false}
          showColorFilter={false}
          exportFileName={`reporte_conciliacion_${selectedYear}_${monthSlug}`}
        />
      )}
    </Box>
  );
};
