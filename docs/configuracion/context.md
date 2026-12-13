# Contexto actual — Configuración

Última actualización: 2026-12-13

## Estado general
Implementado en `src/modules/configuracion/` y `backend/src/shared/application/controller/config.controller.ts`. Permite gestionar parámetros del sistema (SMTP exclusivo para `SUPER_ADMIN`) y alertas gratuitas vía Telegram multi-destinatario con aislamiento por zona (`@TenantPk()`).

## Qué está implementado
- [x] Formulario de configuración SMTP con prueba de envío de correo **visible y editable únicamente para `SUPER_ADMIN`**.
- [x] **Servicio de Notificaciones por Telegram (gratuito, reemplaza a CallMeBot)** con soporte para **múltiples destinatarios por zona** (`telegramRecipients`: personas o grupos de Telegram).
- [x] Token del Bot de Telegram (`telegramBotToken`) administrado únicamente por `SUPER_ADMIN`, cifrado en DynamoDB, enmascarado en API y heredado automáticamente a todas las zonas si se configura en la zona principal (o vía `TELEGRAM_BOT_TOKEN`).
- [x] Botón **"Detectar chats recientes"** (`POST /config/telegram/detect-chats`) para agregar usuarios/grupos con un clic tras enviar `/start` al bot.
- [x] Endpoints en `ConfigController` protegidos con `JwtAuthGuard` + `RolesGuard`:
  - `GET /config/smtp`: omite SMTP y `telegramBotToken` para `USUARIO_ZONA`, devolviendo `telegramBotConfigured`, `telegramRecipients` y horarios.
  - `POST /config/smtp`: rechaza con `403 Forbidden` si un `USUARIO_ZONA` intenta modificar SMTP o `telegramBotToken`; permite guardar destinatarios y horarios de Telegram preservando credenciales cifradas existentes.
  - `POST /config/smtp/test`: restringido exclusivamente a `SUPER_ADMIN` con `@Roles(UserRole.SUPER_ADMIN)`.
  - `POST /config/telegram/test` y `POST /config/telegram/test-alert`: envían pruebas en paralelo a todos los destinatarios de la zona.
- [x] Vista frontend en `src/modules/configuracion/pages/ConfiguracionPage.tsx`.

## Qué falta implementar
- [ ] Botón de prueba de conectividad inmediata integrado directamente en el formulario (test SMTP ping / WhatsApp ping sin envío real).
- [ ] Indicador visual del estado de conexión (verde/rojo) después del test.

## Decisiones pendientes
- Ninguna bloqueante por el momento.

