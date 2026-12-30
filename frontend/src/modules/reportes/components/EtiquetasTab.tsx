import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import ReusableTable, { Column } from '../../../components/Table/ReusableTable';
import { Obra } from '../../obras/types/obra.types';

interface EtiquetasTabProps {
  obras: Obra[];
  etiquetasColumns: Column<Obra>[];
  onPrint: () => void;
  selectedCount: number;
}

export const EtiquetasTab: React.FC<EtiquetasTabProps> = ({
  obras,
  etiquetasColumns,
  onPrint,
  selectedCount,
}) => {
  const etiquetasToolbar = (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 1.5,
        width: '100%',
      }}
    >
      <Typography variant="body2" sx={{ color: '#64748b', fontSize: '0.82rem' }}>
        Selecciona las obras y presiona <strong>"Generar Etiquetas"</strong>.
      </Typography>
      <Button
        variant="contained"
        size="small"
        startIcon={<PrintIcon />}
        onClick={onPrint}
        disabled={selectedCount === 0}
        sx={{
          borderRadius: '10px',
          textTransform: 'none',
          fontWeight: 700,
          px: 2.2,
          height: 38,
          whiteSpace: 'nowrap',
          backgroundColor: '#008E60',
          '&:hover': { backgroundColor: '#007650' },
          boxShadow: '0 2px 6px rgba(0, 142, 96, 0.22)',
        }}
      >
        Generar Etiquetas ({selectedCount})
      </Button>
    </Box>
  );

  return (
    <ReusableTable
      columns={etiquetasColumns}
      rows={obras}
      showStatusFilter={false}
      showTipoObraFilter={false}
      showAnioFilter={false}
      showColorFilter={false}
      showAdvancedFilters={false}
      toolbarExtra={etiquetasToolbar}
    />
  );
};
