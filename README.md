# JVERA OBS MultiSuite (Iglesia OBS Suite)

**Suite modular de plugins nativos para OBS Studio (30 / 31 / 32+)** creada especialmente para **iglesias, ministerios y equipos de voluntarios**.  
Cero publicidad, cero suscripciones, 100% local, interfaz gráfica en español humano y un instalador con casillas para activar solo los módulos que tu iglesia necesita.

### Descarga rápida (Windows 10/11 64-bit)

👉 **[Descargar última versión (Instalador `.exe` y Portable `.zip`)](https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest)**

1. Cierra OBS Studio.
2. Ejecuta `JVERA-OBS-MultiSuite-vX.Y.Z-Windows-x64-Installer.exe` y marca los módulos que quieras.
3. Abre OBS Studio → **Paneles (Docks) → `IglesiaStream • Multi-RTMP`**.

---

## Módulos de la Suite (Arquitectura Modular)

| Módulo | Estado | Qué resuelve en tu iglesia |
| :--- | :---: | :--- |
| **`IglesiaStream Multi-RTMP`** | **Disponible (v0.1.0)** | Multi-transmisión visual a YouTube, Facebook, Instagram, TikTok, Twitch, Vimeo, Kick, Restream y cualquier RTMP/RTMPS propio. |
| `Encuadres y Zooms (PTZ Virtual)` | Próximo (v0.2) | Presets suaves de cámara (*Plano General, Púlpito, Banda*) con movimiento *ease-in-out* sobre cámara fija. |
| `Pack de Transiciones Limpias` | Próximo (v0.3) | Transiciones sobrias aceleradas por GPU diseñadas para cultos y predicaciones. |

---

## Plataformas Soportadas (`IglesiaStream Multi-RTMP`)

El plugin es compatible con **cualquier servidor RTMP o RTMPS estándar** del mundo, e incluye **9 plataformas preconfiguradas** con servidor oficial precargado, guía paso a paso de dónde obtener la clave y recomendaciones pensadas para iglesias:

| Plataforma | Protocolo | Resolución / FPS ideal | Bitrate recomendado | Tipo de clave | Ideal para |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **YouTube Live** | RTMP / RTMPS | 1080p @ 30/60 fps (hasta 4K) | 4.5 – 6.8 Mbps | **Clave permanente** | Canal principal del culto y archivo automático de prédicas. |
| **Facebook Live** | **RTMPS (Cifrado)** | 720p @ 60 fps o 1080p @ 30 fps | 3.0 – 4.5 Mbps | **Clave permanente** *(opcional)* | Página oficial de la iglesia y comunidad local. |
| **Instagram Live** | **RTMPS (Cifrado)** | 720p @ 30 fps | 2.5 – 3.5 Mbps | *Cambia en cada vivo* | Jóvenes y visitantes nuevos (vía Instagram Live Producer). |
| **TikTok Live** | RTMP / RTMPS | 720p / 1080p @ 30 fps | 3.0 – 4.0 Mbps | *Cambia en cada vivo* | Alcance abierto (requiere URL regional + clave de sesión). |
| **Twitch** | RTMP | 1080p @ 30/60 fps | 4.5 – 6.0 Mbps | **Clave permanente** | Conferencias, congresos juveniles y baja latencia. |
| **Vimeo Live** | **RTMPS (Cifrado)** | 1080p @ 30/60 fps | 4.0 – 6.0 Mbps | **Clave permanente** *(recurrente)* | Incrustar el culto en la web de la iglesia / Church Online sin anuncios. |
| **Kick** | **RTMPS (Cifrado)** | 1080p @ 60 fps | 4.5 – 8.0 Mbps | **Clave permanente** | Alternativa de alta calidad con bitrate amplio. |
| **Restream / Castr** | RTMP / RTMPS | 1080p @ 30/60 fps | 4.0 – 6.0 Mbps | **Clave permanente** | Puente en la nube si tu iglesia tiene poca velocidad de subida. |
| **Web Iglesia / RTMP Propio** | RTMP / RTMPS + Auth | 720p / 1080p | 2.5 – 8.0 Mbps | Según proveedor | **BoxCast, Resi, Mux, Owncast, Nginx-RTMP**, radios/TV propias (soporta usuario y contraseña). |

> **Toda esta tabla también vive dentro del propio OBS** pulsando el botón **`? Guía`** del panel, junto con una **calculadora automática de velocidad de internet** según los canales que hayas configurado.

---

## Compatibilidad Técnica y Rendimiento

| Característica | Soporte |
| :--- | :--- |
| **OBS Studio** | OBS Studio **30.x, 31.x y 32.x** (64-bit) |
| **Sistema Operativo** | **Windows 10 / 11 (x64)** con instalador `.exe` modular y `.zip` portable *(código CMake listo para Linux/macOS)* |
| **Modo 0% CPU extra** | **"Igual que OBS"**: reutiliza los codificadores principales de OBS sin recodificar el video |
| **Modo Independiente** | Detecta automáticamente **NVIDIA NVENC**, **Intel QuickSync (QSV)**, **AMD AMF**, **Apple VideoToolbox** o **x264** |
| **Audio** | AAC (128 / 160 / 192 kbps) con selección de pista de audio de OBS |
| **Privacidad** | 100% local. Tus claves jamás pasan por servidores de terceros |

---

## Sistema Profesional de Notificación de Actualizaciones

El plugin incluye un **comprobador nativo de actualizaciones (`UpdateChecker` con `Qt6::Network`)** conectado directamente a **GitHub Releases**, diseñado con reglas estrictas para transmisiones en vivo:

1. **Comprobación silenciosa al abrir OBS:** Espera 4 segundos tras iniciar OBS y consulta `https://api.github.com/repos/<tu-usuario>/<tu-repo>/releases/latest`.
2. **Regla de Oro — Jamás interrumpe un culto:** Si hay algún canal transmitiendo o conectando, **el banner de actualización se oculta automáticamente** y nunca muestra ventanas emergentes.
3. **Aviso discreto con 1 clic:** Cuando estás fuera de transmisión y existe una versión superior (comparación semántica `v0.2.0 > v0.1.0`), aparece un banner limpio arriba del Dock con:
   - **`Ver novedades`**: abre las notas del release directamente dentro de OBS.
   - **`⬇ Descargar`**: descarga automáticamente el nuevo `IglesiaObsSuite-vX.Y.Z-Windows-x64-Installer.exe`.
   - **`Omitir esta versión`** o **`✕`**: por si el líder de medios prefiere esperar hasta después del domingo.
4. **Control total:** Desde **`? Guía → Actualizaciones`** puedes activar/desactivar la comprobación automática o pulsar **`🔄 Buscar actualizaciones ahora`** en cualquier momento.
5. **Vinculación automática en GitHub Actions:** Al compilar en GitHub Actions, el workflow inyecta automáticamente `-DIGLESIA_GITHUB_REPO="${{ github.repository }}"`, así que **cuando publiques un nuevo tag (ej. `v0.2.0`), todas las PCs con el plugin recibirán la notificación automáticamente**.

---

## Flujo Diseñado para Humanos y Voluntarios

- **Asistente guiado en 3 pasos:** `1. Plataforma` → `2. Conexión (con guía de clave + botón Pegar/Mostrar)` → `3. Calidad sin tecnicismos`.
- **Tarjetas con telemetría gráfica en vivo:** Mini-gráfica de bitrate que cambia de color según estabilidad, semáforo visual y contador de tiempo en vivo.
- **Errores traducidos a español humano:** En vez de códigos crípticos como `Error -3`, muestra explicaciones claras (*"Clave de transmisión rechazada por Facebook..."*) con botones directos de **Reintentar** o **Revisar**.
- **Modo Seguro (`🔒 Seguro: ON`):** Pide confirmación (con *Cancelar* seleccionado por defecto) antes de cortar cualquier canal en vivo y bloquea *Editar/Eliminar* mientras está transmitiendo.
- **Respaldo y Plantillas JSON:** Exporta tu configuración completa para pasarla a la PC de respaldo, o exporta una *plantilla sin claves* para compartirla con seguridad.

---

## Probar la Interfaz Interactiva Ahora Mismo (sin compilar)

Abre en tu navegador el simulador 1:1 incluido en el proyecto:

```text
preview/multi-rtmp-ui-preview.html
```

Podrás probar las **9 plataformas**, la **calculadora de internet**, el **asistente en 3 pasos**, el **Modo Seguro** y el botón **`✨ Simular actualización v0.2.0`** para ver cómo aparece el aviso y desaparece en cuanto inicias transmisión.

---

## Desinstalador Limpio y Protección contra Revo Uninstaller (0% Basura)

Muchos plugins de OBS tienen un problema muy molesto: registran `C:\Program Files\obs-studio` o `C:\ProgramData\obs-studio\plugins` como su carpeta de instalación (`InstallLocation`). Cuando usas herramientas como **Revo Uninstaller**, detectan toda la carpeta de OBS como "residuos" y te borran OBS completo o tus demás plugins.

**JVERA OBS MultiSuite resuelve esto de raíz:**

1. **Carpeta de Suite 100% aislada (`C:\Program Files\JVERA OBS MultiSuite\`):** ahí viven únicamente el desinstalador (`unins000.exe`) y la documentación. El Registro de Windows **nunca** apunta a la carpeta de OBS Studio. Incluso con **Revo Uninstaller en modo agresivo**, OBS y tus demás plugins quedan **100% intocables**.
2. **Subcarpeta quirúrgica en OBS:** cada módulo se instala únicamente en su propia carpeta `C:\ProgramData\obs-studio\plugins\<id-modulo>\` — jamás mezcla archivos dentro de `C:\Program Files\obs-studio\`.
3. **Verificación automática de OBS abierto:** antes de instalar o desinstalar, comprueba que `obs64.exe` esté cerrado para evitar DLLs bloqueadas o archivos huérfanos.
4. **Cero basura real (tú decides qué pasa con tus claves):** al desinstalar te pregunta si quieres **borrar también `%APPDATA%\obs-studio\plugin_config\iglesia-multi-rtmp\`** (0 bytes de residuos) o conservar tus canales por si actualizas después.
5. **Sin registro, sin servicios ocultos y sin temporales:** el plugin solo escribe **un único archivo JSON** de configuración. Incluso el `.zip` portable incluye su propio `Desinstalar-Portable.bat`.

---

## Cómo Compilar y Publicar Releases (como `obs-multi-rtmp`)

### Opción A — Automático en GitHub Actions (Recomendado, 0 herramientas en tu PC)

1. Crea un repositorio en GitHub y sube esta carpeta (`git init`, `git add .`, `git commit`, `git push`).
2. Cada `push` compila el `.dll`, el `.zip` portable y el instalador `.exe` con casillas en la pestaña **Actions**.
3. Para publicar una nueva versión (y notificar automáticamente a quienes ya instalaron el plugin):
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
   GitHub publicará automáticamente el Release con:
   - `JVERA-OBS-MultiSuite-v0.1.0-Windows-x64-Installer.exe` *(instalador con casillas por módulo + desinstalador limpio)*
   - `JVERA-OBS-MultiSuite-v0.1.0-Windows-x64-Portable.zip` *(incluye `Desinstalar-Portable.bat`)*
   - `SHA256SUMS.txt`

### Opción B — Compilación Local en Windows x64

Requisitos: **Visual Studio 2022 (C++)**, **CMake** (`winget install Kitware.CMake`), **Qt 6.8+ (MSVC 2022 64-bit)** y opcionalmente **Inno Setup 6** (`winget install JRSoftware.InnoSetup`).

Desde **x64 Native Tools Command Prompt for VS 2022**:

```powershell
.\scripts\build-windows.ps1 -Qt6Dir "C:\Qt\6.8.3\msvc2022_64" -GithubRepo "tu-usuario/iglesia-obs-suite" -InstallToObs -BuildInstaller
```

Esto prepara el SDK de OBS 32 sin compilar OBS entero, compila `iglesia-multi-rtmp.dll`, lo instala en `C:\ProgramData\obs-studio\plugins\iglesia-multi-rtmp\` y genera el instalador `.exe` en `installer\output\`.
