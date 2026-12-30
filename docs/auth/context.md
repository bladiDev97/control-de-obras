# Contexto actual — Auth

Última actualización: 2026-12-13

## Estado general
Implementado end-to-end (backend + frontend) en la rama `zones` (trabajo local). Autenticación JWT obligatoria en toda la API, control de acceso con 2 roles (`SUPER_ADMIN` y `USUARIO_ZONA`), administración interna de usuarios y aislamiento multi-zona mediante `tenantKey` y `@TenantPk()`.

## Qué está implementado
- [x] Roles `SUPER_ADMIN` y `USUARIO_ZONA` en `UserRole` (`backend/src/auth/domain/enums/user-role.enum.ts`).
- [x] `UserEntity` y `UserRepository` con almacenamiento en partición `pk: 'auth#users'`, `sk: 'user#<email>'` para listado sin `Scan`.
- [x] `JwtAuthGuard`, `RolesGuard`, `@Public()`, `@Roles()` y `@TenantPk()` aplicados a `ObraController`, `ContratoController`, `PersonalController`, `ConfigController`, `AreaController`, `ZonasController` y `AuthController`.
- [x] Re-exportación de `ZonasModule` desde `@Global() AuthModule` (`backend/src/auth/auth.module.ts`) para que `JwtAuthGuard` resuelva `ZonasService` en todos los módulos de dominio (`ContratosModule`, `ObrasModule`, `PersonalModule`, etc.).
- [x] Bootstrap automático en `AuthService.onModuleInit()`: asegura Zona Pátzcuaro (vinculada al `tenantKey` histórico) y crea un `SUPER_ADMIN` inicial (`ADMIN_EMAIL` / `ADMIN_PASSWORD`, por defecto `admin@cfe.gob.mx` / `Admin123!`) si no existe.
- [x] Endpoints administrativos `/auth/me`, `GET/POST/PUT/DELETE /auth/users` protegidos para `SUPER_ADMIN` (sin registro público).
- [x] Frontend: `AuthContext`, `ProtectedRoute`, `LoginPage`, `UsuariosPage`, selector de zona en `MainLayout` (para `SUPER_ADMIN`) y manejo de header `X-Zona-Id` + `401` en `src/services/api.ts`.
- [x] Permiso por usuario `permiteRegla19d?: boolean` en `UserEntity`, `IUser`, `IAuthUserView`, `CreateUserDto`, `UpdateUserAdminDto`, `AuthService` y gestión desde `UsuariosPage.tsx` (siempre habilitado para `SUPER_ADMIN`, configurable individualmente para `USUARIO_ZONA`, desactivado por defecto).
- [x] Pruebas unitarias en `backend/src/auth/domain/services/auth.service.spec.ts` (6/6 passing) y verificación local contra DynamoDB Local (login `USUARIO_ZONA` y `SUPER_ADMIN`, 255 obras de Zona Pátzcuaro, bloqueo `403` en `/auth/users` para `USUARIO_ZONA`).

## Qué falta implementar
- [ ] Pruebas end-to-end en entorno local con creación de Zona Morelia, creación de `USUARIO_ZONA` para Morelia y verificación de aislamiento de obras y consecutivos entre zonas.
- [ ] Refresh Tokens o renovación silenciosa antes de expirar las 24h del JWT (duración actual por defecto: `24h` en `JwtService`).
- [ ] Opción de cambio de propia contraseña desde el menú de perfil.

## Decisiones pendientes
- Definir si antes de hacer merge a `main` se configurarán variables `ADMIN_EMAIL` y `ADMIN_PASSWORD` / `JWT_SECRET` definitivas en `serverless.yml` o SSM.

## Notas para la próxima sesión
- Todo el desarrollo está en la rama `zones` sin desplegar a AWS.
- Al arrancar el backend localmente con DynamoDB Local en `http://localhost:8000`, se crean automáticamente Zona Pátzcuaro y el usuario `SUPER_ADMIN` inicial si aún no existen.
