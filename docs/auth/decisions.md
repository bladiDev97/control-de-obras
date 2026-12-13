# Decisiones técnicas — Auth

## [2026-05-17] Manejo de Secretos JWT y Algoritmo de Firma
**Decisión**: Utilizar `jsonwebtoken` con clave secreta configurable vía variable de entorno `JWT_SECRET`.
**Motivo**: Simplicidad, compatibilidad estándar y ligereza para ejecución serverless sin sobrecoste de memoria en Lambda.
**Trade-off**: Es responsabilidad del entorno inyectar un secreto robusto en producción (`.env.production` / AWS SSM).

## [2026-05-17] Cifrado de Email como Partition Key
**Decisión**: La llave de partición en DynamoDB para usuarios utiliza hashing o sanitización vía `CryptoService.encryptEmail(pk)`.
**Motivo**: Proteger datos de identificación personal (PII) en la llave primaria de DynamoDB.
**Trade-off**: Cualquier consulta por email debe normalizar y cifrar la clave de búsqueda antes de consultar DynamoDB.

## [2026-12-12] Esquema de 2 Roles (`SUPER_ADMIN` y `USUARIO_ZONA`) y Partición `auth#users`
**Decisión**: Implementar control de acceso con 2 roles (`SUPER_ADMIN` con acceso multi-zona y administración interna de usuarios/zonas; `USUARIO_ZONA` restringido estrictamente a su zona asignada) y almacenar usuarios bajo `pk: 'auth#users'`, `sk: 'user#<email>'` sin registro público.
**Motivo**: Evitar `Scan` en DynamoDB para listar usuarios, impedir colisiones con particiones de datos operativos de obras y garantizar que un usuario de zona no pueda manipular el header `X-Zona-Id` para acceder a datos de otra zona.
**Trade-off**: Los usuarios solo pueden ser dados de alta por un `SUPER_ADMIN`; en el arranque inicial se crea un `SUPER_ADMIN` bootstrap si no existe ninguno en la tabla.

