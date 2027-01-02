# Changelog — JVERA OBS MultiSuite

Todos los cambios notables de **JVERA OBS MultiSuite** se documentan en este archivo siguiendo [Semantic Versioning](https://semver.org/).

Desarrollado por **Juan Vera — [Juda Services](https://judaservices.com)**.

---

## 1.1.1

- **Correcciones de pulido, UX y estabilidad (auditoría v1.1):**
  - **Pantalla amigable de desbloqueo con PIN en salidas remotas de Letras (`/confidence`, `/stage`, `/stream`):** al abrir un iPad en tarima o Smart TV por Wi-Fi sin `?pin=` en la URL, muestra una pantalla limpia de PIN que inicia sesión con cookie `HttpOnly` y carga la vista al instante (en vez de texto plano `401`).
  - **0 diálogos nativos bloqueantes en toda la suite:** reemplazado el último `confirm()` nativo en Letras Studio por un modal no bloqueante `#lyConfirmModal` compatible con OBS CEF y móviles.
  - **Avisador discreto de actualizaciones en `modules/lyrics`:** comprueba GitHub Releases en silencio (oculto automáticamente mientras OBS transmite o hay letras en aire) + botón `🔄` en el Dock de Letras.
  - **Estado calmado en escenas sin letras (`LyricsDock`):** evita alertas amarillas innecesarias cuando cambias a escenas de OBS que intencionalmente no llevan letras (como Prédica o Cuenta Regresiva).
  - **Vista previa de Cantantes sin solapamiento:** la etiqueta `PREVIO / EN AIRE` se reubica abajo a la derecha en modo `🎤 Cantantes` para no tapar el título de la canción.
  - Documentación (`ROADMAP.md` y `MANUAL-USUARIO.md`) sincronizada con las capacidades reales de `v1.1.1`.

## 1.1.0

- **Letras & Proyección al nivel Pro de toda la Suite (`modules/lyrics`):**
  - **Dock OBS compacto (`256 px`) + Código QR Wi-Fi nativo** (sin abrir navegador y sin exponer `?pin=` en texto plano).
  - **Paridad total de seguridad Wi-Fi:** activar/desactivar Wi-Fi desde la web, selector multi-IP (`lanIps`), PIN manual/aleatorio con expulsión instantánea de sesiones (`auth_revoked` SSE + reinicio diferido), cerrar todas las sesiones y cierre de sesión propio en clientes remotos.
  - **Biblia offline compartida dentro de Letras (`📖 Biblia`):** accede automáticamente a la RV1909 y a todas las Biblias importadas en Overlays Studio para proyectar versículos en 1 clic al Proyector HDMI, Monitor de Confianza y Stream de OBS (con avance `◀ / ▶`).
  - **Importación en lote arrastrando y soltando** múltiples archivos `.txt`, OpenSong `.xml`, ChordPro y `.json` directamente sobre la lista de canciones.
  - **Monitor de Confianza Pro** con nuevos accesos rápidos de cabina al escenario (*"⏱ 5 min"*, *"🎤 Sube micro"*, *"Siguiente canto"*) y **modo móvil táctil de 5 pestañas** (`Estrofas`, `Setlist`, `Biblia`, `Escenario`, `Negro`).
- **Suite Unificada (`core/`):**
  - **Respaldo y Restauración Total en 1 clic (`.jverabackup` cifrado AES-256-GCM)** disponible ahora desde los 3 Docks de OBS (Multi-RTMP, Overlays y Letras).
  - **Marca Compartida (`shared-brand.json`):** el logo, nombre de la iglesia y colores configurados en Overlays se sincronizan automáticamente con Letras & Proyección (100% offline).
- **Resiliencia en Vivo para Multi-RTMP (`modules/multi-rtmp`):**
  - **Reconexión automática inteligente con backoff exponencial** por canal ante caídas transitorias de red (sin tumbar los demás canales ni la transmisión principal de OBS, y cancelable al instante).
  - **Semáforo visual de salud en tiempo real** en el borde de cada tarjeta (Verde / Ámbar / Rojo) y etiqueta clara **`🔗 Auto`** en canales sincronizados con OBS.

## 1.0.8

- **Cuenta Regresiva: 15 Compactas + 15 Pantalla Completa 1920×1080 con Logo de Iglesia y Fondo:**
  - Mantiene 15 plantillas compactas/flotantes (`cd-01..cd-15`) y renueva las 15 restantes (`cd-16..cd-30`, filtro 1-clic **`Pantalla Completa`**) como pantallas completas 1920×1080 con 7 diseños distintos (Adoración, Catedral Editorial, Dividida Iglesia + Reloj, Anillo SVG gigante, Tarjetas Flip Estudio TV, Conferencia Neón y Minimalista Editorial).
  - Soporte nativo para **Logo de la Iglesia** (usa automáticamente el logo de **Mi Marca** o permite subir un logo propio por cuenta regresiva, con control de tamaño y activar/desactivar) e **imagen de fondo opcional** con control de visibilidad.
  - Miniaturas 16:9 exactas en la galería de plantillas y 0% `backdrop-filter`.
- **Ofrendas / QR: Editor Interactivo de Recorte, Zoom, Encuadre y Rotación (100% Offline):**
  - Nuevo modal **`✂️ Recortar y Encuadrar Foto QR`** (se abre automáticamente al subir una captura/foto QR o con 1 clic en el inspector): arrastra con ratón o dedo, acerca/aleja (`40%–400%`), gira ±90°, ajusta/rellena y activa margen blanco ISO para lectura perfecta en TV y proyector.
  - Controles rápidos no destructivos en el inspector (**Zoom**, **Mover X**, **Mover Y**, **Rotar 90°**, **Centrar encuadre**).

## 1.0.7

- **Correcciones de estabilidad y UX (auditoría completa):**
  - Eliminado crash `ReferenceError` al alternar guías SMPTE / Móvil / 9:16 en Overlays Studio.
  - **`↗ Abrir en Navegador`** desde clientes Wi-Fi remotos ahora abre la IP real del servidor (`location.origin/stage`) en vez de `127.0.0.1`.
  - Arrastrar un overlay en el lienzo guarda también su posición X/Y en `templateOverrides`.
  - Eliminado el aviso amarillo intrusivo en Overlays Web cuando cambias a una escena de OBS que intencionalmente no lleva overlays (ahora el banner inicial es discreto, azul y descartable con `✕`).
  - Notificación discreta de actualizaciones validada (oculta automáticamente mientras OBS transmite o hay overlays en aire, sin popups invasivos).
  - Multi-RTMP oculta el QR cuando está en modo `"Solo este PC"` (`127.0.0.1`); Overlays Dock deshabilita sus botones rápidos al detener el servidor; barra de plantillas y selector de Biblia móvil sin recortes.

## 1.0.6

- **Cliente Wi-Fi de Overlays 100% completo (paridad total con la PC madre):**
  - El operador remoto (otro PC, tablet o móvil por IP Wi-Fi) ahora tiene acceso completo a **todas** las herramientas: gestión de capas, 180 plantillas vivas + plantillas propias, Biblia offline/importador, Marca de la iglesia, Proyecto (exportar/importar), Deshacer/Rehacer y conexión 1-clic con escenas de OBS + pulso de prueba.
- **Versión móvil rediseñada para entenderse al instante (`<= 1024px` / teléfonos `360–430px`):**
  - Abre directo en **`📋 Capas`** con botones claros **`▶ Mostrar`**, **`🎨 Estilo`** y **`✏️ Editar`** en cada tarjeta.
  - Barra inferior limpia de 5 iconos apilados con etiqueta corta (**`📋 Capas`**, **`📖 Biblia`**, **`🎨 Estilos`**, **`✏️ Editar`**, **`■ Apagar`**), menú **`☰ Menú`** con todas las herramientas de escritorio y cuadrícula de plantillas corregida a 2 columnas limpias sin aplastarse.

## 1.0.5

- **Plantillas 100% vivas y personalizables en Overlays Studio:**
  - Las 30 miniaturas del servicio activo se actualizan en tiempo real al escribir tu contenido (nombre del predicador, cargo, versículo, ofrendas QR, cuenta regresiva, cintillo o mosca) y al activar **`Mantener colores`**.
  - Tus personalizaciones de diseño en cualquier plantilla oficial (colores, fuente, tamaño, posición o animación) se conservan automáticamente (`✦ EDITADA`) aunque cambies a otra plantilla para comparar, y siguen siendo restaurables al estado original con **`↺ Fábrica ▾`** (solo esa plantilla o todas las de ese servicio).

## 1.0.4

- **Código QR nativo dentro de OBS (`Multi-RTMP` y `Overlays`):** nuevo generador ISO/IEC 18004 en C++ (`core/qr-code.hpp`) que muestra el código QR escaneable directo en el diálogo `📡 Wi-Fi` de Multi-RTMP y en la pestaña Wi-Fi de Overlays sin tener que abrir el navegador en el PC.
- **Overlays — Integración 1-clic con Escena OBS o Navegador (paridad con Letras):** botones directos para **`➕ Escena OBS`**, **`🌐 Todas las Escenas`**, **`📋 URL Navegador`** y **`↗ Abrir Capa`** tanto en el Dock de OBS como en el Estudio Web (con acceso rápido haciendo clic en el indicador `● OBS`).
- **Flujo de guardado explícito y sin jerga en Overlays Studio:** muestra exactamente qué overlay y qué partes cambiaron (`Sin guardar: Lower Third (texto, diseño)` → `💾 Guardar Lower Third` y en vivo `EN AIRE · Pendiente` → `🔄 Aplicar en OBS` / `✕` descartar), diferenciando claramente `+ Añadir a lista` (predicadores) y `⭐ Crear plantilla propia`.

## 1.0.3

- **Overlays Studio — Control Remoto IP Wi-Fi completo y personalización al 100%:**
  - Paridad completa en tablet y móvil (`<= 1024px`) con barra inferior de 5 pestañas (`Escaleta`, `Biblia`, `Plantillas`, `Editar`, `Off`), selector superior de capas en 1 toque, botones remotos `QR`, pantalla completa (`⛶`) y `Salir` (`🔒`), más selector multi-IP en equipos con cable + Wi-Fi.
  - Flujo de guardado y Predicadores corregido de raíz: guardar predicador en Directorio, guardar/editar plantillas propias, agregar/duplicar/eliminar overlays y Cola de Prédica ahora persisten de inmediato en OBS y se sincronizan en vivo con todas las tablets.
  - Inspector reorganizado en 3 pestañas humanas (`Contenido`, `Diseño`, `Posición`) con paletas rápidas, 6 selectores de color directos, tipografía visual precargada, borradores en vivo (`🔄 Actualizar en Aire`) y desplegables avanzados persistentes (corregido colapso flex en pantallas compactas).
- **Docks de OBS ultra-compactos (`Multi-RTMP` y `Overlays`):**
  - Ancho mínimo reducido a `256px` en ambos paneles para liberar espacio de trabajo en OBS.
  - Cabeceras unificadas compactas, tarjetas de canal ~50% más bajas en reposo en Multi-RTMP (ocultando métricas y gráfica hasta estar en vivo) y acceso directo `🎨 Abrir Estudio Web` + crédito discreto a `JudaServices.com` en Overlays.

## 1.0.2

- **Persistencia atómica y manejo real de errores en disco en los 3 módulos:** `Multi-RTMP` (`saveConfig` + aviso `configSaveFailed` + cancelación segura de sincronización pendiente), `Overlays Studio` (`setState` / `saveStateToDisk` / `hideAllItems` transaccionales y sincronización robusta en `studio-app.js` / `stage.html`) y `Letras & Proyección` (`setLibrary` / `saveLibrary` transaccionales).
- **Salidas SSE de Letras más fluidas:** eliminación de consultas redundantes al reconectar y prevención de cortes en transiciones en curso en `lyrics-stream.html`, `lyrics-stage.html` y `lyrics-confidence.html`.
- **Pruebas E2E ampliadas:** incorporación de `tests/studio-flows.cjs` para flujos interactivos de Overlays y Letras.

## 1.0.1

- Multi-RTMP permite emitir desde el panel y elegir la orientación por destino.
- Un solo encuadre vertical controla todos los canales 9:16 desde OBS o el monitor Wi-Fi. Los canales horizontales mantienen el programa completo.
- **Overlays Studio & Biblia Offline:**
  - Importador universal de Biblias endurecido con detección automática y corrección manual de codificaciones (UTF-8, UTF-8 BOM, UTF-16 LE/BE, Windows-1252, ISO-8859-1), soporte XML/CDATA/entidades/numeración explícita (`.xmm`, Zefania, OpenSong, OSIS, USFX, Beblia, JSON/CSV), previsualización antes de instalar, rangos bíblicos largos sin truncamiento (ej. Salmo 119 completo) y protección de concurrencia al cambiar traducción en vivo.
  - **Ofrendas / QR Broadcast personalizable:** tamaño configurable (`110–420px`) con presets (`Compacto`, `Stream`, `TV 300`, `Proyector 380`), 6 disposiciones (`Plantilla`, `Izq`, `Der`, `Arriba`, `Solo QR`, `Ocultar`), Quiet Zone ISO de 4 módulos, CTA bajo el QR, auto-ocultar (`45s/60s/90s`), colores y diagnóstico en vivo de escaneabilidad y contraste.
  - **Servidor Wi-Fi & Seguridad:** activar/desactivar en 1 clic, PIN manual (4–8 dígitos) o aleatorio, cierre inmediato de sesiones remotas (`auth_revoked` + purga de cookie `HttpOnly`) y reinicio limpio diferido; Dock de OBS alineado sin botones obsoletos ni PIN en texto plano en URLs.
  - **UX limpia para operación en culto:** guardado explícito en borrador real (Opción A) con botón humano en barra superior e Inspector (`Ctrl+S`), selector visual de tipografías precargadas con vista previa real, Escaleta con títulos fijos de servicio + subtítulos editables + menú contextual `⋯` anti-accidentes, `+ Agregar overlay ▾`, barra de lienzo minimalista (`⊞ Guías ▾`, `⚙ Opciones`), modal `↺ Fábrica` por servicio, deselección en 1 clic y diseño responsive para portátiles (`1280×720`) y operadores móviles (`390×844`).
- El instalador de MultiSuite incluye los tres módulos y una opción de red privada para el monitor.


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
