# Contexto actual — Notifications

Última actualización: 2026-12-25

## Estado general
Implementado y funcional con servicios de correo (`MailService`), mensajería gratuita por Telegram multi-destinatario (`TelegramService`) y cron job multi-zona (`ObrasVencidasCron`). CallMeBot (WhatsApp de pago) fue reemplazado por Telegram Bot API.

## Qué está implementado
- [x] Servicio de correo con Nodemailer multi-tenant por zona para envíos transaccionales a contratistas y supervisores.
- [x] `TelegramService` (`backend/src/notifications/services/telegram.service.ts`) con envío consolidado en HTML a múltiples destinatarios (personas y grupos) por zona, compatible con AWS Lambda.
- [x] Endpoints de prueba y detección de chats (`/config/telegram/test`, `/config/telegram/test-alert`, `/config/telegram/detect-chats`) en `ConfigController`.
- [x] Cron job `ObrasVencidasCron` multi-zona con horarios **Mañana y Tarde** por zona, guardando `lastAlertMorningSentDate` / `lastAlertAfternoonSentDate` antes de enviar y desactivando `ScheduleModule` dentro de AWS Lambda para evitar doble ejecución junto con EventBridge `rate(15 minutes)`.
- [x] Disparador CloudWatch `rate(15 minutes)` configurado en `serverless.yml`.

## Qué falta implementar
- [ ] Pruebas unitarias en `whatsapp.service.spec.ts` y `obras-vencidas.cron.spec.ts`.
- [ ] Plantillas HTML enriquecidas para correos transaccionales.
- [ ] Reintentos exponenciales ante fallos temporales de envío en WhatsApp.

## Decisiones pendientes
- Evaluar el uso de Amazon SES en reemplazo de servidores SMTP genéricos para entornos de producción AWS.

