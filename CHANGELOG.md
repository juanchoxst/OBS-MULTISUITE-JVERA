# Changelog — JVERA OBS MultiSuite

Todos los cambios notables de **JVERA OBS MultiSuite** se documentan en este archivo siguiendo [Semantic Versioning](https://semver.org/).

Desarrollado por **Juan Vera — [Juda Services](https://judaservices.com)**.

---

## [1.0.0] — Lanzamiento Público Inicial

### Arquitectura Modular (`core/` + 3 Plugins Independientes)
- **3 módulos nativos C++20 / Qt6 independientes** para OBS Studio 30 / 31 / 32+ (Windows x64):
  1. **`JVERA Multi-RTMP` (`iglesia-multi-rtmp.dll`):** Multi-transmisión simultánea a 9+ plataformas (YouTube, Facebook, Instagram, TikTok, Twitch, Vimeo, Kick, Restream y RTMP/RTMPS personalizado), modo **0% CPU extra** compartiendo el encoder principal de OBS, soporte **Vertical 9:16**, selector de **Pista de Audio OBS 1–6**, **`🔑 Clave rápida`** en 1 clic, reordenación `▲/▼`, **Atajos OBS**, Modo Seguro y **Respaldo Total cifrado `.jverabackup` (AES-256-GCM + PBKDF2)**.
  2. **`JVERA Overlays & Biblia Studio` (`jvera-overlays.dll`, puerto `4480`):** 180 plantillas oficiales SMPTE (30 × 6 servicios), ⭐ Mis Plantillas propias, **Buscador Bíblico 100% offline** pre-indexado (`RV1909` 66 libros / 31,084 versículos + importador universal de 6 formatos + 5 Biblias abiertas en 1 clic), QR SVG offline, Mensajes/Oración en pantalla, Control Deck Wi-Fi (`/deck`) y botón **`⏹ Detener servidor`**.
  3. **`JVERA Letras & Proyección` (`jvera-lyrics.dll`, puerto `4490`):** Cancionero offline con 6 himnos precargados, Setlist del culto, importador universal (`.txt`, OpenSong XML, ChordPro `.cho`/`.pro`, JSON), **Triple Salida SSE** (`/stream` transparente OBS, `/stage` Proyector pantalla completa con fondos animados/video/logo/negro, `/confidence` Monitor de Cantantes), proyección nativa multimonitor HDMI sin navegador y botón **`⏹ Detener servidor`**.

### Flujo UX guiado y Conexión OBS en 1 clic
- **Detección inteligente por escena y visibilidad:** ambos Docks detectan en tiempo real si la capa está activa en la escena actual, oculta (ojito apagado), solo en otras escenas o faltante, reconociendo incluso fuentes manuales.
- **Conexión automática a prueba de errores:** al pulsar `➕ Escena Actual` o `🌐 Todas las Escenas`, se valida `browser_source`, se activa el ojito (`visible=true`), se coloca la capa en la parte superior (`OBS_ORDER_MOVE_TOP`), se ajusta al lienzo exacto (720p / 1080p / 1440p / 4K / 9:16) y se bloquea la posición.
- **Pulso visual de verificación (`👁 Probar`):** al conectar o pulsar el botón de prueba aparece durante 3 segundos un aviso verde en la vista previa de OBS confirmando señal real.
- **Auto-colapso inteligente del Paso 1**, URL directa copiable en la pestaña principal (`En Vivo`) y pestaña dedicada **`🔗 IPs y Enlaces`** con dirección corta + PIN para Tablet/Smart TV, detección Multi-IP y guía de Firewall Windows.
- **Paridad Web 1-clic:** tanto Overlays Studio Web como Letras Studio Web permiten conectar la capa en OBS y lanzar el pulso de prueba directamente desde el navegador.

### Seguridad, Estabilidad e Instalador Profesional
- **Seguridad LAN endurecida:** escucha solo en `127.0.0.1` por defecto; acceso Wi-Fi protegido con PIN de 6 dígitos en tiempo constante, sesiones `HttpOnly; SameSite=Strict` revocables al regenerar PIN, bloqueo anti fuerza bruta (8 fallos → 60 s), validación anti-DNS-rebinding (`Host`), anti-CSRF (`Origin` / `Sec-Fetch-Site`), CSP `sandbox` para archivos subidos y cifrado Windows **DPAPI** para Stream Keys.
- **Compilación endurecida MSVC x64:** `/GS /sdl /guard:cf /DYNAMICBASE /HIGHENTROPYVA /NXCOMPAT /CETCOMPAT`.
- **Protección de datos al actualizar:** guardado atómico `QSaveFile`, recuperación automática `.bak` y snapshots inmutables automáticos antes de migrar configuraciones.
- **Instalador y Desinstalador Gráfico Selectivo** (Inno Setup 6 + paquete Portable `.zip` limpio sin `.pdb` + `SHA256SUMS.txt`).
- **Verificación automatizada:** suite nativa C++ (`ctest` — 38 aserciones) + suite de regresión Web/Seguridad/UX (`verify-suite.mjs` — 30 suites).
