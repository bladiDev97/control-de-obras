import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import { authService } from '../services/auth.service';
import { useAuth } from '../context/AuthContext';
import { AuthUser, UserRole } from '../types/auth.types';

interface UserFormState {
  email: string;
  nombre: string;
  password: string;
  role: UserRole;
  zonaId: string;
  activo: boolean;
  permiteRegla19d: boolean;
}

const emptyForm: UserFormState = {
  email: '',
  nombre: '',
  password: '',
  role: 'USUARIO_ZONA',
  zonaId: '',
  activo: true,
  permiteRegla19d: false,
};

export default function UsuariosPage() {
  const { zonas, user: currentUser, refreshZonas } = useAuth();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [form, setForm] = useState<UserFormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersList] = await Promise.all([authService.listUsers(), refreshZonas()]);
      setUsers(usersList || []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Error al cargar los usuarios.');
    } finally {
      setLoading(false);
    }
  }, [refreshZonas]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getZonaId = (z: { id?: string; sk?: string }) => z.id || z.sk?.replace(/^zona#/, '') || '';

  const handleOpenCreate = () => {
    const defaultZonaId = zonas[0] ? getZonaId(zonas[0]) : '';
    setEditingEmail(null);
    setForm({ ...emptyForm, zonaId: defaultZonaId });
    setError(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (u: AuthUser) => {
    setEditingEmail(u.email);
    setForm({
      email: u.email,
      nombre: u.nombre,
      password: '',
      role: u.role,
      zonaId: u.zonaId || '',
      activo: u.activo !== false,
      permiteRegla19d: u.role === 'SUPER_ADMIN' ? true : Boolean(u.permiteRegla19d),
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setError(null);
    if (!form.nombre.trim()) {
      setError('El nombre es obligatorio.');
      return;
    }
    if (!editingEmail && (!form.email.trim() || form.password.length < 6)) {
      setError('Ingresa un correo válido y una contraseña de al menos 6 caracteres.');
      return;
    }
    if (form.role === 'USUARIO_ZONA' && !form.zonaId) {
      setError('Debes seleccionar una zona para el usuario de zona.');
      return;
    }
    if (editingEmail && form.password && form.password.length < 6) {
      setError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setSaving(true);
    try {
      const effectivePermiteRegla19d =
        form.role === 'SUPER_ADMIN' ? true : Boolean(form.permiteRegla19d);
      if (editingEmail) {
        await authService.updateUser(editingEmail, {
          nombre: form.nombre.trim(),
          role: form.role,
          zonaId: form.zonaId || undefined,
          activo: form.activo,
          permiteRegla19d: effectivePermiteRegla19d,
          password: form.password.trim() ? form.password : undefined,
        });
        setSuccessMsg(`Usuario ${editingEmail} actualizado correctamente.`);
      } else {
        await authService.createUser({
          email: form.email.trim(),
          password: form.password,
          nombre: form.nombre.trim(),
          role: form.role,
          zonaId: form.zonaId || undefined,
          activo: form.activo,
          permiteRegla19d: effectivePermiteRegla19d,
        });
        setSuccessMsg(`Usuario ${form.email.trim()} creado correctamente.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Error al guardar el usuario.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (u: AuthUser) => {
    if (u.email === currentUser?.email) return;
    if (!window.confirm(`¿Eliminar al usuario "${u.nombre}" (${u.email})?`)) return;
    try {
      await authService.deleteUser(u.email);
      setSuccessMsg(`Usuario ${u.email} eliminado.`);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'No se pudo eliminar el usuario.');
    }
  };

  return (
    <Box sx={{ p: { xs: 2, sm: 3 } }}>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 2,
          mb: 3,
        }}
      >
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a' }}>
            Usuarios y Roles por Zona
          </Typography>
          <Typography variant="body2" sx={{ color: '#64748b' }}>
            Administra los accesos al sistema y asigna cada usuario a su Zona operativa (Pátzcuaro, Morelia, etc.).
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<PersonAddIcon />}
          onClick={handleOpenCreate}
          sx={{
            bgcolor: '#008E60',
            '&:hover': { bgcolor: '#00734d' },
            fontWeight: 700,
            textTransform: 'none',
          }}
        >
          Nuevo Usuario
        </Button>
      </Box>

      {successMsg && (
        <Alert severity="success" onClose={() => setSuccessMsg(null)} sx={{ mb: 2 }}>
          {successMsg}
        </Alert>
      )}
      {error && !modalOpen && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Card sx={{ borderRadius: 2.5, boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
        <CardContent sx={{ p: 0 }}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#f1f5f9' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Nombre</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Correo</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Rol</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Zona Asignada</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Regla +19d</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Estado</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    Acciones
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      Cargando usuarios...
                    </TableCell>
                  </TableRow>
                ) : users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      No hay usuarios registrados.
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((u) => {
                    const isSelf = u.email === currentUser?.email;
                    const hasRegla19d = u.role === 'SUPER_ADMIN' || Boolean(u.permiteRegla19d);
                    return (
                      <TableRow key={u.email} hover>
                        <TableCell sx={{ fontWeight: 600 }}>
                          {u.nombre} {isSelf && <Chip label="Tú" size="small" sx={{ ml: 1, height: 20 }} />}
                        </TableCell>
                        <TableCell>{u.email}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            icon={
                              u.role === 'SUPER_ADMIN' ? (
                                <AdminPanelSettingsIcon sx={{ fontSize: 16 }} />
                              ) : (
                                <LocationOnIcon sx={{ fontSize: 16 }} />
                              )
                            }
                            label={u.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : 'USUARIO ZONA'}
                            color={u.role === 'SUPER_ADMIN' ? 'success' : 'primary'}
                            variant={u.role === 'SUPER_ADMIN' ? 'filled' : 'outlined'}
                            sx={{ fontWeight: 700 }}
                          />
                        </TableCell>
                        <TableCell>
                          {u.role === 'SUPER_ADMIN'
                            ? `Todas (${u.zonaNombre || 'Default'})`
                            : u.zonaNombre || u.zonaId || 'Sin zona'}
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={hasRegla19d ? 'Habilitado' : 'Solo hoy'}
                            color={hasRegla19d ? 'success' : 'default'}
                            variant={hasRegla19d ? 'filled' : 'outlined'}
                            sx={{ fontWeight: 700, fontSize: '0.72rem' }}
                          />
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={u.activo !== false ? 'Activo' : 'Inactivo'}
                            color={u.activo !== false ? 'success' : 'default'}
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Tooltip title="Editar usuario">
                            <IconButton size="small" onClick={() => handleOpenEdit(u)} color="primary">
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={isSelf ? 'No puedes eliminar tu propia cuenta' : 'Eliminar usuario'}>
                            <span>
                              <IconButton
                                size="small"
                                onClick={() => handleDelete(u)}
                                color="error"
                                disabled={isSelf}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Dialog open={modalOpen} onClose={() => !saving && setModalOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 700 }}>
          {editingEmail ? `Editar Usuario (${editingEmail})` : 'Crear Nuevo Usuario'}
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '16px !important' }}>
          {error && <Alert severity="error">{error}</Alert>}

          <TextField
            label="Nombre completo"
            value={form.nombre}
            onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
            fullWidth
            required
          />

          <TextField
            label="Correo electrónico"
            type="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            fullWidth
            required
            disabled={Boolean(editingEmail)}
          />

          <TextField
            label={editingEmail ? 'Nueva contraseña (opcional)' : 'Contraseña'}
            type="password"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            fullWidth
            required={!editingEmail}
            helperText="Mínimo 6 caracteres"
          />

          <FormControl fullWidth>
            <InputLabel>Rol</InputLabel>
            <Select
              label="Rol"
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as UserRole }))}
              disabled={editingEmail === currentUser?.email}
            >
              <MenuItem value="USUARIO_ZONA">USUARIO_ZONA (Opera solo su zona asignada)</MenuItem>
              <MenuItem value="SUPER_ADMIN">SUPER_ADMIN (Acceso a todas las zonas y usuarios)</MenuItem>
            </Select>
          </FormControl>

          <FormControl fullWidth required={form.role === 'USUARIO_ZONA'}>
            <InputLabel>{form.role === 'SUPER_ADMIN' ? 'Zona inicial por defecto' : 'Zona asignada'}</InputLabel>
            <Select
              label={form.role === 'SUPER_ADMIN' ? 'Zona inicial por defecto' : 'Zona asignada'}
              value={form.zonaId}
              onChange={(e) => setForm((f) => ({ ...f, zonaId: e.target.value }))}
            >
              {zonas.map((z) => {
                const zId = getZonaId(z);
                return (
                  <MenuItem key={zId} value={zId}>
                    {z.zona} {z.municipio ? `(${z.municipio})` : ''}
                  </MenuItem>
                );
              })}
            </Select>
          </FormControl>

          <FormControlLabel
            control={
              <Switch
                checked={form.activo}
                onChange={(e) => setForm((f) => ({ ...f, activo: e.target.checked }))}
                disabled={editingEmail === currentUser?.email}
              />
            }
            label="Cuenta activa"
          />

          <Box sx={{ mt: -1 }}>
            <FormControlLabel
              control={
                <Switch
                  color="success"
                  checked={form.role === 'SUPER_ADMIN' ? true : form.permiteRegla19d}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, permiteRegla19d: e.target.checked }))
                  }
                  disabled={form.role === 'SUPER_ADMIN'}
                />
              }
              label="Permitir botón Regla +19d (Conciliaciones)"
            />
            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', pl: 6, mt: -0.5 }}>
              {form.role === 'SUPER_ADMIN'
                ? 'Los Super Administradores siempre cuentan con este botón (inicia apagado por defecto).'
                : 'Si está desactivado, el botón se oculta y las conciliaciones usan solo la fecha de hoy.'}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setModalOpen(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={saving}
            sx={{ bgcolor: '#008E60', '&:hover': { bgcolor: '#00734d' } }}
          >
            {saving ? 'Guardando...' : 'Guardar'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
