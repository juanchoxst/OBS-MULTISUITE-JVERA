# JVERA OBS MultiSuite (Iglesia OBS Suite)

**Suite modular de plugins nativos en C++20/Qt6 para OBS Studio (30 / 31 / 32+)** creada especialmente para **iglesias, ministerios y equipos de voluntarios**.  
Cero publicidad, cero suscripciones, 100% local/offline, interfaz en espanol humano y un instalador modular seguro con **Revo Uninstaller** (0 archivos ni reglas residuales).

### Descarga rapida (Windows 10/11 64-bit)

👉 **[Descargar ultima version (Instalador `.exe` y Portable `.zip`)](https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases/latest)**

1. Cierra OBS Studio.
2. Ejecuta `JVERA-OBS-MultiSuite-vX.Y.Z-Windows-x64-Installer.exe` y elige que modulos instalar.
3. Abre OBS Studio → **Paneles (Docks) → `IglesiaStream • Multi-RTMP`** y **`JVERA Overlays • Studio`**.

---

## Modulos de la Suite (Arquitectura Modular)

| Modulo | Estado | Que resuelve en tu iglesia |
| :--- | :---: | :--- |
| **`IglesiaStream Multi-RTMP`** | **Disponible (v0.2.2)** | Multi-transmision visual a 9 plataformas + RTMP/RTMPS propio, validacion automatica de codec (AV1/HEVC vs H.264), escalado GPU bicubico, reintento sincronizado con OBS y guardado atomico con respaldo `.bak`. |
| **`JVERA Overlays Studio`** | **Disponible (v0.2.2)** | Motor de graficos broadcast **100% offline** con **180 plantillas oficiales protegidas + Mis Plantillas propias**, **Modo Culto** para pantallas pequenas, **doble clic directo al aire**, **Buscador Biblico Rapido** (3 columnas, `Enter`/`Ant-Sig` al instante), **Gestor/Instalador de Biblias** (6 formatos locales + 5 Biblias abiertas en 1 clic), Auto-Fit en versiculos largos, **Atajos OBS**, **Stream Deck/Companion** y **PIN Wi-Fi**. |
| `Encuadres y Zooms (PTZ Virtual)` | Proximo (v0.3) | Presets suaves de camara (*Plano General, Pulpito, Banda*) con movimiento *ease-in-out* sobre camara fija. |
| `Pack de Transiciones Limpias` | Proximo (v0.4) | Transiciones sobrias aceleradas por GPU disenadas para cultos y predicaciones. |

---

## Modulo 2: `JVERA Overlays Studio` (Arquitectura Broadcast v0.2.2)

Disenado con rigor de produccion en vivo para operar **100% offline**: cero anuncios, cero suscripciones, cero llamadas externas en directo y 0% lag de GPU en OBS CEF.

### Plantillas Oficiales Protegidas (180) vs. Mis Plantillas Propias
* **180 Plantillas Oficiales blindadas (`🛡 Oficiales`):** 30 estilos × 6 servicios bajo normas **SMPTE ST 2046-1 / EBU R95**, 100% de solo lectura (nunca se sobrescriben ni pierden; incluye boton `↺ Fabrica` y centrado matematico exacto `⫯ Centrar H`).
* **Seccion independiente `⭐ Mis Plantillas`:** guarda tus propios disenos completos (layout, colores, fuente, posicion y animacion), renombralos, actualizalos o exportalos en un paquete `.json` separado.
* **Flujo unificado de doble clic:** **1 clic** selecciona/previsualiza; **doble clic** en cualquier plantilla, versiculo o item de escaleta lo proyecta **EN AIRE al instante**.
* **Candado de diseno (`🔒`):** protege cualquier overlay de la escaleta para que los voluntarios cambien textos/versiculos y disparen en vivo sin mover ni alterar el diseno por error.

### Buscador Biblico Rapido de 3 Columnas + Instalador de Biblias
* **Modo Culto (`🔴`) + Lienzo Compacto:** oculta el editor CSS derecho en 1 clic para operar comodamente en laptops 1366×768 o tablets.
* **3 columnas rapidas (`F7` / `Ctrl+B`):** **Libros (AT/NT) | Capitulos | Lista completa de versiculos**, con busqueda ultrarrapida (`jn3:16`, `1co13:4-7`, `sal 23` o palabras clave), **doble clic / `Enter` directo al aire**, avance `↓`/`↑` sin ir a botones, seleccion multiple (`Shift+Clic`), **Cola de Predica**, cambio de traduccion al vuelo y **Auto-Fit tipografico** para que versiculos largos nunca se corten en 1080p.
* **Gestor e Instalador de Biblias (`📖 Biblias`):** incluye **RV1909 (CC0)** offline de fabrica, instalacion en **1 clic** de Biblias con licencia abierta (**VBL**, **BES**, **PDT**, **KJV**, **WEB** — quedan 100% offline tras descargar) e importador local de **6 formatos estandar** (`Zefania XML`, `OpenSong XML`, `OSIS XML`, `USFX XML`, `Beblia XML`, `JSON / .fsb` y `CSV`).

### 180 Plantillas Broadcast Reales (30 Estilos × 6 Servicios — SMPTE ST 2046-1 / EBU R95)

| Servicio | Plantillas | Geometrias y capacidades incluidas |
| :--- | :---: | :--- |
| **Lower Third (Predicador / Tema)** | **30 estilos** | **12 geometrias reales** (Catedral, Doble Cinta, Noticias Split, Insignia/Logo, Etiqueta Dividida, Encuadre Cine, Editorial Serif, Diagonal Juvenil, Capsula y mas). |
| **Versiculos / Citas Biblicas** | **30 estilos** | **10 geometrias reales** + **Buscador Biblico 100% Offline** (`Reina-Valera 1909` CC0 1.0 Dominio Publico, 66 libros / 31,084 versiculos), navegacion **Anterior / Siguiente versiculo** e importador local de **OpenSong XML / Zefania XML / JSON**. |
| **Cuenta Regresiva (Pre-Culto)** | **30 estilos** | **10 geometrias reales** (Flip MIN/SEG, Anillo SVG, Barra Pre-Culto, Esquina Discreta, LED Digital, Doble Bloque) con actualizacion en vivo sin parpadeos. |
| **Cintillo / Ticker de Anuncios** | **30 estilos** | **8 geometrias reales** en Zona Segura Title Safe (`y <= 88%`), con motor de diffing por item que **jamas reinicia el desplazamiento** al activar otros overlays. |
| **Logo / Mosca EN VIVO + Reloj** | **30 estilos** | **9 geometrias reales** (3 celdas TV, doble capsula, emblema con logo, insignia vertical, marco cine) con reloj real y punto pulsante. |
| **Ofrendas / QR / Redes** | **30 estilos** | **9 geometrias reales** (QR izquierda/derecha, bicolor dividida, cabecera banda, banner inferior 3 columnas, tarjeta vertical, barra minimal de redes). |

### Ingenieria de Produccion en Vivo (Sin Sorpresas en Culto)
* **6 Fuentes Broadcast SIL OFL empaquetadas 100% offline:** `Inter`, `Montserrat`, `Playfair Display`, `Oswald`, `Outfit` y `JetBrains Mono` (195 KB totales, cero fallbacks a Arial/Times New Roman) + importacion de `.ttf`/`.otf`/`.woff2` propios.
* **6 Materiales Broadcast sin `backdrop-filter`:** `Satinado Broadcast`, `Mate Estudio`, `Acrilico Texturizado (Frosted)`, `Borde Luminoso`, `Solido TV` y `Contorno Minimal` — maximo contraste y 60 fps reales en OBS CEF.
* **Animaciones coreografiadas multi-capa:** entrada escalonada por elementos internos (ancla → etiqueta → titulo → subtitulo) y salida 35% mas rapida.
* **Modo Borrador Seguro (Preview → Program):** si editas un grafico que ya esta **EN AIRE**, los cambios se quedan en borrador local sin filtrar letras a YouTube hasta que pulses **`🔄 Actualizar en Aire`**.
* **Exclusividad automatica por canal + Temporizadores autoritativos en C++:** activar un nuevo Lower Third o Versiculo oculta automaticamente el anterior; el auto-ocultar corre en el servidor C++ (inmune a cambios de escena).
* **Deshacer / Rehacer (`Ctrl+Z` / `Ctrl+Y`)** de 40 pasos y **Guias SMPTE (Action Safe 93% + Title Safe 90%) + Zona Movil YouTube**.
* **Seguridad local por defecto + PIN Wi-Fi de 6 digitos:** escucha unicamente en `127.0.0.1` hasta que actives Wi-Fi desde el Dock; toda conexion de red local exige PIN (`?pin=` o `X-Jvera-Pin`). El instalador ofrece una casilla opcional para crear (y eliminar al desinstalar) la regla de Firewall TCP 4480 solo en red privada.
* **Atajos Globales Nativos de OBS + API Stream Deck / Bitfocus Companion:** asigna teclas en *OBS → Ajustes → Atajos → JVERA Overlays* o dispara botones HTTP (`/api/slot/1/toggle`, `/api/trigger/<id>/on|off|toggle`, `/api/clear`).

---

## Modulo 1: `IglesiaStream Multi-RTMP` — Plataformas Soportadas

Compatible con **cualquier servidor RTMP o RTMPS estandar**, e incluye **9 plataformas preconfiguradas** con guia en espanol y calculadora automatica de internet dentro de OBS (`? Guia`):

| Plataforma | Protocolo | Resolucion / FPS ideal | Bitrate recomendado | Tipo de clave | Ideal para |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **YouTube Live** | RTMP / RTMPS | 1080p @ 30/60 fps (hasta 4K) | 4.5 – 6.8 Mbps | **Clave permanente** | Canal principal del culto y archivo automatico. |
| **Facebook Live** | **RTMPS (Cifrado)** | 720p @ 60 fps o 1080p @ 30 fps | 3.0 – 4.5 Mbps | **Clave permanente** *(opcional)* | Pagina oficial de la iglesia. |
| **Instagram Live** | **RTMPS (Cifrado)** | 720p @ 30 fps | 2.5 – 3.5 Mbps | *Cambia en cada vivo* | Jovenes y visitantes (Instagram Live Producer). |
| **TikTok Live** | RTMP / RTMPS | 720p / 1080p @ 30 fps | 3.0 – 4.0 Mbps | *Cambia en cada vivo* | Alcance abierto (URL regional + clave). |
| **Twitch** | RTMP | 1080p @ 30/60 fps | 4.5 – 6.0 Mbps | **Clave permanente** | Conferencias y baja latencia. |
| **Vimeo Live** | **RTMPS (Cifrado)** | 1080p @ 30/60 fps | 4.0 – 6.0 Mbps | **Clave permanente** *(recurrente)* | Incrustar culto en web de iglesia sin anuncios. |
| **Kick** | **RTMPS (Cifrado)** | 1080p @ 60 fps | 4.5 – 8.0 Mbps | **Clave permanente** | Alta calidad con bitrate amplio. |
| **Restream / Castr** | RTMP / RTMPS | 1080p @ 30/60 fps | 4.0 – 6.0 Mbps | **Clave permanente** | Puente en la nube si hay poca subida. |
| **Web Iglesia / RTMP Propio** | RTMP / RTMPS + Auth | 720p / 1080p | 2.5 – 8.0 Mbps | Segun proveedor | **BoxCast, Resi, Mux, Owncast, Nginx-RTMP**. |

### Robustez en Directo y Actualizaciones Seguras
* **Guardado atomico con recuperacion `.bak`:** inmunidad frente a cortes de luz en ambos modulos (`QSaveFile`).
* **Verificacion pre-vuelo de codec en modo *Misma calidad que OBS*:** advierte en espanol claro si tu emision principal usa AV1/HEVC hacia plataformas que solo aceptan H.264 (Facebook, Instagram, TikTok, Twitch, Kick).
* **Notificador de actualizaciones seguro:** consulta **GitHub Releases** en segundo plano y **jamas muestra avisos ni ventanas durante una transmision en vivo**.

---

## Actualizacion Limpia (Sin Basura) y Desinstalacion Segura con Revo Uninstaller

### ¿Como actualizar cuando ya tienes una version anterior?
1. **No necesitas desinstalar antes:** ambos modulos (`IglesiaStream Multi-RTMP` y `JVERA Overlays Studio`) te avisan discretamente cuando hay una nueva version en GitHub Releases (nunca interrumpen durante un culto en vivo).
2. Cierra OBS Studio y ejecuta el nuevo instalador `JVERA-OBS-MultiSuite-vX.Y.Z-Windows-x64-Installer.exe` encima.
3. El instalador detecta automaticamente tu version previa, **limpia los archivos obsoletos del programa** (0% archivos zombis, sin entradas duplicadas en Windows) y **conserva al 100%** tus canales RTMP, claves, Marca Iglesia, `⭐ Mis Plantillas`, logos/QR, fuentes importadas y todas tus Biblias instaladas.

### Desinstalacion 0% Residuos (Segura con Revo Uninstaller)
1. **Carpeta de Suite 100% aislada (`C:\Program Files\JVERA OBS MultiSuite\`):** el Registro de Windows **nunca** apunta a OBS Studio. Incluso con **Revo Uninstaller en modo agresivo**, OBS y tus demas plugins quedan **100% intocables**.
2. **Subcarpetas quirurgicas:** cada modulo instala unicamente su propia subcarpeta en `C:\ProgramData\obs-studio\plugins\` (`iglesia-multi-rtmp` y `jvera-overlays`).
3. **Verificacion de OBS cerrado + 0 residuos reales:** al desinstalar elimina tambien la regla de Firewall (si se marco) y pregunta si quieres borrar tus configuraciones de `%APPDATA%\obs-studio\plugin_config\` para dejar 0 bytes residuales. El `.zip` portable incluye `Desinstalar-Portable.bat`.

---

## Desarrollado por Juan Vera — Juda Services

Proyecto creado y mantenido por **Juan Vera**, desarrollador y fundador de **[Juda Services](https://judaservices.com)**.

* 🌐 **Web oficial & Servicios:** [https://judaservices.com](https://judaservices.com) — *Desarrollo de software a medida, plugins nativos para OBS Studio, aplicaciones web, automatizaciones e IA, SEO tecnico y produccion audiovisual en directo.*
* 💻 **GitHub:** [https://github.com/juanchoxst/OBS-MULTISUITE-JVERA](https://github.com/juanchoxst/OBS-MULTISUITE-JVERA)
