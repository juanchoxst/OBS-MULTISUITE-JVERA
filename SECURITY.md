# Política de Seguridad — JVERA OBS MultiSuite

La seguridad de los equipos de transmisión y de las credenciales RTMP de cada iglesia o creador es una prioridad máxima en **JVERA OBS MultiSuite**.

## Versiones con soporte de seguridad

| Versión | Estado de soporte |
| :--- | :---: |
| `1.0.x` | ✅ Soportada activamente |
| `< 1.0.0` | ❌ Sin soporte (actualizar a `v1.0.0+`) |

## Cómo reportar una vulnerabilidad

Si descubres un fallo de seguridad (por ejemplo, en los servidores HTTP/SSE locales, validación de PIN/sesiones, cifrado de respaldos `.jverabackup`, manejo de claves RTMP o XSS en los paneles web):

1. **No abras un Issue público** con detalles explotables antes de que podamos corregirlo.
2. Envía un reporte privado mediante uno de estos canales oficiales:
   - **GitHub Security Advisories:** pestaña **Security → Advisories → Report a vulnerability** en [https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/security](https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/security).
   - **Contacto directo:** formulario oficial en [https://judaservices.com](https://judaservices.com) indicando el asunto `[SEGURIDAD] JVERA OBS MultiSuite`.
3. Incluye en tu reporte:
   - Versión de JVERA OBS MultiSuite y de OBS Studio.
   - Módulo afectado (`iglesia-multi-rtmp`, `jvera-overlays`, `jvera-lyrics` o `core`).
   - Pasos reproducibles o prueba de concepto mínima.

Confirmaremos la recepción en un plazo máximo de **72 horas** y coordinaremos la publicación del parche junto con el crédito correspondiente si así lo deseas.

## Medidas de seguridad integradas por diseño

- **Aislamiento local por defecto:** los servidores web de Overlays (`:4480`) y Letras (`:4490`) solo escuchan en `127.0.0.1` hasta que el operador habilita explícitamente el acceso Wi-Fi LAN.
- **Autenticación LAN robusta:** PIN de 6 dígitos con comparación en tiempo constante, sesiones con cookies `HttpOnly; SameSite=Strict` revocables al regenerar PIN y bloqueo anti fuerza bruta (60 s tras 8 intentos fallidos por IP).
- **Protección web:** validación estricta de cabecera `Host` (anti-DNS-rebinding), bloqueo CSRF (`Origin` / `Sec-Fetch-Site`), cabeceras `Content-Security-Policy: default-src 'none'; sandbox` en archivos subidos y sanitización estricta de HTML/CSS/SVG.
- **Protección de credenciales:** las claves de transmisión RTMP se cifran localmente con **Windows DPAPI** y los respaldos `.jverabackup` se cifran con **AES-256-GCM + PBKDF2-HMAC-SHA256**.
- **Verificación de descargas:** todos los lanzamientos oficiales incluyen `SHA256SUMS.txt` y son compilados de forma reproducible desde código fuente público.
