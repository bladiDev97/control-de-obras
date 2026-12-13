import React, { useState, useEffect } from 'react';
import {
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Grid,
  Alert,
  CircularProgress,
  Snackbar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Box,
  InputAdornment,
  IconButton,
  Chip,
  Stack,
  Divider,
  Tooltip,
} from '@mui/material';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import SendIcon from '@mui/icons-material/Send';
import SaveIcon from '@mui/icons-material/Save';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import TelegramIcon from '@mui/icons-material/Telegram';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SearchIcon from '@mui/icons-material/Search';
import GroupIcon from '@mui/icons-material/Group';
import PersonIcon from '@mui/icons-material/Person';
import {
  configService,
  SmtpConfig,
  TelegramDetectedChat,
  TelegramRecipient,
} from '../services/config.service';
import { useAuth } from '../../auth/context/AuthContext';

export const ConfiguracionPage: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const [smtp, setSmtp] = useState<SmtpConfig>({
    host: '',
    port: 587,
    user: '',
    pass: '',
    from: '',
    telegramBotToken: '',
    telegramBotConfigured: false,
    telegramRecipients: [],
    telegramHourMorning: '09:00',
    telegramHourAfternoon: '18:00',
  });

  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showBotToken, setShowBotToken] = useState(false);
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [savingTelegram, setSavingTelegram] = useState(false);

  // Nuevo destinatario de Telegram
  const [newRecipientName, setNewRecipientName] = useState('');
  const [newRecipientChatId, setNewRecipientChatId] = useState('');
  const [detectedChats, setDetectedChats] = useState<TelegramDetectedChat[]>([]);

  // Test SMTP Dialog
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [testEmail, setTestEmail] = useState('');

  // Notification states
  const [notification, setNotification] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info';
  }>({
    open: false,
    message: '',
    severity: 'success',
  });

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const data = await configService.getSmtp();
      if (data) {
        setSmtp({
          host: data.host || '',
          port: data.port || 587,
          user: data.user || '',
          pass: data.pass || '',
          from: data.from || '',
          telegramBotToken: data.telegramBotToken || '',
          telegramBotConfigured: Boolean(data.telegramBotConfigured),
          telegramRecipients: Array.isArray(data.telegramRecipients) ? data.telegramRecipients : [],
          telegramHourMorning: data.telegramHourMorning || '09:00',
          telegramHourAfternoon: data.telegramHourAfternoon || '18:00',
        });
      }
    } catch {
      showNotification('Error al cargar la configuración.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const showNotification = (message: string, severity: 'success' | 'error' | 'info') => {
    setNotification({
      open: true,
      message,
      severity,
    });
  };

  const extractErrorMessage = (err: unknown): string => {
    const e = err as { response?: { data?: { message?: string } }; message?: string };
    return e?.response?.data?.message || e?.message || 'Error desconocido';
  };

  const handleSaveSmtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingSmtp(true);
    try {
      const data = await configService.saveSmtp({
        host: smtp.host,
        port: Number(smtp.port || 587),
        user: smtp.user,
        pass: smtp.pass,
        from: smtp.from,
      });
      if (data) {
        setSmtp((prev) => ({ ...prev, ...data }));
        showNotification('Configuración de Correo (SMTP) guardada exitosamente.', 'success');
      }
    } catch {
      showNotification('Error al guardar la configuración de correo.', 'error');
    } finally {
      setSavingSmtp(false);
    }
  };

  const handleAddRecipient = () => {
    const chatId = newRecipientChatId.trim();
    const nombre = newRecipientName.trim() || `Destinatario ${(smtp.telegramRecipients?.length || 0) + 1}`;

    if (!chatId) {
      showNotification('Ingresa un Chat ID de Telegram válido.', 'error');
      return;
    }

    const current = smtp.telegramRecipients || [];
    if (current.some((r) => r.chatId.trim() === chatId)) {
      showNotification('Ese Chat ID ya está en la lista de destinatarios.', 'info');
      return;
    }

    setSmtp((prev) => ({
      ...prev,
      telegramRecipients: [...(prev.telegramRecipients || []), { nombre, chatId }],
    }));
    setNewRecipientName('');
    setNewRecipientChatId('');
  };

  const handleAddDetectedChat = (chat: TelegramDetectedChat) => {
    const current = smtp.telegramRecipients || [];
    if (current.some((r) => r.chatId === chat.chatId)) {
      showNotification(`"${chat.nombre}" ya está agregado.`, 'info');
      return;
    }
    setSmtp((prev) => ({
      ...prev,
      telegramRecipients: [...(prev.telegramRecipients || []), { nombre: chat.nombre, chatId: chat.chatId }],
    }));
    showNotification(`Se agregó "${chat.nombre}" a la lista. Recuerda guardar los cambios.`, 'success');
  };

  const handleRemoveRecipient = (index: number) => {
    setSmtp((prev) => ({
      ...prev,
      telegramRecipients: (prev.telegramRecipients || []).filter((_, i) => i !== index),
    }));
  };

  const handleRecipientChange = (index: number, field: keyof TelegramRecipient, value: string) => {
    setSmtp((prev) => {
      const next = [...(prev.telegramRecipients || [])];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, telegramRecipients: next };
    });
  };

  const handleSaveTelegram = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingTelegram(true);
    try {
      // Si el usuario escribió un destinatario en los campos rápidos sin dar clic en "+ Agregar", lo incluimos automáticamente
      const recipients = [...(smtp.telegramRecipients || [])];
      const pendingChatId = newRecipientChatId.trim();
      if (pendingChatId && !recipients.some((r) => r.chatId.trim() === pendingChatId)) {
        recipients.push({
          nombre: newRecipientName.trim() || `Destinatario ${recipients.length + 1}`,
          chatId: pendingChatId,
        });
        setNewRecipientName('');
        setNewRecipientChatId('');
      }

      const payload: SmtpConfig = {
        telegramRecipients: recipients,
        telegramHourMorning: smtp.telegramHourMorning || '09:00',
        telegramHourAfternoon: smtp.telegramHourAfternoon || '18:00',
      };

      if (isSuperAdmin && smtp.telegramBotToken !== undefined && smtp.telegramBotToken !== '') {
        payload.telegramBotToken = smtp.telegramBotToken;
      }

      const data = await configService.saveSmtp(payload);
      if (data) {
        setSmtp((prev) => ({
          ...prev,
          ...data,
          telegramRecipients: Array.isArray(data.telegramRecipients) ? data.telegramRecipients : recipients,
        }));
        showNotification('Configuración de Telegram guardada exitosamente.', 'success');
      }
    } catch (err: unknown) {
      showNotification(`Error al guardar Telegram: ${extractErrorMessage(err)}`, 'error');
    } finally {
      setSavingTelegram(false);
    }
  };

  const handleDetectChats = async () => {
    setDetecting(true);
    try {
      const tokenToUse = isSuperAdmin ? smtp.telegramBotToken : undefined;
      const chats = await configService.detectTelegramChats(tokenToUse);
      setDetectedChats(chats);
      if (chats.length === 0) {
        showNotification(
          'No se detectaron chats recientes. Pide a cada persona o grupo que escriba /start al bot en Telegram e intenta de nuevo.',
          'info',
        );
      } else {
        showNotification(`Se detectaron ${chats.length} chat(s) recientes. Haz clic en uno para agregarlo.`, 'success');
      }
    } catch (err: unknown) {
      showNotification(extractErrorMessage(err), 'error');
    } finally {
      setDetecting(false);
    }
  };

  const handleTestConnection = async () => {
    if (!testEmail.trim()) {
      showNotification('Por favor ingresa un correo de destino para la prueba.', 'error');
      return;
    }

    setTestDialogOpen(false);
    setTesting(true);
    try {
      await configService.testSmtp({
        ...smtp,
        port: Number(smtp.port),
        recipient: testEmail.trim(),
      });
      showNotification('¡Conexión SMTP exitosa! Correo de prueba enviado.', 'success');
    } catch (err: unknown) {
      const errorMessage = extractErrorMessage(err);
      if (
        errorMessage.includes('535') ||
        errorMessage.includes('BadCredentials') ||
        errorMessage.includes('Username and Password not accepted')
      ) {
        showNotification(
          'Fallo de autenticación. Si usas Gmail, asegúrate de activar la verificación en 2 pasos y usar una "Contraseña de aplicación" en lugar de tu contraseña normal.',
          'error',
        );
      } else {
        showNotification(`Fallo en la prueba SMTP: ${errorMessage}`, 'error');
      }
    } finally {
      setTesting(false);
    }
  };

  const handleTestTelegram = async () => {
    const recipients = [...(smtp.telegramRecipients || [])];
    if (newRecipientChatId.trim()) {
      recipients.push({
        nombre: newRecipientName.trim() || 'Prueba',
        chatId: newRecipientChatId.trim(),
      });
    }

    if (recipients.length === 0) {
      showNotification('Agrega al menos un destinatario (Chat ID) para probar.', 'error');
      return;
    }

    setTesting(true);
    try {
      const result = await configService.testTelegram({
        telegramBotToken: isSuperAdmin ? smtp.telegramBotToken : undefined,
        telegramRecipients: recipients,
      });
      if (result.failed > 0) {
        showNotification(
          `Mensaje enviado a ${result.sent} de ${result.total} destinatario(s). Fallaron ${result.failed}.`,
          'info',
        );
      } else {
        showNotification(
          `¡Prueba exitosa! Mensaje enviado a ${result.sent} destinatario(s) por Telegram.`,
          'success',
        );
      }
    } catch (err: unknown) {
      showNotification(extractErrorMessage(err), 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleTestTelegramAlert = async () => {
    setTesting(true);
    try {
      const result = await configService.testTelegramAlert();
      showNotification(
        `¡Alerta de prueba enviada por Telegram a ${result.sent} de ${result.total} destinatario(s)!`,
        'success',
      );
    } catch (err: unknown) {
      showNotification(extractErrorMessage(err), 'error');
    } finally {
      setTesting(false);
    }
  };

  const recipients = smtp.telegramRecipients || [];
  const hasBotToken = Boolean(smtp.telegramBotConfigured || (isSuperAdmin && smtp.telegramBotToken?.trim()));

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 4, maxWidth: '860px', margin: '0 auto' }}>
      <Typography variant="h5" sx={{ fontWeight: 'bold', mb: 1, color: '#0f172a' }}>
        Configuración de Conexiones
      </Typography>
      <Typography variant="body2" sx={{ color: '#64748b', mb: 4 }}>
        {isSuperAdmin
          ? 'Configura los parámetros del servidor de salida de correo (SMTP) y las alertas gratuitas por Telegram para múltiples destinatarios.'
          : 'Configura los destinatarios y horarios de alertas gratuitas por Telegram para tu zona.'}
      </Typography>

      {isSuperAdmin && (
        <Card
          sx={{
            borderRadius: '12px',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)',
            border: '1px solid #e2e8f0',
            mb: 4,
          }}
        >
          <CardContent sx={{ p: 4 }}>
            <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2, color: '#0f172a' }}>
              Servicio de Correo (SMTP)
            </Typography>
            <form id="configForm" onSubmit={handleSaveSmtp}>
              <Grid container spacing={3}>
                <Grid item xs={12} sm={8}>
                  <TextField
                    label="Servidor SMTP (Host)"
                    placeholder="ej: smtp.gmail.com o mail.empresa.com"
                    size="small"
                    value={smtp.host}
                    onChange={(e) => setSmtp({ ...smtp, host: e.target.value })}
                    fullWidth
                    required
                    inputProps={{ autoComplete: 'off' }}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    label="Puerto SMTP"
                    placeholder="ej: 587 o 465"
                    type="number"
                    size="small"
                    value={smtp.port}
                    onChange={(e) => setSmtp({ ...smtp, port: Number(e.target.value) })}
                    fullWidth
                    required
                    inputProps={{ autoComplete: 'off' }}
                  />
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    label="Usuario / Correo electrónico de acceso"
                    placeholder="ej: no-reply@empresa.com"
                    size="small"
                    value={smtp.user}
                    onChange={(e) => setSmtp({ ...smtp, user: e.target.value })}
                    fullWidth
                    required
                    inputProps={{ autoComplete: 'off' }}
                  />
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    label="Contraseña o Token de Aplicación"
                    type={showPassword ? 'text' : 'password'}
                    size="small"
                    value={smtp.pass}
                    onChange={(e) => setSmtp({ ...smtp, pass: e.target.value })}
                    fullWidth
                    required
                    inputProps={{ autoComplete: 'new-password' }}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton onClick={() => setShowPassword(!showPassword)} edge="end">
                            {showPassword ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                  />
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    label="Correo del Remitente (From Address)"
                    placeholder="ej: no-reply@empresa.com (Dejar en blanco para usar el Usuario)"
                    size="small"
                    value={smtp.from}
                    onChange={(e) => setSmtp({ ...smtp, from: e.target.value })}
                    fullWidth
                    inputProps={{ autoComplete: 'off' }}
                    helperText="Algunos proveedores requieren que coincida exactamente con el usuario de acceso."
                  />
                </Grid>

                <Grid
                  item
                  xs={12}
                  sx={{
                    mt: 2,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '16px',
                  }}
                >
                  <Button
                    variant="outlined"
                    color="secondary"
                    startIcon={testing ? <CircularProgress size={18} /> : <CheckCircleOutlineIcon />}
                    onClick={() => setTestDialogOpen(true)}
                    disabled={testing || savingSmtp || !smtp.host || !smtp.user || !smtp.pass}
                    sx={{ borderRadius: '8px', textTransform: 'none', px: 3 }}
                  >
                    {testing ? 'Verificando...' : 'Probar Conexión'}
                  </Button>

                  <Button
                    type="submit"
                    variant="contained"
                    startIcon={savingSmtp ? <CircularProgress size={18} color="inherit" /> : <SaveIcon />}
                    disabled={savingSmtp || testing}
                    sx={{
                      borderRadius: '8px',
                      textTransform: 'none',
                      px: 4,
                      backgroundColor: 'var(--color-primary)',
                      '&:hover': {
                        backgroundColor: 'var(--color-secondary)',
                      },
                    }}
                  >
                    {savingSmtp ? 'Guardando Correo...' : 'Guardar Configuración SMTP'}
                  </Button>
                </Grid>
              </Grid>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Telegram Notifications Card */}
      <Card
        sx={{
          borderRadius: '12px',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)',
          border: '1px solid #e2e8f0',
        }}
      >
        <CardContent sx={{ p: 4 }}>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1.5,
              mb: 2,
            }}
          >
            <Typography
              variant="h6"
              sx={{ fontWeight: 'bold', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}
            >
              <TelegramIcon sx={{ color: '#0088cc' }} />
              Servicio de Notificaciones (Telegram — Gratuito)
            </Typography>
            <Chip
              size="small"
              color={hasBotToken ? 'success' : 'warning'}
              label={hasBotToken ? 'Bot conectado' : 'Bot sin configurar'}
              sx={{ fontWeight: 700 }}
            />
          </Box>

          <Alert severity="info" sx={{ mb: 3, borderRadius: '8px' }}>
            <Typography variant="body2" sx={{ mb: 0.5 }}>
              <b>¿Cómo activar las alertas gratuitas por Telegram?</b>
            </Typography>
            <Typography variant="caption" component="div" sx={{ color: '#334155', lineHeight: 1.6 }}>
              {isSuperAdmin && (
                <>
                  1. Abre Telegram, busca <b>@BotFather</b>, envía <code>/newbot</code> y pega el <b>Token del Bot</b> aquí (se comparte con todas las zonas).
                  <br />
                </>
              )}
              {isSuperAdmin ? '2' : '1'}. Cada persona o grupo de tu zona que quiera recibir alertas debe abrir el bot en Telegram y enviar <code>/start</code>.
              <br />
              {isSuperAdmin ? '3' : '2'}. Haz clic en <b>Detectar chats</b> para agregarlos con un clic, o ingresa manualmente su nombre y <b>Chat ID</b>. Puedes agregar tantos destinatarios como necesites.
            </Typography>
          </Alert>

          <form id="telegramForm" onSubmit={handleSaveTelegram}>
            <Grid container spacing={3}>
              {isSuperAdmin && (
                <Grid item xs={12}>
                  <TextField
                    label="Token del Bot de Telegram (@BotFather)"
                    placeholder={
                      smtp.telegramBotConfigured && !smtp.telegramBotToken
                        ? 'Bot global ya configurado (dejar vacío para heredarlo o pegar uno propio)'
                        : 'ej: 1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxx'
                    }
                    type={showBotToken ? 'text' : 'password'}
                    size="small"
                    value={smtp.telegramBotToken || ''}
                    onChange={(e) => setSmtp({ ...smtp, telegramBotToken: e.target.value })}
                    fullWidth
                    inputProps={{ autoComplete: 'new-password' }}
                    helperText="Solo visible para Administrador General. Si lo configuras en la zona principal, se hereda automáticamente a las demás zonas."
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton onClick={() => setShowBotToken(!showBotToken)} edge="end">
                            {showBotToken ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                  />
                </Grid>
              )}

              {!isSuperAdmin && !hasBotToken && (
                <Grid item xs={12}>
                  <Alert severity="warning" sx={{ borderRadius: '8px' }}>
                    El Administrador General aún no ha configurado el Token del Bot de Telegram. Puedes pre-registrar tus destinatarios y horarios mientras tanto.
                  </Alert>
                </Grid>
              )}

              {/* Destinatarios múltiples */}
              <Grid item xs={12}>
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 1,
                    mb: 1.5,
                  }}
                >
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                    Destinatarios de la Zona ({recipients.length})
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={detecting ? <CircularProgress size={16} /> : <SearchIcon />}
                    onClick={handleDetectChats}
                    disabled={detecting || !hasBotToken}
                    sx={{
                      borderRadius: '8px',
                      textTransform: 'none',
                      borderColor: '#0088cc',
                      color: '#0088cc',
                      '&:hover': { borderColor: '#006699', backgroundColor: 'rgba(0, 136, 204, 0.05)' },
                    }}
                  >
                    {detecting ? 'Buscando...' : 'Detectar chats recientes'}
                  </Button>
                </Box>

                {/* Chats detectados para agregar con 1 clic */}
                {detectedChats.length > 0 && (
                  <Box
                    sx={{
                      p: 1.5,
                      mb: 2,
                      borderRadius: '8px',
                      bgcolor: '#f0f9ff',
                      border: '1px solid #bae6fd',
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#0369a1', display: 'block', mb: 1 }}>
                      Chats detectados (haz clic para agregar):
                    </Typography>
                    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                      {detectedChats.map((chat) => {
                        const alreadyAdded = recipients.some((r) => r.chatId === chat.chatId);
                        return (
                          <Chip
                            key={chat.chatId}
                            size="small"
                            icon={chat.tipo === 'private' ? <PersonIcon /> : <GroupIcon />}
                            label={`${chat.nombre} (${chat.chatId})`}
                            color={alreadyAdded ? 'success' : 'primary'}
                            variant={alreadyAdded ? 'filled' : 'outlined'}
                            onClick={() => handleAddDetectedChat(chat)}
                            sx={{ fontWeight: 600 }}
                          />
                        );
                      })}
                    </Stack>
                  </Box>
                )}

                {/* Fila para agregar un nuevo destinatario */}
                <Grid container spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
                  <Grid item xs={12} sm={5}>
                    <TextField
                      label="Nombre o etiqueta"
                      placeholder="ej: Ing. Marcos o Grupo Zona"
                      size="small"
                      value={newRecipientName}
                      onChange={(e) => setNewRecipientName(e.target.value)}
                      fullWidth
                      inputProps={{ autoComplete: 'off' }}
                    />
                  </Grid>
                  <Grid item xs={12} sm={4.5}>
                    <TextField
                      label="Chat ID de Telegram"
                      placeholder="ej: 123456789 o -100..."
                      size="small"
                      value={newRecipientChatId}
                      onChange={(e) => setNewRecipientChatId(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddRecipient();
                        }
                      }}
                      fullWidth
                      inputProps={{ autoComplete: 'off' }}
                    />
                  </Grid>
                  <Grid item xs={12} sm={2.5}>
                    <Button
                      variant="outlined"
                      fullWidth
                      startIcon={<AddIcon />}
                      onClick={handleAddRecipient}
                      sx={{
                        borderRadius: '8px',
                        textTransform: 'none',
                        height: 40,
                        fontWeight: 600,
                      }}
                    >
                      Agregar
                    </Button>
                  </Grid>
                </Grid>

                {/* Lista de destinatarios agregados */}
                {recipients.length === 0 ? (
                  <Box
                    sx={{
                      p: 2.5,
                      borderRadius: '8px',
                      border: '1px dashed #cbd5e1',
                      textAlign: 'center',
                      color: '#64748b',
                    }}
                  >
                    <Typography variant="body2">
                      Aún no hay destinatarios agregados. Agrega uno o varios Chat IDs arriba para recibir alertas.
                    </Typography>
                  </Box>
                ) : (
                  <Stack spacing={1.2}>
                    {recipients.map((recipient, idx) => (
                      <Box
                        key={idx}
                        sx={{
                          display: 'flex',
                          gap: 1.5,
                          alignItems: 'center',
                          p: 1.2,
                          borderRadius: '8px',
                          bgcolor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <TextField
                          size="small"
                          label="Nombre"
                          value={recipient.nombre}
                          onChange={(e) => handleRecipientChange(idx, 'nombre', e.target.value)}
                          sx={{ flex: 1, bgcolor: '#ffffff' }}
                        />
                        <TextField
                          size="small"
                          label="Chat ID"
                          value={recipient.chatId}
                          onChange={(e) => handleRecipientChange(idx, 'chatId', e.target.value)}
                          sx={{ flex: 1, bgcolor: '#ffffff' }}
                        />
                        <Tooltip title="Eliminar destinatario">
                          <IconButton
                            color="error"
                            size="small"
                            onClick={() => handleRemoveRecipient(idx)}
                            aria-label="Eliminar destinatario"
                          >
                            <DeleteOutlineIcon />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    ))}
                  </Stack>
                )}
              </Grid>

              <Grid item xs={12}>
                <Divider />
              </Grid>

              {/* Horarios de envío */}
              <Grid item xs={12} sm={6}>
                <TextField
                  type="time"
                  label="🌅 Hora de Envío (Mañana)"
                  size="small"
                  value={smtp.telegramHourMorning || '09:00'}
                  onChange={(e) => setSmtp({ ...smtp, telegramHourMorning: e.target.value })}
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ step: 300 }}
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  type="time"
                  label="🌇 Hora de Envío (Tarde)"
                  size="small"
                  value={smtp.telegramHourAfternoon || '18:00'}
                  onChange={(e) => setSmtp({ ...smtp, telegramHourAfternoon: e.target.value })}
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ step: 300 }}
                />
              </Grid>

              {/* Botones de acción */}
              <Grid item xs={12} sx={{ mt: 1, pt: 2, borderTop: '1px solid #f1f5f9' }}>
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 2,
                    width: '100%',
                  }}
                >
                  <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Button
                      variant="outlined"
                      startIcon={testing ? <CircularProgress size={18} /> : <TelegramIcon />}
                      onClick={handleTestTelegram}
                      disabled={testing || savingTelegram || !hasBotToken || (recipients.length === 0 && !newRecipientChatId.trim())}
                      sx={{
                        borderRadius: '8px',
                        textTransform: 'none',
                        px: 2,
                        whiteSpace: 'nowrap',
                        borderColor: '#0088cc',
                        color: '#0088cc',
                        '&:hover': {
                          borderColor: '#006699',
                          color: '#006699',
                          backgroundColor: 'rgba(0, 136, 204, 0.04)',
                        },
                      }}
                    >
                      {testing ? 'Enviando...' : 'Probar Telegram'}
                    </Button>
                    <Button
                      variant="contained"
                      startIcon={testing ? <CircularProgress size={18} color="inherit" /> : <SendIcon />}
                      onClick={handleTestTelegramAlert}
                      disabled={testing || savingTelegram || !hasBotToken || recipients.length === 0}
                      sx={{
                        borderRadius: '8px',
                        textTransform: 'none',
                        px: 2,
                        whiteSpace: 'nowrap',
                        backgroundColor: '#ea580c',
                        '&:hover': { backgroundColor: '#c2410c' },
                      }}
                    >
                      Probar Alertas
                    </Button>
                  </Box>

                  <Button
                    type="submit"
                    variant="contained"
                    startIcon={savingTelegram ? <CircularProgress size={18} color="inherit" /> : <SaveIcon />}
                    disabled={savingTelegram || testing}
                    sx={{
                      borderRadius: '8px',
                      textTransform: 'none',
                      px: 3.5,
                      py: 1,
                      whiteSpace: 'nowrap',
                      minWidth: 'fit-content',
                      backgroundColor: 'var(--color-primary)',
                      '&:hover': {
                        backgroundColor: 'var(--color-secondary)',
                      },
                    }}
                  >
                    {savingTelegram ? 'Guardando...' : 'Guardar Configuración Telegram'}
                  </Button>
                </Box>
              </Grid>
            </Grid>
          </form>
        </CardContent>
      </Card>

      {/* Test SMTP Connection Dialog */}
      {isSuperAdmin && (
        <Dialog open={testDialogOpen} onClose={() => setTestDialogOpen(false)}>
          <DialogTitle sx={{ fontWeight: 'bold' }}>Probar Conexión SMTP</DialogTitle>
          <DialogContent>
            <DialogContentText sx={{ mb: 2 }}>
              Ingresa una dirección de correo electrónico válida para enviar un mensaje de prueba con las credenciales ingresadas.
            </DialogContentText>
            <TextField
              autoFocus
              margin="dense"
              label="Correo Electrónico de Destino"
              type="email"
              fullWidth
              variant="outlined"
              size="small"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
            />
          </DialogContent>
          <DialogActions sx={{ p: 2, borderTop: '1px solid #e2e8f0' }}>
            <Button onClick={() => setTestDialogOpen(false)} sx={{ textTransform: 'none', borderRadius: '8px' }}>
              Cancelar
            </Button>
            <Button
              onClick={handleTestConnection}
              variant="contained"
              startIcon={<SendIcon />}
              disabled={!testEmail.trim()}
              sx={{
                borderRadius: '8px',
                textTransform: 'none',
                backgroundColor: 'var(--color-primary)',
                '&:hover': {
                  backgroundColor: 'var(--color-secondary)',
                },
              }}
            >
              Enviar Correo de Prueba
            </Button>
          </DialogActions>
        </Dialog>
      )}

      {/* Toast Notification */}
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification({ ...notification, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          onClose={() => setNotification({ ...notification, open: false })}
          severity={notification.severity}
          sx={{ width: '100%', borderRadius: '8px' }}
        >
          {notification.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
