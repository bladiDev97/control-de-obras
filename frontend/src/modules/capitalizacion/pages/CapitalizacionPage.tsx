import React, { useEffect, useState, useCallback } from 'react';
import { Box, Tab, Tabs, TextField, Typography } from '@mui/material';
import { obrasService } from '../../obras/services/obras.service';
import ReusableTable, { Column } from '../../../components/Table/ReusableTable';
import ReusableModal from '../../../components/Modal/ReusableModal';
import { Obra } from '../../obras/types/obra.types';
import { ReporteConciliacionTab } from '../components/ReporteConciliacionTab';

export default function CapitalizacionPage() {
  const [activeTab, setActiveTab] = useState<'pendientes' | 'conciliacion'>('pendientes');
  const [obras, setObras] = useState<Obra[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Obra | null>(null);
  const [fechaCapitalizacion, setFechaCapitalizacion] = useState<string>(
    new Date().toISOString().slice(0, 10),
  );

  const fetchObras = useCallback(async () => {
    setLoading(true);
    try {
      const data = await obrasService.getCapitalizar();
      setObras(data);
    } catch (err) {
      console.error('Error cargando obras para capitalizar:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchObras();
  }, [fetchObras]);

  const handleConfirmCapitalizar = async () => {
    if (!selected) return;
    try {
      await obrasService.update({
        solicitudPo: selected.id,
        fechaCapitalizacion,
      });
      setSelected(null);
      fetchObras();
    } catch (err) {
      console.error('Error al capitalizar obra:', err);
    }
  };

  const columns: Column<Obra>[] = [
    {
      key: 'solicitudPo',
      label: 'Solicitud/PO',
      render: (row) => (
        <span
          onClick={() => {
            setSelected(row);
            setFechaCapitalizacion(new Date().toISOString().slice(0, 10));
          }}
          style={{ cursor: 'pointer', color: '#008E60', fontWeight: 'bold', textDecoration: 'underline' }}
        >
          {row.solicitudPo}
        </span>
      ),
    },
    {
      key: 'at',
      label: 'AT',
      render: (row) => {
        const hasFechaTermino = !!(row.fechaFinConstruccion && String(row.fechaFinConstruccion).trim() !== '');
        const dias = hasFechaTermino ? row.diasSinCapitalizar : undefined;
        let color = '#555';
        let bg = '#f5f5f5';
        if (typeof dias === 'number') {
          color = '#2e7d32';
          bg = '#e8f5e9';
          if (dias >= 17) { color = '#c62828'; bg = '#ffebee'; }
          else if (dias >= 11) { color = '#ef6c00'; bg = '#fff3e0'; }
        }

        return (
          <span style={{ backgroundColor: bg, color, padding: '3px 8px', borderRadius: '8px', fontWeight: '800' }}>
            {row.at || '-'}
          </span>
        );
      }
    },
    {
      key: 'obra',
      label: 'Obra',
      render: (row) => {
        const hasFechaTermino = !!(row.fechaFinConstruccion && String(row.fechaFinConstruccion).trim() !== '');
        const dias = hasFechaTermino ? row.diasSinCapitalizar : undefined;
        let color = '#555';
        let bg = '#f5f5f5';
        if (typeof dias === 'number') {
          color = '#2e7d32';
          bg = '#e8f5e9';
          if (dias >= 17) { color = '#c62828'; bg = '#ffebee'; }
          else if (dias >= 11) { color = '#ef6c00'; bg = '#fff3e0'; }
        }

        return (
          <span style={{ backgroundColor: bg, color, padding: '3px 8px', borderRadius: '8px', fontWeight: '800' }}>
            {row.obra || '-'}
          </span>
        );
      }
    },
    { key: 'anio', label: 'Año' },
    { key: 'activo', label: 'Activo' },
    { key: 'orden', label: 'Orden' },
    { key: 'fechaAsignacion', label: 'Fecha de Inicio' },
    { key: 'fechaFinConstruccion', label: 'Fecha de Término' },
    {
      key: 'diasSinCapitalizar',
      label: 'Días sin Capitalizar',
      render: (row) => {
        const hasFechaTermino = !!(row.fechaFinConstruccion && String(row.fechaFinConstruccion).trim() !== '');
        if (!hasFechaTermino || row.diasSinCapitalizar === undefined || row.diasSinCapitalizar === null) {
          return (
            <span
              onClick={() => {
                setSelected(row);
                setFechaCapitalizacion(new Date().toISOString().slice(0, 10));
              }}
              style={{ color: '#888', fontStyle: 'italic', cursor: 'pointer', textDecoration: 'underline' }}
            >
              -
            </span>
          );
        }

        const dias = row.diasSinCapitalizar;
        let color = '#2e7d32'; // Verde (10 o menor)
        if (dias >= 17) color = '#c62828'; // Rojo (a partir de 17 días)
        else if (dias >= 11) color = '#ef6c00'; // Amarillo/Naranja (de 11 a 16 días)

        return (
          <span
            onClick={() => {
              setSelected(row);
              setFechaCapitalizacion(new Date().toISOString().slice(0, 10));
            }}
            style={{ color, fontWeight: 'bold', cursor: 'pointer', textDecoration: 'underline' }}
          >
            {dias} {dias === 1 ? 'día' : 'días'}
          </span>
        );
      },
    },
  ];

  return (
    <div>
      <h1 className="page-title">
        {activeTab === 'pendientes'
          ? 'Obras Pendientes de Capitalizar'
          : 'Reporte de Oficios de Conciliación'}
      </h1>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs
          value={activeTab}
          onChange={(_, val: 'pendientes' | 'conciliacion') => setActiveTab(val)}
          textColor="primary"
          indicatorColor="primary"
        >
          <Tab
            label="Pendientes de Capitalizar"
            value="pendientes"
            sx={{ fontWeight: 700, textTransform: 'none' }}
          />
          <Tab
            label="Reporte de Oficios de Conciliación"
            value="conciliacion"
            sx={{ fontWeight: 700, textTransform: 'none' }}
          />
        </Tabs>
      </Box>

      {activeTab === 'pendientes' ? (
        loading ? (
          <Typography>Cargando obras...</Typography>
        ) : (
          <ReusableTable
            columns={columns}
            rows={obras}
            defaultOrderBy="diasSinCapitalizar"
            defaultOrderDir="desc"
            showTipoObraFilter={false}
            showAnioFilter={false}
            showAdvancedFilters={false}
            exportFileName="obras_pendientes_capitalizar"
          />
        )
      ) : (
        <ReporteConciliacionTab />
      )}

      <ReusableModal
        open={!!selected}
        title={`Capitalizar Obra / PO: ${selected?.solicitudPo}`}
        onClose={() => setSelected(null)}
        onConfirm={handleConfirmCapitalizar}
      >
        <div style={{ marginTop: '8px' }}>
          <TextField
            label="Fecha de Capitalización"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={fechaCapitalizacion}
            onChange={(e) => setFechaCapitalizacion(e.target.value)}
            fullWidth
          />
        </div>
      </ReusableModal>
    </div>
  );
}
