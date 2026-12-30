import React, { useState, useRef, useEffect } from 'react';
import {
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  TableContainer,
  Paper,
  TextField,
  TableSortLabel,
  InputAdornment,
  Box,
  Typography,
  Select,
  MenuItem,
  Button,
  Checkbox,
  ListItemText,
  Collapse,
  Chip,
  IconButton,
  Tooltip,
  Menu,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import * as XLSX from 'xlsx';

export interface Column<T> {
  key: keyof T;
  label: string;
  render?: (row: T) => React.ReactNode;
  align?: 'inherit' | 'left' | 'center' | 'right' | 'justify';
  width?: string;
  minWidth?: string;
  sortable?: boolean;
}

export interface ReusableTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  searchable?: boolean;
  defaultOrderBy?: keyof T;
  defaultOrderDir?: 'asc' | 'desc';
  customSort?: (a: T, b: T) => number;
  showStatusFilter?: boolean;
  showTipoObraFilter?: boolean;
  showAnioFilter?: boolean;
  showColorFilter?: boolean;
  showAdvancedFilters?: boolean;
  autoScrollToBottom?: boolean;
  showExportExcel?: boolean;
  exportFileName?: string;
  toolbarExtra?: React.ReactNode;
  emptyMessage?: React.ReactNode;
}

export default function ReusableTable<T extends Record<string, any>>({
  columns,
  rows,
  searchable = true,
  defaultOrderBy,
  defaultOrderDir,
  customSort,
  showStatusFilter,
  showTipoObraFilter,
  showAnioFilter,
  showColorFilter,
  showAdvancedFilters: allowAdvancedFilters = true,
  autoScrollToBottom = false,
  showExportExcel = true,
  exportFileName = 'reporte_obras',
  toolbarExtra,
  emptyMessage,
}: ReusableTableProps<T>) {
  const [search, setSearch] = useState('');
  const [orderBy, setOrderBy] = useState<keyof T | null>(defaultOrderBy || null);
  const [orderDir, setOrderDir] = useState<'asc' | 'desc'>(defaultOrderDir || 'asc');
  const tableContainerRef = useRef<HTMLDivElement>(null);

  // Show/Hide Días columns state
  const [showDias, setShowDias] = useState<boolean>(true);

  // Multi-color filter state
  const [selectedColors, setSelectedColors] = useState<string[]>([]);

  // Column-driven filter availability (1 campo por cada columna de datos de la tabla)
  const columnKeys = React.useMemo(() => new Set(columns.map((col) => String(col.key))), [columns]);

  const hasStatusColumn = (showStatusFilter ?? true) && columnKeys.has('estatus');
  const hasTipoObraInColumns = columnKeys.has('tipoObra');
  const hasAnioInColumns = columnKeys.has('anio');

  // Inline dropdown flags (when allowAdvancedFilters === false)
  const hasTipoObraColumn = (showTipoObraFilter ?? true) && hasTipoObraInColumns;
  const hasAnioColumn = (showAnioFilter ?? true) && hasAnioInColumns;

  const [statusFilter, setStatusFilter] = useState<string[]>(['TODOS']);
  const [tipoObraFilter, setTipoObraFilter] = useState<string>('TODOS');
  const [anioFilter, setAnioFilter] = useState<string>('TODOS');

  // Advanced Filters State (1-to-1 por columna)
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [colTextFilters, setColTextFilters] = useState<Record<string, string>>({});
  const [colRangeFilters, setColRangeFilters] = useState<Record<string, { min: string; max: string }>>({});

  // Excel Export Menu State & Handlers
  const [excelMenuAnchor, setExcelMenuAnchor] = useState<null | HTMLElement>(null);

  const handleExcelMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setExcelMenuAnchor(event.currentTarget);
  };

  const handleExcelMenuClose = () => {
    setExcelMenuAnchor(null);
  };

  const handleExportExcel = (exportAll: boolean) => {
    handleExcelMenuClose();
    const dataToExport = exportAll ? rows : sorted;
    if (!dataToExport || dataToExport.length === 0) return;

    const formattedData: Record<string, any>[] = [];

    dataToExport.forEach((row) => {
      const rowObj: Record<string, any> = {};

      columns.forEach((col) => {
        const keyStr = String(col.key);
        if (keyStr === 'plano' || keyStr === 'acciones' || keyStr === 'actions') return;

        if (keyStr === 'coordenadas') {
          const x = (row as any).coordenadaX || '';
          const y = (row as any).coordenadaY || '';
          rowObj['GEOS (Lat, Lng)'] = (x || y) ? `${y}, ${x}` : '';
          return;
        }

        if (keyStr === 'rd') {
          const cleanPoblacion = ((row as any).poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
          const cleanRd = (row.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
          const poblacion = cleanPoblacion || cleanRd;
          const nombre = ((row as any).nombreSolicitante || '').trim();
          const parts = [poblacion, nombre].filter(Boolean).join(' ');
          rowObj[col.label] = (parts || cleanRd || row.rd || '').toUpperCase();
          return;
        }

        if (keyStr === 'estatus') {
          const estatusLabels: Record<string, string> = {
            PENDIENTE: 'ASIGNAR',
            ASIGNADA: 'PROCESO',
            TERMINADA: 'TERMINADA',
            CAPITALIZADA: 'CAPITALIZADA',
            CANCELADA: 'CANCELADA',
          };
          rowObj[col.label] = estatusLabels[row.estatus] || row.estatus || '';
          return;
        }

        if (keyStr === 'diasParaVencerse') {
          if (row.estatus === 'CAPITALIZADA' || row.estatus === 'TERMINADA' || row.estatus === 'CANCELADA') {
            rowObj[col.label] = '-';
          } else {
            rowObj[col.label] = typeof row.diasParaVencerse === 'number' ? row.diasParaVencerse : '';
          }
          return;
        }

        if (keyStr === 'dias') {
          rowObj[col.label] = typeof row.dias === 'number' ? row.dias : (row.diasSinCapitalizar ?? '');
          return;
        }

        let val: any = row[col.key];
        if (val === undefined || val === null) {
          val = '';
        }
        rowObj[col.label] = val;

        if (keyStr === 'orden' && 'solicitudPo' in row) {
          const atRet = String((row as any).atRetiro || '').trim();
          const siadRet = String((row as any).siadRetiro || '').trim();
          const ordenRet = String((row as any).ordenRetiro || '').trim();
          rowObj['AT Retiro'] = atRet && atRet !== '-' ? atRet : '';
          rowObj['Obra Retiro'] = siadRet && siadRet !== '-' ? siadRet : '';
          rowObj['Orden Retiro'] = ordenRet && ordenRet !== '-' ? ordenRet : '';
        }
      });

      // Additional useful domain fields if not already exported
      if ('solicitudPo' in row) {
        if (!('AT Retiro' in rowObj)) {
          const atRet = String((row as any).atRetiro || '').trim();
          rowObj['AT Retiro'] = atRet && atRet !== '-' ? atRet : '';
        }
        if (!('Obra Retiro' in rowObj)) {
          const siadRet = String((row as any).siadRetiro || '').trim();
          rowObj['Obra Retiro'] = siadRet && siadRet !== '-' ? siadRet : '';
        }
        if (!('Orden Retiro' in rowObj)) {
          const ordenRet = String((row as any).ordenRetiro || '').trim();
          rowObj['Orden Retiro'] = ordenRet && ordenRet !== '-' ? ordenRet : '';
        }
        if (!('Contrato' in rowObj)) rowObj['Contrato'] = (row as any).contrato || '';
        if (!('Contratista' in rowObj)) rowObj['Contratista'] = (row as any).contratista || '';
        if (!('Fecha de Asignación' in rowObj) && !('Fecha de Inicio' in rowObj)) {
          rowObj['Fecha Asignación'] = (row as any).fechaAsignacion || '';
        }
        if (!('Fecha Término en Campo' in rowObj)) {
          rowObj['Fecha Término en Campo'] = (row as any).fechaTerminoCampo || '';
        }
        if (!('Fecha Fin Construcción' in rowObj) && !('Fecha de Término' in rowObj)) {
          rowObj['Fecha Fin Construcción'] = (row as any).fechaFinConstruccion || (row as any).fechaTermino || '';
        }
        if (!('Fecha Capitalización' in rowObj) && !('Fecha de Capitalización' in rowObj)) {
          rowObj['Fecha Capitalización'] = (row as any).fechaCapitalizacion || '';
        }
        if (!('Número de Oficio' in rowObj)) {
          const padding = (row as any).oficioConsecutivo ? String((row as any).oficioConsecutivo).padStart(4, '0') : '';
          const defaultOficio = padding ? `CONS. ZONA -${padding}/${(row as any).anio || '2026'}` : '';
          rowObj['Número de Oficio'] = (row as any).numeroOficio || defaultOficio || (row as any).oficio || '';
        }
        if (!('Zona' in rowObj)) rowObj['Zona'] = (row as any).zona || '';
        if (!('Municipio' in rowObj)) rowObj['Municipio'] = (row as any).municipio || '';
        if (!('Población' in rowObj)) rowObj['Población'] = (row as any).poblacion || '';
      }

      formattedData.push(rowObj);
    });

    const ws = XLSX.utils.json_to_sheet(formattedData);

    // Auto-fit column widths
    const colWidths = Object.keys(formattedData[0] || {}).map((key) => {
      const maxLen = Math.max(
        key.length,
        ...formattedData.slice(0, 100).map((r) => String(r[key] || '').length)
      );
      return { wch: Math.min(Math.max(maxLen + 3, 10), 60) };
    });
    ws['!cols'] = colWidths;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Obras');

    const filterSuffix = exportAll ? 'todas' : 'filtradas';
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `${exportFileName || 'reporte_obras'}_${filterSuffix}_${dateStr}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  // Auto-scroll table container to bottom on load if autoScrollToBottom is true
  useEffect(() => {
    if (autoScrollToBottom && tableContainerRef.current && rows.length > 0) {
      const scrollToBottom = () => {
        if (tableContainerRef.current) {
          tableContainerRef.current.scrollTop = tableContainerRef.current.scrollHeight;
        }
      };
      const timer1 = setTimeout(scrollToBottom, 100);
      const timer2 = setTimeout(scrollToBottom, 300);
      return () => {
        clearTimeout(timer1);
        clearTimeout(timer2);
      };
    }
  }, [rows.length, statusFilter.join(','), autoScrollToBottom]);

  // Helper to identify Días columns
  const isDiasColumn = (col: Column<T>) => {
    const keyStr = String(col.key).toLowerCase();
    const labelStr = String(col.label || '').toLowerCase();
    return (
      keyStr.includes('dias') ||
      labelStr.includes('días') ||
      labelStr.includes('dias') ||
      labelStr.includes('vencer')
    );
  };

  const visibleColumns = React.useMemo(() => {
    if (showDias) return columns;
    return columns.filter((col) => !isDiasColumn(col));
  }, [columns, showDias]);

  const hasDiasColumn = React.useMemo(() => {
    return columns.some((col) => isDiasColumn(col));
  }, [columns]);

  const hasColorFilter =
    (showColorFilter ?? true) &&
    (hasDiasColumn ||
      (rows.length > 0 &&
        ('diasSinCapitalizar' in rows[0] || 'dias' in rows[0] || 'diasParaVencerse' in rows[0])));

  // Helper to classify row color(s) for the COLOR: filter dropdown (based on DAYS / POR VENCER badge & text colors)
  const getRowColors = (row: any): string[] => {
    const colors: string[] = [];
    const hasFechaFinConstruccion = !!(
      row.fechaFinConstruccion && String(row.fechaFinConstruccion).trim() !== ''
    );

    // 1. Check POR VENCER badge colors if applicable
    if (
      typeof row.diasParaVencerse === 'number' &&
      row.estatus !== 'CAPITALIZADA' &&
      row.estatus !== 'TERMINADA' &&
      row.estatus !== 'CANCELADA'
    ) {
      const days = row.diasParaVencerse;
      if (days <= 3) {
        if (!colors.includes('ROJO')) colors.push('ROJO');
      } else if (days >= 4 && days <= 10) {
        if (!colors.includes('NARANJA')) colors.push('NARANJA');
      } else if (days > 10) {
        if (!colors.includes('VERDE')) colors.push('VERDE');
      }
    }

    // 2. Check DÍAS / DÍAS SIN CAPITALIZAR text & badge colors
    const dayVal =
      typeof row.diasSinCapitalizar === 'number' && hasFechaFinConstruccion
        ? row.diasSinCapitalizar
        : typeof row.dias === 'number'
        ? row.dias
        : null;

    if (dayVal !== null) {
      if (dayVal >= 17) {
        if (!colors.includes('ROJO')) colors.push('ROJO');
      } else if (dayVal >= 11) {
        if (!colors.includes('NARANJA')) colors.push('NARANJA');
      } else {
        if (!colors.includes('VERDE')) colors.push('VERDE');
      }
    }

    // 3. Status fallback if no days colors matched
    if (colors.length === 0) {
      if (row.estatus === 'CANCELADA') {
        colors.push('ROJO');
      } else if (row.estatus === 'CAPITALIZADA') {
        if (!hasFechaFinConstruccion) {
          colors.push('ROJO');
        } else {
          colors.push('VERDE');
        }
      } else {
        colors.push('NARANJA');
      }
    }

    return colors;
  };

  const normalizeSearchText = (val: unknown): string =>
    String(val ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  type ColumnFilterKind = 'status' | 'geos' | 'plano' | 'dateRange' | 'numberRange' | 'select' | 'text';

  const SELECT_COLUMN_KEYS = new Set([
    'tipoObra',
    'anio',
    'contrato',
    'numeroContrato',
    'contratista',
    'zona',
    'rol',
    'area',
  ]);

  const getColumnFilterKind = (col: Column<T>): ColumnFilterKind => {
    const key = String(col.key);
    const keyLower = key.toLowerCase();
    const labelLower = String(col.label || '').toLowerCase().trim();
    if (key === 'estatus' || labelLower === 'estatus' || labelLower === 'status') return 'status';
    if (key === 'geos' || key === 'coordenadas' || key === 'coordenadaX' || key === 'coordenadaY' || labelLower === 'geos') {
      return 'geos';
    }
    if (key === 'planoPdf' || labelLower === 'plano') return 'plano';
    if (keyLower.includes('fecha') || labelLower.includes('fecha')) return 'dateRange';
    if (isDiasColumn(col)) return 'numberRange';
    if (SELECT_COLUMN_KEYS.has(key)) return 'select';
    return 'text';
  };

  // Columnas visibles en Filtros Avanzados: 1 a 1 con cada columna de datos de la tabla (omitiendo solo botones/checkboxes)
  const filterableColumns = React.useMemo(() => {
    return columns.filter((col) => {
      const keyLower = String(col.key).toLowerCase();
      const labelLower = String(col.label || '').toLowerCase().trim();
      if (!labelLower) return false;
      if (
        keyLower === 'acciones' ||
        keyLower === 'actions' ||
        labelLower === 'acciones' ||
        labelLower === 'seleccionar'
      ) {
        return false;
      }
      return true;
    });
  }, [columns]);

  // Valores únicos por columna tipo 'select'
  const columnSelectOptions = React.useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const col of filterableColumns) {
      if (getColumnFilterKind(col) !== 'select') continue;
      const key = String(col.key);
      const vals = Array.from(
        new Set(
          rows
            .map((r) => {
              const raw = key === 'contrato' ? r.contrato || r.numeroContrato : r[key];
              return String(raw ?? '').trim();
            })
            .filter(Boolean),
        ),
      );
      if (key === 'anio') {
        vals.sort((a, b) => b.localeCompare(a));
      } else {
        vals.sort((a, b) => a.localeCompare(b));
      }
      map[key] = vals;
    }
    return map;
  }, [rows, filterableColumns]);

  // Opciones inline (para modo !allowAdvancedFilters)
  const tipoObraOptions = React.useMemo(() => {
    if (!hasTipoObraInColumns) return [];
    return Array.from(
      new Set(rows.map((r) => String(r.tipoObra || '').toUpperCase().trim()).filter(Boolean))
    ).sort();
  }, [rows, hasTipoObraInColumns]);

  const anioOptions = React.useMemo(() => {
    if (!hasAnioInColumns) return [];
    return Array.from(
      new Set(rows.map((r) => String(r.anio || '').trim()).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));
  }, [rows, hasAnioInColumns]);

  const hasAnyAdvancedFilter = allowAdvancedFilters && filterableColumns.length > 0;

  // Compute active advanced filters count
  const activeFiltersCount = React.useMemo(() => {
    let count = 0;
    for (const col of filterableColumns) {
      const key = String(col.key);
      const kind = getColumnFilterKind(col);
      if (kind === 'status') {
        if (!statusFilter.includes('TODOS') && statusFilter.length > 0) count++;
      } else if (kind === 'numberRange' || kind === 'dateRange') {
        const range = colRangeFilters[key];
        if (range && (range.min !== '' || range.max !== '')) count++;
      } else if (kind === 'select' || kind === 'geos' || kind === 'plano') {
        const val = colTextFilters[key];
        if (val && val !== 'TODOS') count++;
      } else {
        const val = colTextFilters[key];
        if (val && val.trim() !== '') count++;
      }
    }
    return count;
  }, [filterableColumns, statusFilter, colTextFilters, colRangeFilters]);

  const handleResetFilters = () => {
    setStatusFilter(['TODOS']);
    setTipoObraFilter('TODOS');
    setAnioFilter('TODOS');
    setColTextFilters({});
    setColRangeFilters({});
  };

  const setColText = (key: string, value: string) => {
    setColTextFilters((prev) => ({ ...prev, [key]: value }));
  };

  const setColRange = (key: string, bound: 'min' | 'max', value: string) => {
    setColRangeFilters((prev) => ({
      ...prev,
      [key]: { min: prev[key]?.min ?? '', max: prev[key]?.max ?? '', [bound]: value },
    }));
  };

  const normalizeDateYmd = (raw: unknown): string => {
    if (!raw) return '';
    const clean = String(raw).trim().split(' ')[0];
    if (!clean) return '';
    const parts = clean.split(/[-./]/);
    if (parts.length !== 3) return '';
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
    if (parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
    return '';
  };

  const getRowTextForColumn = (row: T, key: string): string => {
    if (key === 'rd') {
      return [row.rd, row.poblacion, row.nombreSolicitante].filter(Boolean).join(' ');
    }
    if (key === 'oficio') {
      const pad = row.oficioConsecutivo ? String(row.oficioConsecutivo).padStart(4, '0') : '';
      return [row.oficio, row.numeroOficio, pad ? `CONS. ZONA -${pad}/${row.anio || ''}` : '']
        .filter(Boolean)
        .join(' ');
    }
    if (key === 'contrato') {
      return String(row.contrato || row.numeroContrato || '');
    }
    return String(row[key] ?? '');
  };

  // Apply filters
  const filtered = rows.filter((row) => {
    // 1. Inline dropdowns (cuando !allowAdvancedFilters)
    if (!allowAdvancedFilters) {
      if (hasStatusColumn && !statusFilter.includes('TODOS') && statusFilter.length > 0) {
        if (!statusFilter.includes(row.estatus)) return false;
      }
      if (hasTipoObraInColumns && tipoObraFilter !== 'TODOS') {
        if (String(row.tipoObra || '').toUpperCase().trim() !== tipoObraFilter.toUpperCase()) return false;
      }
      if (hasAnioInColumns && anioFilter !== 'TODOS') {
        if (String(row.anio || '').trim() !== String(anioFilter).trim()) return false;
      }
    } else {
      // 2. Filtros Avanzados 1-a-1 por cada columna de la tabla
      for (const col of filterableColumns) {
        const key = String(col.key);
        const kind = getColumnFilterKind(col);

        if (kind === 'status') {
          if (!statusFilter.includes('TODOS') && statusFilter.length > 0) {
            if (!statusFilter.includes(row.estatus)) return false;
          }
          continue;
        }

        if (kind === 'geos') {
          const val = colTextFilters[key];
          if (val && val !== 'TODOS') {
            const hasGeo = Boolean(
              (row.coordenadaX && String(row.coordenadaX).trim() !== '') ||
              (row.coordenadaY && String(row.coordenadaY).trim() !== ''),
            );
            if (val === 'CON' && !hasGeo) return false;
            if (val === 'SIN' && hasGeo) return false;
          }
          continue;
        }

        if (kind === 'plano') {
          const val = colTextFilters[key];
          if (val && val !== 'TODOS') {
            const hasPlano = Boolean(row.planoPdf && String(row.planoPdf).trim() !== '');
            if (val === 'CON' && !hasPlano) return false;
            if (val === 'SIN' && hasPlano) return false;
          }
          continue;
        }

        if (kind === 'select') {
          const val = colTextFilters[key];
          if (val && val !== 'TODOS') {
            const rawVal = key === 'contrato' ? row.contrato || row.numeroContrato : row[key];
            if (String(rawVal ?? '').trim().toUpperCase() !== val.trim().toUpperCase()) return false;
          }
          continue;
        }

        if (kind === 'numberRange') {
          const range = colRangeFilters[key];
          if (range && (range.min !== '' || range.max !== '')) {
            let numVal: number | null = null;
            if (key === 'diasParaVencerse') {
              const isActive =
                row.estatus !== 'CAPITALIZADA' &&
                row.estatus !== 'TERMINADA' &&
                row.estatus !== 'CANCELADA';
              numVal = isActive && typeof row.diasParaVencerse === 'number' ? row.diasParaVencerse : null;
            } else {
              const raw = row[key] ?? row.diasSinCapitalizar ?? row.dias;
              if (typeof raw === 'number' && Number.isFinite(raw)) {
                numVal = raw;
              } else if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
                const parsed = Number(raw);
                numVal = Number.isFinite(parsed) ? parsed : null;
              }
            }
            if (numVal === null) return false;
            if (range.min !== '' && !isNaN(Number(range.min)) && numVal < Number(range.min)) return false;
            if (range.max !== '' && !isNaN(Number(range.max)) && numVal > Number(range.max)) return false;
          }
          continue;
        }

        if (kind === 'dateRange') {
          const range = colRangeFilters[key];
          if (range && (range.min !== '' || range.max !== '')) {
            const ymd = normalizeDateYmd(row[key]);
            if (!ymd) return false;
            if (range.min && ymd < range.min) return false;
            if (range.max && ymd > range.max) return false;
          }
          continue;
        }

        // Texto libre por columna
        const query = colTextFilters[key];
        if (query && query.trim() !== '') {
          const hay = normalizeSearchText(getRowTextForColumn(row, key));
          const needle = normalizeSearchText(query);
          if (!hay.includes(needle)) return false;
        }
      }
    }

    // 7. Color Filter
    if (hasColorFilter && selectedColors.length > 0 && !selectedColors.includes('TODOS')) {
      const rowColors = getRowColors(row);
      const matches = selectedColors.some(
        (c) =>
          rowColors.includes(c) ||
          (c === 'NARANJA' &&
            (rowColors.includes('AMARILLO') ||
              rowColors.includes('AZUL') ||
              rowColors.includes('NARANJA')))
      );
      if (!matches) return false;
    }
    // 8. Search Text Filter
    return visibleColumns.some((col) =>
      String(row[col.key] ?? '')
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  });

  // Apply sorting (use orderBy if user clicked a header, or customSort if provided)
  const sorted = orderBy
    ? [...filtered].sort((a, b) => {
        const av = a[orderBy];
        const bv = b[orderBy];
        if (av < bv) return orderDir === 'asc' ? -1 : 1;
        if (av > bv) return orderDir === 'asc' ? 1 : -1;
        return 0;
      })
    : customSort
    ? [...filtered].sort(customSort)
    : filtered;

  const handleSort = (key: keyof T) => {
    if (orderBy === key) {
      setOrderDir(orderDir === 'asc' ? 'desc' : 'asc');
    } else {
      setOrderBy(key);
      setOrderDir('asc');
    }
  };

  return (
    <Paper className="card" sx={{ p: { xs: 1.5, sm: 2.5 }, width: '100%', overflow: 'hidden', boxSizing: 'border-box' }}>
      {/* Toolbar: Search input + Multi-Dropdown Filters (Responsive Layout) */}
      {(searchable ||
        hasStatusColumn ||
        (hasTipoObraColumn && tipoObraOptions.length > 0) ||
        (hasAnioColumn && anioOptions.length > 0) ||
        hasColorFilter ||
        hasDiasColumn ||
        Boolean(toolbarExtra)) && (
        <Box
          sx={{
            display: 'flex',
            justifyContent: toolbarExtra ? 'space-between' : undefined,
            gap: { xs: 1.5, sm: 2 },
            mb: 2.5,
            flexDirection: { xs: 'column', md: 'row' },
            alignItems: { xs: 'stretch', md: 'center' },
            flexWrap: toolbarExtra ? 'wrap' : undefined,
          }}
        >
          {(searchable || showExportExcel) && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'nowrap' }}>
              {searchable && (
                <TextField
                  size="small"
                  placeholder="Buscar registros..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" sx={{ color: 'var(--color-text-light)' }} />
                      </InputAdornment>
                    ),
                  }}
                  sx={{ width: { xs: '100%', sm: 260 } }}
                />
              )}
              {showExportExcel && (
                <Tooltip title="Exportar reporte a Excel (.xlsx)" arrow>
                  <IconButton
                    aria-label="Exportar reporte en Excel"
                    onClick={handleExcelMenuOpen}
                    sx={{
                      backgroundColor: '#107c41',
                      color: '#ffffff',
                      borderRadius: '8px',
                      width: 38,
                      height: 38,
                      flexShrink: 0,
                      border: '1px solid #0e6b38',
                      boxShadow: '0 1px 2px rgba(16, 124, 65, 0.2)',
                      '&:hover': {
                        backgroundColor: '#0d6535',
                        boxShadow: '0 2px 5px rgba(16, 124, 65, 0.35)',
                      },
                    }}
                  >
                    <FileDownloadIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          )}

          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: { xs: 1, sm: 1.5 },
              flexWrap: 'wrap',
              width: { xs: '100%', md: 'auto' },
              ...(toolbarExtra ? { flex: { md: 1 }, justifyContent: { md: 'space-between' } } : {}),
            }}
          >
            {toolbarExtra}
            {hasStatusColumn && !allowAdvancedFilters && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flex: { xs: '1 1 calc(50% - 8px)', sm: '0 0 auto' } }}>
                <Typography variant="body2" sx={{ color: 'var(--color-text-light)', fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>
                  Estatus:
                </Typography>
                <Select
                  multiple
                  size="small"
                  fullWidth
                  value={statusFilter.length === 0 ? ['TODOS'] : statusFilter}
                  onChange={(e) => {
                    const val =
                      typeof e.target.value === 'string'
                        ? e.target.value.split(',')
                        : (e.target.value as string[]);
                    if (val.includes('TODOS')) {
                      if (statusFilter.includes('TODOS')) {
                        const clean = val.filter((v) => v !== 'TODOS');
                        setStatusFilter(clean.length === 0 ? ['TODOS'] : clean);
                      } else {
                        setStatusFilter(['TODOS']);
                      }
                    } else {
                      setStatusFilter(val.length === 0 ? ['TODOS'] : val);
                    }
                  }}
                  renderValue={(selected) => {
                    const sel = selected as string[];
                    if (sel.includes('TODOS') || sel.length === 0) return 'TODOS';
                    const labels: Record<string, string> = {
                      PENDIENTE: 'ASIGNAR',
                      ASIGNADA: 'PROCESO',
                      TERMINADA: 'TERMINADA',
                      CAPITALIZADA: 'CAPITALIZADA',
                      CANCELADA: 'CANCELADA',
                    };
                    return sel.map((s) => labels[s] || s).join(', ');
                  }}
                  sx={{
                    height: 36,
                    minWidth: { xs: 110, sm: 140 },
                    maxWidth: { xs: 200, sm: 260 },
                    fontSize: '0.8rem',
                    borderRadius: '8px',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <MenuItem value="TODOS" sx={{ fontSize: '0.8rem', py: 0.5 }}>
                    <Checkbox
                      size="small"
                      checked={statusFilter.includes('TODOS') || statusFilter.length === 0}
                      sx={{ p: 0.5, mr: 0.5 }}
                    />
                    <ListItemText primary="TODOS" primaryTypographyProps={{ fontSize: '0.8rem', fontWeight: (statusFilter.includes('TODOS') || statusFilter.length === 0) ? 800 : 400 }} />
                  </MenuItem>
                  <MenuItem value="PENDIENTE" sx={{ fontSize: '0.8rem', py: 0.5 }}>
                    <Checkbox
                      size="small"
                      checked={statusFilter.includes('PENDIENTE')}
                      sx={{ p: 0.5, mr: 0.5 }}
                    />
                    <ListItemText primary="ASIGNAR" primaryTypographyProps={{ fontSize: '0.8rem', fontWeight: statusFilter.includes('PENDIENTE') ? 800 : 400 }} />
                  </MenuItem>
                  <MenuItem value="ASIGNADA" sx={{ fontSize: '0.8rem', py: 0.5 }}>
                    <Checkbox
                      size="small"
                      checked={statusFilter.includes('ASIGNADA')}
                      sx={{ p: 0.5, mr: 0.5 }}
                    />
                    <ListItemText primary="PROCESO" primaryTypographyProps={{ fontSize: '0.8rem', fontWeight: statusFilter.includes('ASIGNADA') ? 800 : 400 }} />
                  </MenuItem>
                  <MenuItem value="TERMINADA" sx={{ fontSize: '0.8rem', py: 0.5 }}>
                    <Checkbox
                      size="small"
                      checked={statusFilter.includes('TERMINADA')}
                      sx={{ p: 0.5, mr: 0.5 }}
                    />
                    <ListItemText primary="TERMINADA" primaryTypographyProps={{ fontSize: '0.8rem', fontWeight: statusFilter.includes('TERMINADA') ? 800 : 400 }} />
                  </MenuItem>
                  <MenuItem value="CAPITALIZADA" sx={{ fontSize: '0.8rem', py: 0.5 }}>
                    <Checkbox
                      size="small"
                      checked={statusFilter.includes('CAPITALIZADA')}
                      sx={{ p: 0.5, mr: 0.5 }}
                    />
                    <ListItemText primary="CAPITALIZADA" primaryTypographyProps={{ fontSize: '0.8rem', fontWeight: statusFilter.includes('CAPITALIZADA') ? 800 : 400 }} />
                  </MenuItem>
                  <MenuItem value="CANCELADA" sx={{ fontSize: '0.8rem', py: 0.5 }}>
                    <Checkbox
                      size="small"
                      checked={statusFilter.includes('CANCELADA')}
                      sx={{ p: 0.5, mr: 0.5 }}
                    />
                    <ListItemText primary="CANCELADA" primaryTypographyProps={{ fontSize: '0.8rem', fontWeight: statusFilter.includes('CANCELADA') ? 800 : 400 }} />
                  </MenuItem>
                </Select>
              </Box>
            )}

            {hasTipoObraColumn && !allowAdvancedFilters && tipoObraOptions.length > 0 && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flex: { xs: '1 1 calc(50% - 8px)', sm: '0 0 auto' } }}>
                <Typography variant="body2" sx={{ color: 'var(--color-text-light)', fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>
                  Tipo:
                </Typography>
                <Select
                  size="small"
                  fullWidth
                  value={tipoObraFilter}
                  onChange={(e) => setTipoObraFilter(e.target.value)}
                  sx={{
                    height: 36,
                    minWidth: { xs: 85, sm: 105 },
                    fontSize: '0.8rem',
                    borderRadius: '8px',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <MenuItem value="TODOS" sx={{ fontSize: '0.8rem' }}>TODOS</MenuItem>
                  {tipoObraOptions.map((opt) => (
                    <MenuItem key={opt} value={opt} sx={{ fontSize: '0.8rem' }}>{opt}</MenuItem>
                  ))}
                </Select>
              </Box>
            )}

            {hasAnioColumn && !allowAdvancedFilters && anioOptions.length > 0 && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flex: { xs: '1 1 calc(50% - 8px)', sm: '0 0 auto' } }}>
                <Typography variant="body2" sx={{ color: 'var(--color-text-light)', fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>
                  Año:
                </Typography>
                <Select
                  size="small"
                  fullWidth
                  value={anioFilter}
                  onChange={(e) => setAnioFilter(e.target.value)}
                  sx={{
                    height: 36,
                    minWidth: { xs: 75, sm: 90 },
                    fontSize: '0.8rem',
                    borderRadius: '8px',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <MenuItem value="TODOS" sx={{ fontSize: '0.8rem' }}>TODOS</MenuItem>
                  {anioOptions.map((opt) => (
                    <MenuItem key={opt} value={opt} sx={{ fontSize: '0.8rem' }}>{opt}</MenuItem>
                  ))}
                </Select>
              </Box>
            )}

            {/* Color Filter Dropdown: VERDES (INVENTARIO), ROJAS (CAPITALIZAR), NARANJAS (CONCILIAR) */}
            {hasColorFilter && !allowAdvancedFilters && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flex: { xs: '1 1 calc(50% - 8px)', sm: '0 0 auto' } }}>
                <Typography variant="body2" sx={{ color: 'var(--color-text-light)', fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>
                  Color:
                </Typography>
                <Select
                  multiple
                  size="small"
                  fullWidth
                  value={selectedColors.length === 0 ? ['TODOS'] : selectedColors}
                  onChange={(e) => {
                    const val =
                      typeof e.target.value === 'string'
                        ? e.target.value.split(',')
                        : (e.target.value as string[]);
                    if (val.includes('TODOS') && !selectedColors.includes('TODOS') && val.length > 1) {
                      setSelectedColors(['TODOS']);
                    } else {
                      const clean = val.filter((v) => v !== 'TODOS');
                      setSelectedColors(clean.length === 0 ? ['TODOS'] : clean);
                    }
                  }}
                  renderValue={(selected) => {
                    if (selected.includes('TODOS') || selected.length === 0) return 'TODOS';
                    return selected
                      .map((c) => {
                        if (c === 'VERDE') return '🟢 VERDE';
                        if (c === 'ROJO') return '🔴 ROJO';
                        if (c === 'NARANJA' || c === 'AZUL' || c === 'AMARILLO') return '🟠 NARANJA';
                        return c;
                      })
                      .join(', ');
                  }}
                  sx={{
                    height: 36,
                    minWidth: { xs: 110, sm: 140 },
                    maxWidth: { xs: 180, sm: 230 },
                    fontSize: '0.8rem',
                    borderRadius: '8px',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <MenuItem
                    value="TODOS"
                    sx={{
                      fontSize: '0.8rem',
                      fontWeight: selectedColors.includes('TODOS') || selectedColors.length === 0 ? 800 : 400,
                    }}
                  >
                    TODOS
                  </MenuItem>
                  <MenuItem
                    value="VERDE"
                    sx={{
                      fontSize: '0.8rem',
                      color: '#15803d',
                      fontWeight: selectedColors.includes('VERDE') ? 800 : 400,
                    }}
                  >
                    🟢 VERDE (≤ 10 DÍAS)
                  </MenuItem>
                  <MenuItem
                    value="ROJO"
                    sx={{
                      fontSize: '0.8rem',
                      color: '#dc2626',
                      fontWeight: selectedColors.includes('ROJO') ? 800 : 400,
                    }}
                  >
                    🔴 ROJO (≥ 17 DÍAS)
                  </MenuItem>
                  <MenuItem
                    value="NARANJA"
                    sx={{
                      fontSize: '0.8rem',
                      color: '#EE6C00',
                      fontWeight: selectedColors.includes('NARANJA') ? 800 : 400,
                    }}
                  >
                    🟠 NARANJA (11 - 16 DÍAS)
                  </MenuItem>
                </Select>
              </Box>
            )}

            {/* Button to Toggle Advanced Filters Panel */}
            {hasAnyAdvancedFilter && (
              <Button
                size="small"
                onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                title={showAdvancedFilters ? 'Ocultar panel de filtros avanzados' : 'Abrir panel de filtros avanzados'}
                startIcon={<FilterAltIcon fontSize="small" />}
                sx={{
                  height: 36,
                  px: 1.5,
                  borderRadius: '20px',
                  textTransform: 'none',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  backgroundColor: showAdvancedFilters || activeFiltersCount > 0 ? 'rgba(0, 142, 96, 0.1) !important' : '#ffffff !important',
                  color: showAdvancedFilters || activeFiltersCount > 0 ? 'var(--verde-cfe) !important' : '#334155 !important',
                  border: showAdvancedFilters || activeFiltersCount > 0 ? '1.5px solid var(--verde-cfe) !important' : '1px solid #cbd5e1 !important',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.06) !important',
                  '&:hover': {
                    backgroundColor: showAdvancedFilters || activeFiltersCount > 0 ? 'rgba(0, 142, 96, 0.18) !important' : '#f8fafc !important',
                    borderColor: 'var(--verde-cfe) !important',
                  },
                }}
              >
                Filtros Avanzados
                {activeFiltersCount > 0 && (
                  <Box
                    component="span"
                    sx={{
                      ml: 0.8,
                      bgcolor: 'var(--verde-cfe)',
                      color: '#ffffff',
                      borderRadius: '10px',
                      px: 0.7,
                      py: 0.1,
                      fontSize: '0.7rem',
                      fontWeight: 800,
                    }}
                  >
                    {activeFiltersCount}
                  </Box>
                )}
              </Button>
            )}

            {/* Toggle button to show/hide Días columns with small Red / Green indicator circle */}
            {hasDiasColumn && (
              <Button
                size="small"
                onClick={() => setShowDias(!showDias)}
                title={showDias ? 'Días Visibles (Clic para ocultar)' : 'Días Ocultos (Clic para mostrar)'}
                sx={{
                  height: 36,
                  px: 1.5,
                  borderRadius: '20px',
                  border: '1px solid #cbd5e1 !important',
                  backgroundColor: '#ffffff !important',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 1,
                  cursor: 'pointer',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.06) !important',
                  '&:hover': {
                    backgroundColor: '#f8fafc !important',
                    borderColor: '#94a3b8 !important',
                  },
                }}
              >
                <Box
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    backgroundColor: showDias ? '#22c55e' : '#ef4444',
                    boxShadow: showDias ? '0 0 6px rgba(34, 197, 94, 0.7)' : '0 0 6px rgba(239, 68, 68, 0.7)',
                    transition: 'all 0.2s ease',
                  }}
                />
                <Typography variant="caption" sx={{ fontWeight: 800, fontSize: '0.76rem', color: '#334155' }}>
                  Días
                </Typography>
              </Button>
            )}
          </Box>
        </Box>
      )}

      {/* 📥 Menú de Exportación a Excel */}
      {showExportExcel && (
        <Menu
          anchorEl={excelMenuAnchor}
          open={Boolean(excelMenuAnchor)}
          onClose={handleExcelMenuClose}
          anchorOrigin={{
            vertical: 'bottom',
            horizontal: 'left',
          }}
          transformOrigin={{
            vertical: 'top',
            horizontal: 'left',
          }}
          PaperProps={{
            sx: {
              mt: 0.8,
              borderRadius: '10px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
              border: '1px solid #e2e8f0',
              minWidth: 280,
            },
          }}
        >
          <Box sx={{ px: 2, py: 1.2, borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#107c41', display: 'flex', alignItems: 'center', gap: 0.8 }}>
              <FileDownloadIcon fontSize="small" /> Reporte en Excel (.xlsx)
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              Descarga los registros en formato de hoja de cálculo
            </Typography>
          </Box>

          <MenuItem
            onClick={() => handleExportExcel(false)}
            sx={{ py: 1.2, px: 2, '&:hover': { backgroundColor: '#f0fdf4' } }}
          >
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#15803d' }}>
                📊 Exportar registros filtrados ({sorted.length})
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                {sorted.length === rows.length
                  ? 'Actualmente no hay filtros activos (todos los registros)'
                  : 'Aplica según la búsqueda y filtros activos'}
              </Typography>
            </Box>
          </MenuItem>

          <MenuItem
            onClick={() => handleExportExcel(true)}
            sx={{ py: 1.2, px: 2, '&:hover': { backgroundColor: '#f0fdf4' } }}
          >
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#1f2937' }}>
                📑 Exportar todas las obras ({rows.length})
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                Catálogo completo sin considerar filtros
              </Typography>
            </Box>
          </MenuItem>
        </Menu>
      )}

      {/* 🚀 Panel Desplegable de Filtros Avanzados */}
      {hasAnyAdvancedFilter && (
        <Collapse in={showAdvancedFilters}>
        <Box
          sx={{
            mt: 0.5,
            mb: 2.5,
            p: 2.2,
            borderRadius: '12px',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
          }}
        >
          {/* Header del Panel */}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, flexWrap: 'wrap', gap: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <FilterAltIcon sx={{ color: 'var(--verde-cfe)', fontSize: 22 }} />
              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a', letterSpacing: '0.3px', fontSize: '0.88rem' }}>
                Filtros Avanzados
              </Typography>
              {activeFiltersCount > 0 && (
                <Chip
                  label={`${activeFiltersCount} ${activeFiltersCount === 1 ? 'filtro activo' : 'filtros activos'}`}
                  size="small"
                  sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: 'var(--verde-cfe)', color: '#ffffff' }}
                />
              )}
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {activeFiltersCount > 0 && (
                <Button
                  size="small"
                  onClick={handleResetFilters}
                  startIcon={<FilterAltOffIcon fontSize="small" />}
                  sx={{
                    color: '#dc2626',
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '0.75rem',
                    p: '3px 10px',
                    borderRadius: '6px',
                    '&:hover': { bgcolor: '#fee2e2' },
                  }}
                >
                  Limpiar filtros
                </Button>
              )}
              <Button
                size="small"
                onClick={() => setShowAdvancedFilters(false)}
                sx={{
                  color: '#64748b',
                  textTransform: 'none',
                  fontSize: '0.75rem',
                  p: '3px 8px',
                }}
              >
                Cerrar panel
              </Button>
            </Box>
          </Box>

          {/* Grid dinámico de Filtros 1-a-1 por cada columna de la tabla */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                md: 'repeat(4, 1fr)',
                lg: 'repeat(5, 1fr)',
              },
              gap: 1.5,
              alignItems: 'flex-start',
            }}
          >
            {filterableColumns.map((col) => {
              const key = String(col.key);
              const kind = getColumnFilterKind(col);
              const colLabel = String(col.label || key).toUpperCase();

              if (kind === 'status') {
                return (
                  <Box key={key}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', mb: 0.4, display: 'block', fontSize: '0.68rem' }}>
                      {colLabel}
                    </Typography>
                    <Select
                      multiple
                      size="small"
                      fullWidth
                      value={statusFilter.length === 0 ? ['TODOS'] : statusFilter}
                      onChange={(e) => {
                        const val =
                          typeof e.target.value === 'string'
                            ? e.target.value.split(',')
                            : (e.target.value as string[]);
                        if (val.includes('TODOS')) {
                          if (statusFilter.includes('TODOS')) {
                            const clean = val.filter((v) => v !== 'TODOS');
                            setStatusFilter(clean.length === 0 ? ['TODOS'] : clean);
                          } else {
                            setStatusFilter(['TODOS']);
                          }
                        } else {
                          setStatusFilter(val.length === 0 ? ['TODOS'] : val);
                        }
                      }}
                      renderValue={(selected) => {
                        const sel = selected as string[];
                        if (sel.includes('TODOS') || sel.length === 0) return 'TODOS';
                        const labels: Record<string, string> = {
                          PENDIENTE: 'ASIGNAR',
                          ASIGNADA: 'PROCESO',
                          TERMINADA: 'TERMINADA',
                          CAPITALIZADA: 'CAPITALIZADA',
                          CANCELADA: 'CANCELADA',
                        };
                        return sel.map((s) => labels[s] || s).join(', ');
                      }}
                      sx={{
                        height: 34,
                        fontSize: '0.78rem',
                        borderRadius: '8px',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <MenuItem value="TODOS" sx={{ fontSize: '0.78rem', py: 0.4 }}>
                        <Checkbox size="small" checked={statusFilter.includes('TODOS') || statusFilter.length === 0} sx={{ p: 0.4, mr: 0.5 }} />
                        <ListItemText primary="TODOS" primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: statusFilter.includes('TODOS') || statusFilter.length === 0 ? 800 : 400 }} />
                      </MenuItem>
                      <MenuItem value="PENDIENTE" sx={{ fontSize: '0.78rem', py: 0.4 }}>
                        <Checkbox size="small" checked={statusFilter.includes('PENDIENTE')} sx={{ p: 0.4, mr: 0.5 }} />
                        <ListItemText primary="ASIGNAR" primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: statusFilter.includes('PENDIENTE') ? 800 : 400 }} />
                      </MenuItem>
                      <MenuItem value="ASIGNADA" sx={{ fontSize: '0.78rem', py: 0.4 }}>
                        <Checkbox size="small" checked={statusFilter.includes('ASIGNADA')} sx={{ p: 0.4, mr: 0.5 }} />
                        <ListItemText primary="PROCESO" primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: statusFilter.includes('ASIGNADA') ? 800 : 400 }} />
                      </MenuItem>
                      <MenuItem value="TERMINADA" sx={{ fontSize: '0.78rem', py: 0.4 }}>
                        <Checkbox size="small" checked={statusFilter.includes('TERMINADA')} sx={{ p: 0.4, mr: 0.5 }} />
                        <ListItemText primary="TERMINADA" primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: statusFilter.includes('TERMINADA') ? 800 : 400 }} />
                      </MenuItem>
                      <MenuItem value="CAPITALIZADA" sx={{ fontSize: '0.78rem', py: 0.4 }}>
                        <Checkbox size="small" checked={statusFilter.includes('CAPITALIZADA')} sx={{ p: 0.4, mr: 0.5 }} />
                        <ListItemText primary="CAPITALIZADA" primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: statusFilter.includes('CAPITALIZADA') ? 800 : 400 }} />
                      </MenuItem>
                      <MenuItem value="CANCELADA" sx={{ fontSize: '0.78rem', py: 0.4 }}>
                        <Checkbox size="small" checked={statusFilter.includes('CANCELADA')} sx={{ p: 0.4, mr: 0.5 }} />
                        <ListItemText primary="CANCELADA" primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: statusFilter.includes('CANCELADA') ? 800 : 400 }} />
                      </MenuItem>
                    </Select>
                  </Box>
                );
              }

              if (kind === 'geos') {
                return (
                  <Box key={key}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', mb: 0.4, display: 'block', fontSize: '0.68rem' }}>
                      {colLabel}
                    </Typography>
                    <Select
                      size="small"
                      fullWidth
                      value={colTextFilters[key] || 'TODOS'}
                      onChange={(e) => setColText(key, String(e.target.value))}
                      sx={{ height: 34, fontSize: '0.78rem', bgcolor: '#ffffff', borderRadius: '8px' }}
                    >
                      <MenuItem value="TODOS" sx={{ fontSize: '0.78rem' }}>TODOS</MenuItem>
                      <MenuItem value="CON" sx={{ fontSize: '0.78rem' }}>Con coordenadas</MenuItem>
                      <MenuItem value="SIN" sx={{ fontSize: '0.78rem' }}>Sin coordenadas</MenuItem>
                    </Select>
                  </Box>
                );
              }

              if (kind === 'plano') {
                return (
                  <Box key={key}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', mb: 0.4, display: 'block', fontSize: '0.68rem' }}>
                      {colLabel}
                    </Typography>
                    <Select
                      size="small"
                      fullWidth
                      value={colTextFilters[key] || 'TODOS'}
                      onChange={(e) => setColText(key, String(e.target.value))}
                      sx={{ height: 34, fontSize: '0.78rem', bgcolor: '#ffffff', borderRadius: '8px' }}
                    >
                      <MenuItem value="TODOS" sx={{ fontSize: '0.78rem' }}>TODOS</MenuItem>
                      <MenuItem value="CON" sx={{ fontSize: '0.78rem' }}>Con plano PDF</MenuItem>
                      <MenuItem value="SIN" sx={{ fontSize: '0.78rem' }}>Sin plano</MenuItem>
                    </Select>
                  </Box>
                );
              }

              if (kind === 'select') {
                const opts = columnSelectOptions[key] || [];
                return (
                  <Box key={key}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', mb: 0.4, display: 'block', fontSize: '0.68rem' }}>
                      {colLabel}
                    </Typography>
                    <Select
                      size="small"
                      fullWidth
                      value={colTextFilters[key] || 'TODOS'}
                      onChange={(e) => setColText(key, String(e.target.value))}
                      sx={{ height: 34, fontSize: '0.78rem', bgcolor: '#ffffff', borderRadius: '8px' }}
                    >
                      <MenuItem value="TODOS" sx={{ fontSize: '0.78rem' }}>
                        TODOS{opts.length > 0 ? ` (${opts.length})` : ''}
                      </MenuItem>
                      {opts.map((opt) => (
                        <MenuItem key={opt} value={opt} sx={{ fontSize: '0.78rem' }}>
                          {opt}
                        </MenuItem>
                      ))}
                    </Select>
                  </Box>
                );
              }

              if (kind === 'numberRange') {
                const range = colRangeFilters[key] || { min: '', max: '' };
                return (
                  <Box key={key}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', mb: 0.4, display: 'block', fontSize: '0.68rem' }}>
                      {colLabel}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                      <TextField
                        size="small"
                        type="number"
                        placeholder="Mín"
                        value={range.min}
                        onChange={(e) => setColRange(key, 'min', e.target.value)}
                        sx={{ bgcolor: '#ffffff', '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.78rem', borderRadius: '8px' } }}
                      />
                      <Typography variant="body2" sx={{ color: '#94a3b8' }}>-</Typography>
                      <TextField
                        size="small"
                        type="number"
                        placeholder="Máx"
                        value={range.max}
                        onChange={(e) => setColRange(key, 'max', e.target.value)}
                        sx={{ bgcolor: '#ffffff', '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.78rem', borderRadius: '8px' } }}
                      />
                    </Box>
                  </Box>
                );
              }

              if (kind === 'dateRange') {
                const range = colRangeFilters[key] || { min: '', max: '' };
                return (
                  <Box key={key} sx={{ gridColumn: { xs: '1', sm: 'span 2' } }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', mb: 0.4, display: 'block', fontSize: '0.68rem' }}>
                      {colLabel}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                      <TextField
                        size="small"
                        type="date"
                        InputLabelProps={{ shrink: true }}
                        value={range.min}
                        onChange={(e) => setColRange(key, 'min', e.target.value)}
                        sx={{ bgcolor: '#ffffff', flex: 1, '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.78rem', borderRadius: '8px' } }}
                      />
                      <Typography variant="body2" sx={{ color: '#94a3b8' }}>a</Typography>
                      <TextField
                        size="small"
                        type="date"
                        InputLabelProps={{ shrink: true }}
                        value={range.max}
                        onChange={(e) => setColRange(key, 'max', e.target.value)}
                        sx={{ bgcolor: '#ffffff', flex: 1, '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.78rem', borderRadius: '8px' } }}
                      />
                    </Box>
                  </Box>
                );
              }

              // Texto libre por columna
              return (
                <Box key={key}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', mb: 0.4, display: 'block', fontSize: '0.68rem' }}>
                    {colLabel}
                  </Typography>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder={`Filtrar ${col.label}...`}
                    value={colTextFilters[key] || ''}
                    onChange={(e) => setColText(key, e.target.value)}
                    sx={{
                      bgcolor: '#ffffff',
                      '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.78rem', borderRadius: '8px' },
                    }}
                  />
                </Box>
              );
            })}
          </Box>

          {/* Footer summary inside panel */}
          <Box sx={{ mt: 1.75, pt: 1.25, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              Mostrando <strong>{filtered.length}</strong> de <strong>{rows.length}</strong> registros ({filterableColumns.length} columnas filtrables)
            </Typography>
            {activeFiltersCount > 0 && (
              <Typography variant="caption" sx={{ color: 'var(--verde-cfe)', fontWeight: 700 }}>
                Filtros activos: {activeFiltersCount}
              </Typography>
            )}
          </Box>
        </Box>
      </Collapse>
      )}

      <TableContainer
        ref={tableContainerRef}
        sx={{
          width: '100%',
          maxHeight: { xs: 'calc(100vh - 300px)', sm: 'calc(100vh - 255px)' },
          overflowY: 'auto',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
        }}
      >
        <Table
          size="small"
          stickyHeader
          sx={{
            minWidth: { xs: '980px', md: '100%' },
            tableLayout: 'fixed',
            borderCollapse: 'separate',
            borderSpacing: 0,
          }}
        >
          <TableHead>
            <TableRow>
              {visibleColumns.map((col) => (
                <TableCell
                  key={String(col.key)}
                  align={col.align || 'center'}
                  sx={{
                    width: (col as any).width || 'auto',
                    minWidth: (col as any).minWidth || undefined,
                    fontWeight: '800',
                    fontSize: '0.74rem',
                    letterSpacing: '0.3px',
                    backgroundColor: '#eef6f3 !important',
                    color: '#005a3c',
                    py: 1.0,
                    px: 0.6,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    textAlign: col.align || 'center',
                    borderBottom: '2.5px solid #008E60 !important',
                    borderRight: 'none !important',
                    '&:last-child': {
                      borderRight: 'none !important',
                      pr: 1.2,
                    },
                  }}
                >
                  {col.sortable !== false ? (
                    <TableSortLabel
                      active={orderBy === col.key}
                      direction={orderBy === col.key ? orderDir : 'asc'}
                      onClick={() => handleSort(col.key)}
                      sx={{
                        width: '100%',
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: col.align === 'left' ? 'flex-start' : col.align === 'right' ? 'flex-end' : 'center',
                        textAlign: col.align || 'center',
                        margin: 0,
                        padding: 0,
                        '& .MuiTableSortLabel-icon': {
                          position: 'absolute',
                          right: '2px',
                          display: orderBy === col.key ? 'inline-block !important' : 'none !important',
                          margin: '0 !important',
                          width: '14px',
                          height: '14px',
                        },
                        '&.Mui-active': {
                          color: '#005a3c !important',
                          '& .MuiTableSortLabel-icon': {
                            color: '#008E60 !important',
                          },
                        },
                      }}
                    >
                      {col.label}
                    </TableSortLabel>
                  ) : (
                    <Box sx={{ width: '100%', textAlign: col.align || 'center', userSelect: 'none' }}>
                      {col.label}
                    </Box>
                  )}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {sorted.map((row, idx) => {
              let className = '';
              const hasFechaTerminoCampo = !!(row.fechaTerminoCampo && String(row.fechaTerminoCampo).trim() !== '');
              const hasFechaTerminoConstruccion = !!(
                (row.fechaFinConstruccion && String(row.fechaFinConstruccion).trim() !== '') ||
                (row.fechaTermino && String(row.fechaTermino).trim() !== '')
              );

              if (row.estatus === 'CANCELADA') {
                className = 'status-cancelada';
              } else if (row.estatus === 'CAPITALIZADA') {
                if (!hasFechaTerminoCampo) {
                  className = 'status-anomaly-red';
                } else {
                  className = 'status-capitalizada';
                }
              } else if (hasFechaTerminoCampo) {
                className = 'status-terminada';
              } else if (hasFechaTerminoConstruccion && !hasFechaTerminoCampo) {
                className = 'status-conexion-yellow';
              } else if (row.estatus === 'PENDIENTE') {
                className = 'status-pendiente';
              } else if (row.estatus === 'ASIGNADA') {
                className = 'status-asignada';
              }
              return (
                <TableRow key={idx} hover className={className}>
                  {visibleColumns.map((col) => {
                    const alignment = col.align || 'center';
                    const isTipoObra = col.key === 'tipoObra';
                    return (
                      <TableCell
                        key={String(col.key)}
                        align={alignment}
                        sx={{
                          width: (col as any).width || 'auto',
                          minWidth: (col as any).minWidth || undefined,
                          py: 0.85,
                          px: 0.6,
                          fontSize: '0.78rem',
                          textAlign: alignment,
                          borderRight: 'none !important',
                          borderBottom: '1px solid #cbd5e1 !important',
                          '&:last-child': {
                            borderRight: 'none !important',
                            pr: 1.2,
                          },
                          overflow: isTipoObra ? 'visible' : 'hidden',
                          textOverflow: isTipoObra ? 'clip' : 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {col.render ? col.render(row) : row[col.key]}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
            {sorted.length === 0 && (
              <TableRow>
                <TableCell colSpan={visibleColumns.length} align="center" sx={{ py: 4, color: 'var(--color-text-light)' }}>
                  {emptyMessage || 'No se encontraron registros.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Small count indicator at the bottom */}
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1.5, pr: 1 }}>
        <Typography variant="caption" sx={{ color: 'var(--color-text-light)', fontWeight: 600 }}>
          Total de registros: {sorted.length}
        </Typography>
      </Box>
    </Paper>
  );
}

