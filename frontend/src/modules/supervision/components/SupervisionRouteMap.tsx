import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Chip,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import MapIcon from '@mui/icons-material/Map';
import SatelliteAltIcon from '@mui/icons-material/SatelliteAlt';
import LocationOffIcon from '@mui/icons-material/LocationOff';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DayOfWeekIndex, DaySchedule } from '../types/supervision.types';

interface SupervisionRouteMapProps {
  days: DaySchedule[];
  selectedDayIndex: DayOfWeekIndex | 'ALL';
  onSelectDay: (dayIndex: DayOfWeekIndex | 'ALL') => void;
}

type MapTileMode = 'streets' | 'satellite';

const DEFAULT_CENTER: [number, number] = [19.5159, -101.609]; // Pátzcuaro, Michoacán

function escapeHtml(raw?: string | number | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createNumberedMarkerIcon(color: string, stopOrder: number): L.DivIcon {
  return L.divIcon({
    className: 'supervision-custom-marker',
    html: `<div style="
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background-color: ${color};
      color: #ffffff;
      border: 2.5px solid #ffffff;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 13px;
      font-family: system-ui, -apple-system, sans-serif;
    ">${stopOrder}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}

export const SupervisionRouteMap: React.FC<SupervisionRouteMapProps> = ({
  days,
  selectedDayIndex,
  onSelectDay,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);

  const [tileMode, setTileMode] = useState<MapTileMode>('streets');

  const visibleDays = useMemo(() => {
    if (selectedDayIndex === 'ALL') return days;
    return days.filter((d) => d.dayIndex === selectedDayIndex);
  }, [days, selectedDayIndex]);

  const gpsStats = useMemo(() => {
    let withGps = 0;
    let withoutGps = 0;
    for (const day of visibleDays) {
      for (const item of day.items) {
        if (item.hasGps) withGps += 1;
        else withoutGps += 1;
      }
    }
    return { withGps, withoutGps };
  }, [visibleDays]);

  // Inicializar mapa Leaflet una sola vez
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 10,
      scrollWheelZoom: true,
    });

    tileLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  // Actualizar capa base (Calles / Satélite)
  useEffect(() => {
    const tileGroup = tileLayerRef.current;
    if (!tileGroup) return;

    tileGroup.clearLayers();

    if (tileMode === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Tiles © Esri', maxZoom: 19 },
      ).addTo(tileGroup);

      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.75 },
      ).addTo(tileGroup);
    } else {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(tileGroup);
    }
  }, [tileMode]);

  // Dibujar rutas y marcadores numerados por día
  useEffect(() => {
    const map = mapRef.current;
    const routeGroup = routeLayerRef.current;
    if (!map || !routeGroup) return;

    routeGroup.clearLayers();
    const allCoords: [number, number][] = [];

    for (const day of visibleDays) {
      const gpsStops = day.items.filter(
        (item) => item.hasGps && item.lat !== null && item.lng !== null,
      );
      if (gpsStops.length === 0) continue;

      const dayLatLngs: [number, number][] = [];

      for (const item of gpsStops) {
        const lat = item.lat as number;
        const lng = item.lng as number;
        dayLatLngs.push([lat, lng]);
        allCoords.push([lat, lng]);

        const marker = L.marker([lat, lng], {
          icon: createNumberedMarkerIcon(day.color, item.stopOrder),
        });

        const title = escapeHtml(
          [item.obra.at, item.obra.obra].filter(Boolean).join(' · ') || item.obra.solicitudPo,
        );
        const locationText = escapeHtml(
          [item.obra.municipio, item.obra.poblacion].filter(Boolean).join(' · ') || 'Sin ubicación',
        );
        const distanceLabel =
          item.stopOrder === 1
            ? 'Parada inicial de la ruta'
            : item.distanceFromPrevKm !== null
              ? `+${item.distanceFromPrevKm} km desde parada #${item.stopOrder - 1}`
              : 'Siguiente parada';
        const urgencyText =
          item.hasTerminoCampo && item.diasSinSupervisar !== null
            ? `Término campo: ${item.obra.fechaTerminoCampo} (${item.diasSinSupervisar}d sin supervisar)`
            : item.diasParaVencerse < 999
              ? item.diasParaVencerse < 0
                ? `En proceso · Vencida hace ${Math.abs(item.diasParaVencerse)} día(s)`
                : `En proceso · Vence en ${item.diasParaVencerse} día(s)`
              : 'En proceso';
        const mapsLink = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

        marker.bindPopup(
          `<div style="min-width: 210px; font-family: system-ui, -apple-system, sans-serif; line-height: 1.4;">
            <div style="display:flex; align-items:center; gap:6px; margin-bottom:4px;">
              <span style="background:${day.color}; color:#fff; font-weight:800; font-size:11px; padding:2px 7px; border-radius:10px;">
                ${escapeHtml(day.dayName)} · #${item.stopOrder}
              </span>
            </div>
            <div style="font-weight:800; font-size:13px; color:#0f172a;">${title}</div>
            <div style="font-size:11.5px; color:#475569; margin-top:2px;">${escapeHtml(item.obra.solicitudPo)}</div>
            <div style="font-size:11.5px; color:#334155; margin-top:4px;">📍 ${locationText}</div>
            <div style="font-size:11px; color:#0f766e; margin-top:2px; font-weight:600;">🚗 ${escapeHtml(distanceLabel)}</div>
            <div style="font-size:11px; color:#64748b; margin-top:2px;">⏱ ${escapeHtml(urgencyText)}</div>
            <div style="margin-top:8px;">
              <a href="${mapsLink}" target="_blank" rel="noopener noreferrer" style="color:#008E60; font-weight:700; font-size:12px; text-decoration:none;">
                Abrir punto en Google Maps ↗
              </a>
            </div>
          </div>`,
        );

        marker.addTo(routeGroup);
      }

      if (dayLatLngs.length >= 2) {
        L.polyline(dayLatLngs, {
          color: day.color,
          weight: 3.5,
          opacity: 0.85,
          dashArray: '8, 6',
        }).addTo(routeGroup);
      }
    }

    if (allCoords.length === 1) {
      map.setView(allCoords[0], 14);
    } else if (allCoords.length > 1) {
      const bounds = L.latLngBounds(allCoords);
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 14 });
    } else {
      map.setView(DEFAULT_CENTER, 10);
    }

    map.invalidateSize();
  }, [visibleDays]);

  return (
    <Paper
      elevation={0}
      sx={{
        borderRadius: 3,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        bgcolor: '#ffffff',
      }}
    >
      {/* Header del mapa y filtros por día */}
      <Box
        sx={{
          px: 2.5,
          py: 1.75,
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          bgcolor: '#f8fafc',
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
            Mapa de Rutas por Día
          </Typography>
          <Typography variant="caption" sx={{ color: '#64748b' }}>
            Los pines numerados muestran el orden sugerido de visita y el color corresponde al día asignado.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {gpsStats.withoutGps > 0 && (
            <Chip
              size="small"
              icon={<LocationOffIcon sx={{ fontSize: 15 }} />}
              label={`${gpsStats.withoutGps} sin GPS (agrupadas por municipio)`}
              sx={{
                bgcolor: '#fef3c7',
                color: '#92400e',
                fontWeight: 600,
                fontSize: '0.73rem',
              }}
            />
          )}

          <ToggleButtonGroup
            size="small"
            exclusive
            value={tileMode}
            onChange={(_e, next: MapTileMode | null) => {
              if (next) setTileMode(next);
            }}
            sx={{ bgcolor: '#ffffff' }}
          >
            <ToggleButton value="streets" sx={{ textTransform: 'none', fontWeight: 600, px: 1.2 }}>
              <MapIcon sx={{ fontSize: 16, mr: 0.5 }} />
              Vial
            </ToggleButton>
            <ToggleButton value="satellite" sx={{ textTransform: 'none', fontWeight: 600, px: 1.2 }}>
              <SatelliteAltIcon sx={{ fontSize: 16, mr: 0.5 }} />
              Satélite
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Box>

      {/* Leyenda / filtro rápido de días */}
      <Box
        sx={{
          px: 2.5,
          py: 1.25,
          borderBottom: '1px solid #f1f5f9',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 0.75,
        }}
      >
        <Chip
          label="Todos los días"
          size="small"
          clickable
          onClick={() => onSelectDay('ALL')}
          sx={{
            fontWeight: 700,
            bgcolor: selectedDayIndex === 'ALL' ? '#0f172a' : '#f1f5f9',
            color: selectedDayIndex === 'ALL' ? '#ffffff' : '#334155',
          }}
        />
        {days.map((day) => {
          const isSelected = selectedDayIndex === day.dayIndex;
          const count = day.items.length;
          return (
            <Chip
              key={day.dayKey}
              label={`${day.shortName} (${count})`}
              size="small"
              clickable
              onClick={() => onSelectDay(isSelected ? 'ALL' : day.dayIndex)}
              sx={{
                fontWeight: 700,
                border: `1.5px solid ${day.color}`,
                bgcolor: isSelected ? day.color : '#ffffff',
                color: isSelected ? '#ffffff' : day.color,
                opacity: count === 0 && !isSelected ? 0.5 : 1,
              }}
            />
          );
        })}
      </Box>

      {/* Contenedor Leaflet */}
      <Box
        ref={containerRef}
        sx={{
          width: '100%',
          height: { xs: 320, md: 400 },
          position: 'relative',
          zIndex: 1,
        }}
      />
    </Paper>
  );
};
