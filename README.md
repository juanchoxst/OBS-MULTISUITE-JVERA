<p align="center">
  <img src="assets/brand/jvera-hero-banner.png" alt="JVERA OBS MultiSuite — 3 plugins nativos para OBS Studio" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest">
    <img src="https://img.shields.io/github/v/release/juanchoxst/OBS-MULTISUITE-JVERA?style=for-the-badge&label=RELEASE&color=2563EB" alt="Última versión oficial" />
  </a>
  <a href="https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest">
    <img src="https://img.shields.io/github/downloads/juanchoxst/OBS-MULTISUITE-JVERA/latest/total?style=for-the-badge&label=DESCARGAS&color=059669" alt="Descargas última versión" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-GPL--3.0-16A34A?style=for-the-badge" alt="Licencia GPL-3.0" />
  </a>
  <img src="https://img.shields.io/badge/OBS_Studio-30_%7C_31_%7C_32+-0EA5E9?style=for-the-badge" alt="OBS Studio 30/31/32+" />
  <img src="https://img.shields.io/badge/Windows-x64_Native_C++20-6366F1?style=for-the-badge" alt="Windows x64 C++20" />
  <img src="https://img.shields.io/badge/Operation-100%25_Offline-D97706?style=for-the-badge" alt="100% Offline" />
  <a href="https://judaservices.com">
    <img src="https://img.shields.io/badge/Web_Oficial-JudaServices.com-0F172A?style=for-the-badge" alt="Juan Vera · Juda Services" />
  </a>
</p>

<h1 align="center">JVERA OBS MultiSuite</h1>

<p align="center">
  <strong>Suite modular gratuita y de código abierto (GPL-3.0) de 3 plugins nativos en C++20/Qt6 para OBS Studio</strong><br/>
  Diseñada para iglesias, ministerios, creadores y equipos de producción audiovisual en directo.<br/>
  <em>100% local/offline • Cero suscripciones • Cero telemetría • Conexión en 1 clic • Instalación y desinstalación selectiva.</em>
</p>

<p align="center">
  <a href="https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest"><strong>⬇️ Descargar el instalador publicado (.exe)</strong></a> ·
  <a href="MANUAL-USUARIO.md"><strong>📖 Manual del Operador</strong></a> ·
  <a href="CHANGELOG.md"><strong>📝 Novedades</strong></a> ·
  <a href="https://judaservices.com"><strong>💬 Comentarios y Soporte en JudaServices.com</strong></a>
</p>

---

## Instalación Rápida en 60 Segundos (Windows 10 / 11 x64)

1. **Cierra OBS Studio.**
2. Ejecuta el instalador de MultiSuite para Windows x64.
3. Marca únicamente los módulos que desees instalar (**1, 2 o los 3 plugins**).
4. Abre **OBS Studio → Paneles (Docks)** y activa los paneles instalados:
   - **`JVERA Multi-RTMP`**
   - **`JVERA Overlays • Studio`**
   - **`JVERA Letras • Proyección`**
5. En Overlays o Letras pulsa **`➕ Escena Actual`** (o **`🌐 Todas las Escenas`**): el plugin coloca la capa transparente **arriba de todo**, enciende su visibilidad (*ojito ON*), ajusta la resolución/FPS exactos de tu lienzo y muestra un **pulso verde de confirmación durante 3 segundos** sobre tu vista previa de OBS.

> 💬 **¿Lo probaste en tu iglesia o transmisión?** Nos encantará saber qué te pareció, qué funciones te gustaría ver en próximas versiones o si necesitas ayuda: entra en **[https://judaservices.com](https://judaservices.com)** y déjanos tus comentarios o consultas directamente en el formulario de la web sin ningún problema.

---

## Los 3 Plugins Independientes en Detalle

Cada utilidad compila en su propio `.dll` nativo, dispone de su propio Dock en OBS, guarda su configuración por separado en `%APPDATA%\obs-studio\plugin_config\`, incluye botón propio de ahorro de RAM (`⏹ Detener / ▶ Iniciar`) y puede instalarse, actualizarse o desinstalarse de forma selectiva.

### 1. 📡 JVERA Multi-RTMP (`iglesia-multi-rtmp.dll`)
Multi-transmisión simultánea y estable sin depender de servicios de pago mensuales:
- **9+ plataformas preconfiguradas:** YouTube Live, Facebook Live, Instagram Live, TikTok Live, Twitch, Vimeo, Kick, Restream y servidores RTMP/RTMPS personalizados.
- **Inicio directo desde Multi-RTMP** con la clave de cada destino. La sincronización con la emisión principal de OBS es opcional y permite compartir sus codificadores en modo Automático.
- **Vertical 9:16 y pistas de audio 1–6** con un único encuadre manual compartido por los destinos verticales sin modificar la salida horizontal. [Cómo emitir, encuadrar y detener](MANUAL-USUARIO.md#emitir-desde-el-panel).
- **Monitor Wi-Fi** para móvil, tablet y PC con PIN, vista previa del programa y recorte vertical táctil. [Guía del monitor](MANUAL-USUARIO.md#monitor-wi-fi-desde-el-móvil-la-tablet-o-el-pc).
- **Operación ágil en cabina:** botón **`🔑 Clave rápida`** en 1 clic, reordenación de canales desde **Más**, **Atajos nativos de OBS**, Modo Seguro, estadísticas en vivo y **Respaldo Total cifrado `.jverabackup` (AES-256-GCM)** de los 3 módulos.

### 2. 🎨 JVERA Overlays & Biblia Studio (`jvera-overlays.dll` — Puerto `:4480`)
Motor gráfico broadcast y Biblia completa 100% offline para elevar el nivel visual de cualquier culto o evento:
- **180 plantillas oficiales SMPTE inmutables** (30 diseños profesionales por cada uno de los 6 servicios: *Tercios Inferiores / Lower Third*, *Versículos Bíblicos*, *Cuenta Regresiva sincronizada*, *Cintillo / Ticker*, *Mosca EN VIVO + Reloj 12h/24h* y *Ofrendas / QR*) + **⭐ Mis Plantillas propias** exportables.
- **Buscador Bíblico 100% Offline (`< 4 ms`):** incluye **Reina-Valera 1909** completa (66 libros, 31,084 versículos) pre-indexada con atajos rápidos (`jn3:16`, `1co13:4-7`, selección múltiple con `Shift`/`Ctrl` + clic), importador universal de **6 formatos** (Zefania XML, OpenSong XML, OSIS, USFX, Beblia, JSON/`.fsb`, CSV) y catálogo de **5 Biblias de licencia abierta instalables en 1 clic**.
- **Extras de producción:** generador **QR SVG 100% offline**, módulo **💬 Mensajes / Saludos / Peticiones de Oración** en pantalla sin sobrescribir el tercio inferior del predicador, **🎛️ Control Deck Wi-Fi (`/deck`)** táctil para celular/tablet (escenas, audio y overlays) y **6 fuentes broadcast SIL OFL** empaquetadas sin depender de internet.

### 3. 🎵 JVERA Letras & Proyección (`jvera-lyrics.dll` — Puerto `:4490`)
Sistema profesional de alabanza, proyección en templo y monitor de escenario integrado dentro de OBS:
- **Cancionero 100% offline + Setlist del culto:** incluye 6 himnos precargados, búsqueda instantánea, editor rápido de estrofas e importador universal (`.txt`, OpenSong XML, ChordPro `.cho`/`.pro` y JSON con limpieza automática de acordes).
- **Triple Salida SSE sincronizada en tiempo real:**
  - **`/stream`** — Capa transparente para OBS con **10 presets broadcast** (`0% backdrop-filter`, 60 fps nativos).
  - **`/stage`** — Proyector del Templo a pantalla completa con **10 fondos animados a 60 fps**, galería local para subir **imágenes y videos loop MP4/WebM** (hasta 60 MB), pantalla de **Logo de Iglesia (`L`)**, **Solo Fondo (`C`)**, **Negro instantáneo (`B`)**, **Avisos Urgentes** sin interrumpir la alabanza y **Texto Rápido**.
  - **`/confidence`** — Monitor de Cantantes / Músicos con estrofa actual gigante, siguiente estrofa, próxima canción del Setlist, **avisos privados de dirección** y **cronómetro regresivo** sincronizado.
- **Proyección nativa multimonitor HDMI:** detecta todas tus pantallas físicas, pulsa **`🔎 Identificar`** para ver el número real en cada monitor y lanza el Proyector GPU nativo de OBS a pantalla completa sin abrir navegadores.

---

## Flujo Intuitivo en Vivo (Cero Adivinanzas de IPs)

- **Detección inteligente en tiempo real:** los Docks de Overlays y Letras detectan si la capa está **activa y visible** en la escena actual, **oculta (ojito apagado)**, **solo presente en otras escenas** o **faltante** (reconociendo incluso fuentes de navegador creadas manualmente).
- **Conexión OBS a prueba de errores (Dock y Web):** en 1 clic coloca la capa encima de cámaras/videos (`OBS_ORDER_MOVE_TOP`), fuerza visibilidad ON, bloquea la transformación y dispara el **pulso visual verde de 3 segundos** (`👁 Probar`).
- **Auto-colapso limpio del Paso 1:** una vez conectada la capa, el asistente se compacta en una sola barra verde para maximizar el control en vivo, manteniendo la URL local directa copiable en la pestaña principal.
- **Pestaña `🔗 IPs y Enlaces`:** cada dirección explicada con su uso exacto, caja corta **`IP:PUERTO • PIN`** ideal para escribir a mano en Tablet/Smart TV, detección **Multi-IP** (Wi-Fi + Ethernet) y guía rápida de Firewall Windows.
- **Escalado vectorial nativo:** se adapta automáticamente a **720p, 1080p, 1440p, 4K UHD y Vertical 9:16** con `0% backdrop-filter` para 60 fps fluidos en OBS CEF.

---

## Ingeniería, Seguridad y Confiabilidad

| Área | Implementación |
| :--- | :--- |
| **Protección de credenciales** | Stream Keys RTMP cifradas en disco con **Windows DPAPI**. Respaldos `.jverabackup` cifrados con **AES-256-GCM + PBKDF2-HMAC-SHA256** (120,000 iteraciones). |
| **Seguridad LAN Wi-Fi** | Escucha únicamente en `127.0.0.1` por defecto. Al activar Wi-Fi exige **PIN** (comparación en tiempo constante), sesiones con cookie `HttpOnly; SameSite=Strict` revocables, bloqueo anti fuerza bruta (**8 fallos → 60 s**), validación anti-DNS-rebinding (`Host`), anti-CSRF (`Origin` / `Sec-Fetch-Site`) y CSP `sandbox` en archivos subidos. |
| **Hardening binario MSVC** | Compilado con `/W4 /GS /sdl /guard:cf /DYNAMICBASE /HIGHENTROPYVA /NXCOMPAT /CETCOMPAT`. |
| **Actualizaciones seguras** | Guardado atómico `QSaveFile` + respaldo `.bak` + snapshots automáticos en `snapshots/` antes de migrar esquemas. `[InstallDelete]` actúa exclusivamente por componente seleccionado. |
| **Desinstalación selectiva** | Desinstalador gráfico por módulo (parcial o completa) seguro con Revo Uninstaller; conserva tus datos personales por defecto. |
| **Calidad verificada** | **Pruebas automatizadas continuas**: aserciones nativas C++ (`ctest`) + **39 suites de regresión** Web/Seguridad/Biblia/UX (`node tests/verify-suite.mjs`). |

> Consulta [SECURITY.md](SECURITY.md) para nuestra política de divulgación responsable de vulnerabilidades.

---

## Compilar desde Código Fuente (Windows x64)

Requisitos: **Visual Studio 2022 (MSVC x64)**, **CMake 3.24+**, **Node.js 20+** (para pruebas Web) e **Inno Setup 6** (opcional, para generar el `.exe`).

```powershell
# 1. Descargar SDK oficial de OBS Studio (cabeceras + librerías .lib)
.\scripts\setup-obs-sdk.ps1 -ObsVersion "32.2.2"

# 2. Configurar y compilar los 3 plugins + suite de tests C++ (con Qt6 de obs-deps)
cmake -S . -B build_x64 -A x64 `
  -DBUILD_CORE_TESTS=ON `
  -DOBS_SDK_DIR="$((Resolve-Path '.deps\obs-sdk').Path)" `
  -DCMAKE_PREFIX_PATH="$((Resolve-Path '.deps\qt6').Path)"
cmake --build build_x64 --config RelWithDebInfo --parallel

# 3. Ejecutar pruebas C++ y JS/UX
$env:PATH = "$((Resolve-Path '.deps\qt6').Path)\bin;$env:PATH"
ctest --test-dir build_x64 -C RelWithDebInfo --output-on-failure
node tests/verify-suite.mjs
```

Más detalles de arquitectura en [ROADMAP.md](ROADMAP.md) y guía completa paso a paso en [MANUAL-USUARIO.md](MANUAL-USUARIO.md).

---

## Licencia y Aviso de Marca

- **Licencia de código fuente:** **[GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)](LICENSE)**.
- **Recursos y dependencias de terceros:** OBS Studio (`GPL-2.0-or-later`), Qt6 (`LGPL-3.0`), 6 tipografías broadcast (`SIL OFL 1.1`) y Biblia Reina-Valera 1909 (`Dominio Público / CC0`). Consulta los textos legales completos en [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- **Aviso de Marca (Trademark Notice):** Los nombres **JVERA**, **JVERA OBS MultiSuite**, **Juda Services**, el logotipo `JV` y el dominio `judaservices.com` son propiedad de **Juan Vera — Juda Services**. Si redistribuyes una versión modificada del código fuente, utiliza un nombre y logotipo distintos para evitar confusión con las versiones oficiales.

---

## 💬 Comentarios, Soporte y Contacto — Juan Vera (Juda Services)

Proyecto desarrollado y mantenido por **Juan Vera**, fundador de **[Juda Services](https://judaservices.com)**.

- 🌐 **Déjanos tus comentarios, sugerencias o dudas en el formulario de la web:** entra sin problema en **[https://judaservices.com](https://judaservices.com)** y escríbenos desde el formulario — leemos todos los mensajes para seguir mejorando la suite y también ofrecemos configuración profesional de OBS para iglesias, diseño de plantillas a medida y desarrollo de software/IA.
- 🐛 **Reportar un fallo técnico o proponer una mejora:** [GitHub Issues](https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/issues)
- 📋 **Historial de versiones:** [CHANGELOG.md](CHANGELOG.md)
