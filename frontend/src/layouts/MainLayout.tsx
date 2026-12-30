import React, { useState } from 'react';
import {
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Box,
  Avatar,
  Select,
  MenuItem,
  Chip,
  Menu,
  Divider,
  Tooltip,
} from '@mui/material';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import AssignmentIcon from '@mui/icons-material/Assignment';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import BookIcon from '@mui/icons-material/Book';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import DescriptionIcon from '@mui/icons-material/Description';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import SettingsIcon from '@mui/icons-material/Settings';
import PeopleIcon from '@mui/icons-material/People';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import LogoutIcon from '@mui/icons-material/Logout';
import { useAuth } from '../modules/auth/context/AuthContext';

const drawerWidth = 280;

const baseMenuItems = [
  { label: 'Obras', path: '/obras', icon: <AssignmentIcon /> },
  { label: 'Calendario Supervisión', path: '/supervision', icon: <CalendarMonthIcon /> },
  { label: 'Bitácoras', path: '/bitacoras', icon: <BookIcon /> },
  { label: 'Capitalización', path: '/capitalizacion', icon: <AttachMoneyIcon /> },
  { label: 'Contratos (Finanzas)', path: '/contratos', icon: <AccountBalanceWalletIcon /> },
  { label: 'Datos CFE', path: '/personal', icon: <AssignmentIndIcon /> },
  { label: 'Reportes', path: '/reportes', icon: <DescriptionIcon /> },
  { label: 'Configurar Conexión', path: '/configuracion', icon: <SettingsIcon /> },
  { label: 'Importar Solicitudes', path: '/excel', icon: <CloudUploadIcon /> },
];

export default function MainLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isSuperAdmin, zonas, activeZonaId, activeZona, selectZona, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userMenuAnchor, setUserMenuAnchor] = useState<null | HTMLElement>(null);

  const menuItems = isSuperAdmin
    ? [...baseMenuItems, { label: 'Usuarios y Roles', path: '/usuarios', icon: <PeopleIcon /> }]
    : baseMenuItems;

  const initials = (user?.nombre || user?.email || 'US')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const handleToggleDrawer = (open: boolean) => (event: React.KeyboardEvent | React.MouseEvent) => {
    if (
      event.type === 'keydown' &&
      ((event as React.KeyboardEvent).key === 'Tab' || (event as React.KeyboardEvent).key === 'Shift')
    ) {
      return;
    }
    setDrawerOpen(open);
  };

  const handleLogout = () => {
    setUserMenuAnchor(null);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-container">
      {/* Header */}
      <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
        <Toolbar sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.25, sm: 1.75 }, minWidth: 0 }}>
            <Tooltip title="Abrir menú de navegación">
              <Box
                component="button"
                type="button"
                aria-label="Abrir menú de navegación"
                onClick={() => setDrawerOpen(true)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  px: 1,
                  py: 0.75,
                  ml: -0.75,
                  borderRadius: '10px',
                  bgcolor: 'transparent',
                  border: '1px solid transparent',
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: 'background-color 0.18s ease, border-color 0.18s ease, transform 0.12s ease',
                  '&:hover': {
                    bgcolor: 'rgba(255,255,255,0.16)',
                    borderColor: 'rgba(255,255,255,0.22)',
                  },
                  '&:active': {
                    transform: 'scale(0.97)',
                  },
                }}
              >
                <Box
                  component="img"
                  src="/cfe-logo-compact.png"
                  alt="CFE"
                  sx={{
                    height: { xs: 24, sm: 28 },
                    width: 'auto',
                    display: 'block',
                    filter: 'brightness(0) invert(1)',
                    userSelect: 'none',
                  }}
                />
              </Box>
            </Tooltip>

            <Box
              sx={{
                width: '1px',
                height: 22,
                bgcolor: 'rgba(255,255,255,0.34)',
                flexShrink: 0,
              }}
            />

            <Typography
              variant="h6"
              noWrap
              onClick={() => navigate('/obras')}
              sx={{
                fontWeight: 800,
                letterSpacing: '-0.01em',
                color: '#ffffff',
                fontSize: { xs: '1rem', sm: '1.12rem' },
                cursor: 'pointer',
              }}
            >
              Control de Obras
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 } }}>
            {/* Selector de Zona para SUPER_ADMIN o Chip fijo para USUARIO_ZONA */}
            {isSuperAdmin && zonas.length > 0 ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <LocationOnIcon sx={{ color: '#ffffff', fontSize: 18, display: { xs: 'none', sm: 'block' } }} />
                <Select
                  size="small"
                  value={activeZonaId || ''}
                  onChange={(e) => selectZona(String(e.target.value))}
                  sx={{
                    color: '#ffffff',
                    bgcolor: 'rgba(255,255,255,0.16)',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    height: 34,
                    minWidth: { xs: 130, sm: 175 },
                    '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.35)' },
                    '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#ffffff' },
                    '& .MuiSvgIcon-root': { color: '#ffffff' },
                  }}
                >
                  {zonas.map((z) => {
                    const zId = z.id || z.sk?.replace(/^zona#/, '') || '';
                    return (
                      <MenuItem key={zId} value={zId}>
                        {z.zona}
                      </MenuItem>
                    );
                  })}
                </Select>
              </Box>
            ) : (
              <Chip
                icon={<LocationOnIcon sx={{ color: '#ffffff !important', fontSize: 16 }} />}
                label={activeZona?.zona || user?.zonaNombre || 'Zona'}
                size="small"
                sx={{
                  bgcolor: 'rgba(255,255,255,0.18)',
                  color: '#ffffff',
                  fontWeight: 700,
                  border: '1px solid rgba(255,255,255,0.3)',
                }}
              />
            )}

            <IconButton
              onClick={(e) => setUserMenuAnchor(e.currentTarget)}
              sx={{ p: 0.25 }}
              aria-label="cuenta de usuario"
            >
              <Avatar
                sx={{
                  bgcolor: '#ffffff',
                  color: 'var(--verde-cfe)',
                  width: 34,
                  height: 34,
                  fontSize: '0.85rem',
                  fontWeight: 'bold',
                }}
              >
                {initials || 'US'}
              </Avatar>
            </IconButton>

            <Menu
              anchorEl={userMenuAnchor}
              open={Boolean(userMenuAnchor)}
              onClose={() => setUserMenuAnchor(null)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
              transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            >
              <Box sx={{ px: 2, py: 1.2, minWidth: 220 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  {user?.nombre}
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                  {user?.email}
                </Typography>
                <Chip
                  size="small"
                  label={isSuperAdmin ? 'SUPER ADMIN' : `USUARIO ZONA · ${user?.zonaNombre || ''}`}
                  color={isSuperAdmin ? 'success' : 'primary'}
                  sx={{ mt: 1, fontWeight: 700, fontSize: '0.68rem' }}
                />
              </Box>
              <Divider />
              <MenuItem onClick={handleLogout} sx={{ color: '#dc2626', fontWeight: 600 }}>
                <ListItemIcon sx={{ color: '#dc2626', minWidth: 32 }}>
                  <LogoutIcon fontSize="small" />
                </ListItemIcon>
                Cerrar sesión
              </MenuItem>
            </Menu>
          </Box>
        </Toolbar>
      </AppBar>

      {/* Collapsible Drawer Menu */}
      <Drawer
        anchor="left"
        open={drawerOpen}
        onClose={handleToggleDrawer(false)}
        sx={{
          [`& .MuiDrawer-paper`]: { width: drawerWidth, boxSizing: 'border-box' },
        }}
      >
        <Box
          sx={{ width: drawerWidth }}
          role="presentation"
          onClick={handleToggleDrawer(false)}
          onKeyDown={handleToggleDrawer(false)}
        >
          <Toolbar sx={{ px: 2, py: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, borderBottom: '1px solid #f1f5f9' }}>
            <Box
              component="img"
              src="/cfe-logo.png"
              alt="Comisión Federal de Electricidad"
              sx={{ height: 32, width: 'auto', display: 'block' }}
            />
          </Toolbar>
          <List>
            {menuItems.map((item) => {
              const isSelected =
                location.pathname === item.path ||
                (item.path === '/obras' && location.pathname === '/');
              return (
                <ListItemButton
                  key={item.path}
                  component={Link}
                  to={item.path}
                  selected={isSelected}
                >
                  <ListItemIcon sx={{ color: 'inherit', minWidth: 40 }}>
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{
                      fontSize: '0.9rem',
                      fontWeight: isSelected ? 700 : 500,
                    }}
                  />
                </ListItemButton>
              );
            })}
          </List>
        </Box>
      </Drawer>

      {/* Main Content Area — key={activeZonaId} recarga vistas al cambiar de zona */}
      <main className="main-content" style={{ marginTop: 64, marginLeft: 0, width: '100%' }}>
        <div className="content-body" style={{ maxWidth: '1440px', width: '100%', margin: '0 auto' }}>
          <Outlet key={activeZonaId || 'default'} />
        </div>
        <footer className="app-footer">
          <div style={{ maxWidth: '1440px', width: '100%', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>⚡ CONTROL DE OBRAS</span>
              <span style={{ opacity: 0.5 }}>|</span>
              <span style={{ fontWeight: 600, letterSpacing: '0.8px', color: '#ffffff' }}>
                DEVELOPED BY MARCOS BLADIMIR ROMERO PÉREZ
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ backgroundColor: 'rgba(255,255,255,0.2)', padding: '3px 10px', borderRadius: '12px', fontSize: '0.70rem', fontWeight: 700 }}>
                v2.5.0-zones
              </span>
              <span>CFE DISTRIBUCIÓN</span>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
