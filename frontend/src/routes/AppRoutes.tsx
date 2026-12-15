import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import ObrasPage from '../modules/obras/pages/ObrasPage';
import BitacorasPage from '../modules/bitacoras/pages/BitacorasPage';
import CapitalizacionPage from '../modules/capitalizacion/pages/CapitalizacionPage';
import ExcelImportPage from '../modules/excelImport/pages/ExcelImportPage';
import ReportesPage from '../modules/reportes/pages/ReportesPage';
import ContratosPage from '../modules/contratos/pages/ContratosPage';
import ContratoDetailPage from '../modules/contratos/pages/ContratoDetailPage';
import PersonalPage from '../modules/personal/pages/PersonalPage';
import { ConfiguracionPage } from '../modules/configuracion/pages/ConfiguracionPage';
import MapaPage from '../modules/mapa/pages/MapaPage';
import SupervisionPage from '../modules/supervision/pages/SupervisionPage';
import LoginPage from '../modules/auth/pages/LoginPage';
import UsuariosPage from '../modules/auth/pages/UsuariosPage';
import { ProtectedRoute } from '../modules/auth/components/ProtectedRoute';

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/obras" replace />} />
        <Route path="obras" element={<ObrasPage />} />
        <Route path="supervision" element={<SupervisionPage />} />
        <Route path="bitacoras" element={<BitacorasPage />} />
        <Route path="capitalizacion" element={<CapitalizacionPage />} />
        <Route path="contratos" element={<ContratosPage />} />
        <Route path="contratos/:numeroContrato" element={<ContratoDetailPage />} />
        <Route path="personal" element={<PersonalPage />} />
        <Route path="reportes" element={<ReportesPage />} />
        <Route path="configuracion" element={<ConfiguracionPage />} />
        <Route path="excel" element={<ExcelImportPage />} />
        <Route
          path="usuarios"
          element={
            <ProtectedRoute requiredRole="SUPER_ADMIN">
              <UsuariosPage />
            </ProtectedRoute>
          }
        />
      </Route>

      {/* Standalone map window — same-origin so window reuse works perfectly */}
      <Route
        path="mapa"
        element={
          <ProtectedRoute>
            <MapaPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/obras" replace />} />
    </Routes>
  );
}
