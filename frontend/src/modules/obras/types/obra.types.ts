export interface Obra {
  id: string;
  solicitudPo: string;
  anio: string;
  anioSolicitud?: string;
  at: string;
  obra: string;
  tipoObra: string;
  rd: string;
  nombreSolicitante: string;
  orden: string;
  activo: string;
  ordenRetiro?: string;
  fechaAsignacion?: string;
  fechaFinConstruccion?: string;
  fechaTerminoCampo?: string;
  fechaCapitalizacion?: string;
  diasSinCapitalizar?: number;
  diasObraAPORTACIONES?: number;
  contrato?: string;
  conceptos?: { [conceptName: string]: number };
  estimaciones?: any[];
  planoPdf?: string;
  poblacion?: string;
  municipio?: string;
  area?: string;
  nombreArea?: string;
  zona?: string;
  fechaProgramada?: string;
  fechaPago?: string;
  fechaAut?: string;
  fechaSupervision?: string;
  visitasSupervision?: number;
  numeroEstimacion?: string;
  importeEstimacion?: string;
  deducciones?: string;

  // Reports and contractor metadata fields
  oficioConsecutivo?: number;
  oficio?: string;
  contratista?: string;
  atRetiro?: string;
  siadRetiro?: string;
  numeroOficio?: string;
  coordenadaX?: string;
  coordenadaY?: string;
  fechaCancelacion?: string;
  clasificacionOym?: boolean;
  fechaClasificacionOym?: string;

  estatus: 'PENDIENTE' | 'ASIGNADA' | 'TERMINADA' | 'CAPITALIZADA' | 'CANCELADA';
}
