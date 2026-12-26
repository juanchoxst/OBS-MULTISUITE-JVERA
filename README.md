<p align="center">
  <img src="assets/brand/jvera-hero-banner.png" alt="JVERA OBS MultiSuite — Plugins nativos para OBS Studio" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest">
    <img src="https://img.shields.io/badge/Release-v1.0.0-2563EB?style=for-the-badge" alt="Versión v1.0.0" />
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
  Diseñada para iglesias, ministerios, creadores y equipos de producción audiovisual en vivo.<br/>
  <em>100% local/offline • Cero suscripciones • Cero telemetría • Conexión en 1 clic • Instalación y desinstalación selectiva.</em>
</p>

<p align="center">
  <a href="https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest"><strong>⬇️ Descargar v1.0.0 (.exe / .zip)</strong></a> ·
  <a href="MANUAL-USUARIO.md"><strong>📖 Manual del Operador</strong></a> ·
  <a href="CHANGELOG.md"><strong>📝 Novedades</strong></a> ·
  <a href="https://judaservices.com"><strong>🌐 JudaServices.com</strong></a>
</p>

---

## Instalación Rápida en 60 Segundos (Windows 10 / 11 x64)

1. **Cierra OBS Studio.**
2. Descarga y ejecuta **`JVERA-OBS-MultiSuite-v1.0.0-Windows-x64-Installer.exe`** desde **[GitHub Releases](https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest)** *(también disponible en versión Portable `.zip` con `SHA256SUMS.txt` verificable)*.
3. Marca únicamente las utilidades que desees instalar (puedes elegir 1, 2 o las 3).
4. Abre **OBS Studio → Paneles (Docks)** y activa los paneles instalados:
   - **`JVERA Multi-RTMP`**
   - **`JVERA Overlays • Studio`**
   - **`JVERA Letras • Proyección`**
5. En Overlays o Letras pulsa **`➕ Escena Actual`** (o **`🌐 Todas las Escenas`**): el plugin crea la capa transparente en la parte superior, enciende su visibilidad, ajusta la resolución/FPS exactos de tu lienzo y dispara un **aviso verde de verificación durante 3 segundos** en la vista previa de OBS.

> 🌐 **¿Necesitas ayuda configurando OBS en tu iglesia o soporte personalizado?** Visita **[https://judaservices.com](https://judaservices.com)**.

---

## Las 3 Utilidades Independientes

Cada módulo compila en su propio binario `.dll`, tiene su propio Dock nativo en OBS, almacena sus datos de forma aislada en `%APPDATA%\obs-studio\plugin_config\`, incluye control propio de ahorro de RAM (`⏹ Detener / ▶ Iniciar`) y puede instalarse, actualizarse o desinstalarse sin afectar a los demás.

| Módulo | Binario / Puerto | Capacidades principales |
| :--- | :---: | :--- |
| **1. JVERA Multi-RTMP** | `iglesia-multi-rtmp.dll` | Multi-transmisión simultánea a **9+ plataformas** (YouTube, Facebook, Instagram, TikTok, Twitch, Vimeo, Kick, Restream y RTMP/RTMPS propio). Modo **0% CPU/GPU extra** compartiendo el codificador principal de OBS, **Vertical 9:16**, selector de **Pista de Audio OBS 1–6**, **`🔑 Clave rápida`** en 1 clic, reordenar `▲/▼`, **Atajos OBS**, Modo Seguro y **Respaldo Total cifrado `.jverabackup` (AES-256-GCM)**. |
| **2. JVERA Overlays & Biblia Studio** | `jvera-overlays.dll`<br/>`:4480` | **180 plantillas oficiales broadcast SMPTE** (30 × 6 servicios: Lower Third, Versículos, Cuenta Regresiva, Cintillo, Mosca EN VIVO + Reloj y QR/Ofrendas) + **⭐ Mis Plantillas propias**. **Buscador Bíblico 100% offline** pre-indexado (`RV1909`, 66 libros / 31,084 versículos, búsqueda `< 4 ms`, importador de 6 formatos XML/JSON/CSV y 5 Biblias abiertas en 1 clic), **QR SVG offline**, **💬 Mensajes / Oración en Pantalla** y **🎛️ Control Deck Wi-Fi (`/deck`)**. |
| **3. JVERA Letras & Proyección** | `jvera-lyrics.dll`<br/>`:4490` | **Cancionero 100% offline** con Setlist del culto e importador universal (`.txt`, OpenSong XML, ChordPro `.cho`/`.pro`, JSON con limpieza automática de acordes). **Triple Salida SSE sincronizada**: `/stream` (transparente para OBS con 10 presets), `/stage` (Proyector del Templo con 10 fondos animados 60 fps, videos loop MP4/WebM, Logo, Avisos urgentes y Texto Rápido) y `/confidence` (Monitor de Cantantes con siguiente estrofa y cronómetro). Incluye **proyección nativa multimonitor HDMI** sin abrir navegador. |

---

## Flujo Intuitivo en Vivo (Cero Adivinanzas de IPs)

- **Detección inteligente en tiempo real:** los Docks de Overlays y Letras detectan si la capa está **activa y visible** en la escena actual, **oculta (ojito apagado)**, **solo presente en otras escenas** o **faltante** (reconociendo incluso fuentes de navegador creadas manualmente).
- **Conexión OBS a prueba de errores (Dock y Web):** en 1 clic coloca la capa encima de cámaras/videos (`OBS_ORDER_MOVE_TOP`), fuerza visibilidad ON, bloquea la transformación y dispara el **pulso visual verde de 3 segundos** (`👁 Probar`).
- **Panel limpio durante el culto:** una vez conectada la capa, el *Paso 1* se auto-colapsa en una barra compacta verde para dejar espacio al control en vivo, manteniendo la URL local directa copiable en la pestaña principal.
- **Pestaña `🔗 IPs y Enlaces`:** lista cada URL con su propósito exacto, botón de apertura y copia rápida, formato corto **`IP:PUERTO • PIN`** ideal para escribir en Tablet/Smart TV, detección automática **Multi-IP** y recordatorio de Firewall de Windows.
- **Escalado vectorial nativo:** se adapta automáticamente a **720p, 1080p, 1440p, 4K UHD y Vertical 9:16** con `0% backdrop-filter` para mantener 60 fps fluidos en OBS CEF.

---

## Ingeniería, Seguridad y Confiabilidad

| Área | Implementación en v1.0.0 |
| :--- | :--- |
| **Protección de credenciales** | Stream Keys RTMP cifradas en disco con **Windows DPAPI**. Respaldos `.jverabackup` cifrados con **AES-256-GCM + PBKDF2-HMAC-SHA256** (120,000 iteraciones). |
| **Seguridad LAN Wi-Fi** | Escucha únicamente en `127.0.0.1` por defecto. Al activar Wi-Fi exige **PIN de 6 dígitos** (comparación en tiempo constante), sesiones con cookie `HttpOnly; SameSite=Strict` revocables, bloqueo anti fuerza bruta (**8 fallos → 60 s**), validación anti-DNS-rebinding (`Host`), anti-CSRF (`Origin` / `Sec-Fetch-Site`) y CSP `sandbox` en archivos subidos. |
| **Hardening binario MSVC** | Compilado con `/W4 /GS /sdl /guard:cf /DYNAMICBASE /HIGHENTROPYVA /NXCOMPAT /CETCOMPAT`. |
| **Actualizaciones seguras** | Guardado atómico `QSaveFile` + respaldo `.bak` + snapshots automáticos en `snapshots/` antes de migrar esquemas. `[InstallDelete]` actúa exclusivamente por componente seleccionado. |
| **Desinstalación selectiva** | Desinstalador gráfico por módulo (parcial o completa) seguro con Revo Uninstaller; conserva tus datos personales por defecto. |
| **Calidad verificada** | **68 pruebas automatizadas**: 38 aserciones nativas C++ (`ctest`) + 30 suites de regresión Web/Seguridad/Biblia/UX (`node tests/verify-suite.mjs`). |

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

Más detalles de arquitectura en [ROADMAP.md](ROADMAP.md) y guía completa de operación en [MANUAL-USUARIO.md](MANUAL-USUARIO.md).

---

## Licencia y Aviso de Marca

- **Licencia de código fuente:** **[GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)](LICENSE)**.
- **Recursos y dependencias de terceros:** OBS Studio (`GPL-2.0-or-later`), Qt6 (`LGPL-3.0`), 6 tipografías broadcast (`SIL OFL 1.1`) y Biblia Reina-Valera 1909 (`Dominio Público / CC0`). Consulta los textos legales completos en [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- **Aviso de Marca (Trademark Notice):** Los nombres **JVERA**, **JVERA OBS MultiSuite**, **Juda Services**, el logotipo `JV` y el dominio `judaservices.com` son propiedad de **Juan Vera — Juda Services**. Si redistribuyes una versión modificada del código fuente, utiliza un nombre y logotipo distintos para evitar confusión con las versiones oficiales.

---

## Autor, Soporte y Servicios

Proyecto desarrollado y mantenido por **Juan Vera**, fundador de **[Juda Services](https://judaservices.com)**.

- 🌐 **Web oficial, soporte y servicios para iglesias:** [https://judaservices.com](https://judaservices.com) — *Configuración llave en mano de OBS Studio, producción audiovisual en directo, desarrollo de software a medida, plugins nativos, automatizaciones e IA.*
- 🐛 **Reportar un fallo o pedir mejoras:** [GitHub Issues](https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/issues)
- 📋 **Historial de versiones:** [CHANGELOG.md](CHANGELOG.md)
