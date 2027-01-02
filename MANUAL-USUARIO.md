# Manual Completo del Operador — JVERA OBS MultiSuite v1.1.1

**Desarrollado por Juan Vera — Juda Services ([https://judaservices.com](https://judaservices.com))**  
**Compatible con:** OBS Studio 30 / 31 / 32+ (Windows 10 / 11 x64)

---

## 1. Arquitectura de 3 Utilidades Independientes

**JVERA OBS MultiSuite** está diseñada de forma modular. Cada utilidad es un plugin nativo C++20/Qt6 independiente con su propia carpeta de configuración, su propio Dock en OBS y su propio ciclo de vida:

| Utilidad | Plugin en OBS | Panel (Dock) en OBS | Puerto local | Qué hace |
| :--- | :--- | :--- | :---: | :--- |
| **1. Multi-RTMP** | `iglesia-multi-rtmp.dll` | `JVERA Multi-RTMP` | — | Transmite en simultáneo a YouTube, Facebook, Twitch, Kick, TikTok (Vertical 9:16) y servidores RTMP personalizados, con reconexión automática inteligente, semáforo de salud y QR Wi-Fi nativo. |
| **2. Overlays & Biblia** | `jvera-overlays.dll` | `JVERA Overlays • Studio` | `:4480` | 180 plantillas broadcast (incl. 15 Cuentas Regresivas Pantalla Completa con logo), Biblia 100% offline (31,084 versículos + 6 formatos XML/JSON), editor offline de recorte/zoom QR de Ofrendas y control remoto Wi-Fi completo. |
| **3. Letras & Proyección** | `jvera-lyrics.dll` | `JVERA Letras • Proyección` | `:4490` | Cancionero offline con importación en lote, Setlist, Biblia compartida en Proyector, 10 fondos animados 60fps, videos loop MP4/WebM, Logo/Marca compartida, Monitor Cantantes con cronómetro, QR Wi-Fi nativo y móvil táctil. |

> **Ahorro de RAM / CPU sin desinstalar:** Tanto **Overlays (`:4480`)** como **Letras (`:4490`)** incluyen un botón **`⏹ Detener / ▶ Iniciar`** en la esquina superior derecha de su Dock en OBS. Si un día no necesitas esa utilidad, pulsa **Detener** y consumirá `0%` de red y cerrará sus conexiones sin tener que desinstalarla.

---

## 1B. Conexión Rápida a OBS en 1 Clic y Pestaña `🔗 IPs y Enlaces`

No necesitas memorizar ni escribir direcciones IP manualmente para conectar las capas en OBS:

1. **Conectar en 1 clic:** En el Dock **`JVERA Overlays • Studio`** o **`JVERA Letras • Proyección`** (pestaña **`En Vivo`**), pulsa **`➕ Escena Actual`** o **`🌐 Todas las Escenas`**.
   - El plugin crea o actualiza automáticamente la Fuente de Navegador, enciende su visibilidad (**ojito ON**), la mueve **arriba de todas tus cámaras/videos**, la ajusta a la resolución exacta del lienzo y bloquea su posición.
   - Al instante verás un **aviso verde de confirmación durante 3 segundos** sobre tu vista previa de OBS.
2. **Auto-colapso inteligente y diagnóstico en vivo:**
   - Cuando la capa está activa en tu escena actual, el *Paso 1* se compacta a una barra verde (`✓ Conectado en "<Escena>"`) con botón **`👁 Probar`** para re-verificar señal cuando quieras.
   - Si apagas accidentalmente el ojito o cambias a una escena donde falta la capa, el panel muestra un aviso ámbar con un botón 1-clic para corregirlo al instante.
3. **Ver todas las direcciones (Navegador, OBS, Tablet Wi-Fi y Smart TV):**
   - La URL local del Estudio (`http://127.0.0.1:4480/studio` o `:4490/studio`) aparece visible y copiable directamente en la pestaña **`En Vivo`**.
   - En la pestaña **`🔗 IPs y Enlaces`** encontrarás todas las direcciones organizadas por pantalla, la caja de **IP corta + PIN** (`192.168.x.x:4480 • PIN: XXXXXX`) ideal para escribir en Tablet/Smart TV, el detector automático **Multi-IP** y las indicaciones de Firewall de Windows.

---

## 2. Guía de Resoluciones (720p, 1080p, 1440p, 4K UHD y Vertical 9:16)

Tanto **JVERA Overlays** como **JVERA Letras** utilizan **renderizado vectorial independiente de resolución**. No necesitas calcular tamaños manualmente:

1. **Detección automática del lienzo OBS:** Al pulsar **`➕ Escena Actual`** o **`🌐 Todas las Escenas`** (en el Dock de OBS o desde la barra superior del Estudio de Letras), el plugin consulta directamente a OBS (`obs_get_video_info`) tu resolución base y FPS reales.
2. **Escalado vectorial nítido:**
   - **720p HD (`1280×720`):** Crea el Browser Source a `1280×720` exactos. Ahorra ~55% de GPU en equipos sencillos de iglesia.
   - **1080p Full HD (`1920×1080`):** Resolución broadcast nativa 1:1 con márgenes seguros SMPTE ST 2046-1.
   - **1440p QHD (`2560×1440`):** Renderiza fuentes, bordes y códigos QR vectoriales a 1.33× sin pixelación.
   - **4K UHD (`3840×2160`):** Renderiza tipografía y vectores a 2.0× en 4K real (sin desenfoque). *Tip: si tu GPU se acerca al 90%, puedes elegir `1080p` en el selector de resolución del Estudio de Letras para aliviar la carga.*
   - **Vertical 9:16 (`1080×1920`):** Adapta automáticamente el ancho de las letras y márgenes para TikTok, Instagram Live y YouTube Shorts sin cortar los laterales.
3. **¿Cambiaste de resolución en OBS?** Simplemente pulsa de nuevo **`🌐 Todas las Escenas`** y el plugin re-sincronizará automáticamente la fuente existente en todas tus escenas.

---

## 3. Guía Multimonitor (Operador + Proyector del Templo + Monitor Cantantes)

Para proyectar letras en una pantalla/proyector HDMI diferente a tu monitor de OBS sin que la congregación vea tus ventanas:

### Paso 1 — Configurar Windows en modo "Extender"
1. Conecta el cable HDMI/DisplayPort del proyector del templo (y opcionalmente un 3er cable para la TV de cantantes).
2. Presiona **`Win + P`** en Windows y selecciona **Extender** (nunca *Duplicar*).

### Paso 2 — Identificar cada pantalla física
1. Abre el Dock **JVERA Letras • Proyección** en OBS (o el botón **`🖥 Monitores / Wi-Fi`** en el Estudio).
2. Pulsa **`🔎 Identificar`**.
3. Durante 3 segundos aparecerá un letrero gigante **`MONITOR 1`**, **`MONITOR 2`**, **`MONITOR 3`** con su resolución real en el centro de cada pantalla física.

### Paso 3 — Proyectar en 1 clic (2 modos disponibles)
- **Modo 1 — Proyector Nativo OBS GPU (Recomendado):**
  - Elige el monitor del proyector en la lista y pulsa **`🖥 Proyectar Aquí`** (o **`🖥 Proyectar (OBS GPU)`** en el Estudio).
  - OBS abre un proyector nativo acelerado por GPU Direct3D11 a pantalla completa sin barras de navegador, a la resolución exacta de ese monitor (`720p / 1080p / 4K`), sin ensuciar las escenas de tu transmisión.
  - **Para cerrarlo:** haz clic sobre el proyector y presiona **`Esc`**.
- **Modo 2 — Navegador en Pantalla Completa:**
  - Disponible en el Estudio dentro de **`🖥 Monitores / Wi-Fi`** → botón **`🌐 Navegador`**. Abre una ventana independiente limpia directo en las coordenadas del monitor seleccionado.

---

## 4. JVERA Letras & Proyección Pro (Puerto `4490`)

### Triple Salida Sincronizada
- **`/stream`** (OBS transparente): 10 presets broadcast (`0% backdrop-filter`, 60fps nativos), posición, colores, opacidad y etiqueta de canción.
- **`/stage`** (Proyector del Templo):
  - **10 Fondos Animados 60fps 100% offline** (*Polvo de Gloria, Aurora Adoración, Rayos Celestiales, Cielo Estrellado, Fuego y Brasas, Ondas de Gracia, Nebulosa Púrpura, Bokeh Dorado, Bruma Esmeralda, Pulso Minimalista*).
  - **Fondos propios:** sube imágenes (`PNG/JPG/WebP`) y **videos en loop (`MP4/WebM`, máx. 60 MB, guardados en tu disco duro)** desde la pestaña `🎬 Fondos` o el inspector `🖥 Proyector`.
  - **Logo de Iglesia (`L`):** sube tu logotipo y configura un texto de bienvenida para pausas o inicio de culto.
  - **Avisos Urgentes (`📢 Avisos`):** proyecta mensajes sobre la pantalla (placas de vehículos, escuela dominical) con auto-ocultado en 15/30/60s sin interrumpir la alabanza.
  - **Texto Rápido (`⚡ Texto Rápido`):** proyecta al instante un versículo, título o anuncio sin crear una canción.
- **`/confidence`** (Monitor de Cantantes / Escenario):
  - Letra actual gigante + siguiente estrofa + **próxima canción del Setlist** al llegar al final.
  - **Mensajes privados de dirección** (ej. *"REPETIR CORO"*, *"ENTRA PASTOR"*, *"QUEDAN 2 MIN"*).
  - **Cronómetro regresivo sincronizado** (cambia a amarillo `< 2 min` y rojo pulsante `< 30 s`).

### Atajos de Teclado en el Estudio de Letras
| Tecla | Acción |
| :---: | :--- |
| `← / →` o `↑ / ↓` | Estrofa anterior / siguiente |
| `Espacio` o `Enter` | Poner EN AIRE / Quitar letras |
| `1` a `9` | Saltar directo a la estrofa #1..#9 |
| `PgUp / PgDn` | Canción anterior / siguiente del Setlist |
| `C` | Solo Fondo (oculta texto manteniendo el fondo) |
| `L` | Mostrar / ocultar pantalla de Logo |
| `B` | Negro instantáneo (Blackout) |

---

## 5. JVERA Overlays & Biblia Studio (Puerto `4480`)

- **180 plantillas oficiales inmutables** (30 diseños por cada uno de los 6 servicios: Lower Third, Versículos, Cuenta Regresiva, Cintillo/Ticker, Mosca EN VIVO + Reloj y Ofrendas/QR) + guarda ilimitadas **Plantillas Propias**.
- **Biblia 100% Offline:** incluye Reina-Valera 1909 completa (66 libros, 31,084 versículos) con búsqueda pre-indexada instantánea (`jn3:16`, `1co13:4-7`, selección múltiple con `Shift/Ctrl+Clic`) e importador de 6 formatos (OpenSong XML, Zefania XML, USFX, OSIS, Beblia, JSON/.fsb, CSV).
- **Control Deck Wi-Fi (`/deck`):** panel táctil para celular o tablet que permite cambiar escenas de OBS, silenciar micrófonos y disparar overlays.

---

## 6. JVERA Multi-RTMP (Multi-Transmisión)

### Emitir desde el panel

1. Abre **Paneles → JVERA Multi-RTMP → Nuevo canal**. Si es tu primer canal, pulsa **Agregar mi primer canal**.
2. Elige la plataforma o **RTMP personalizado**. Pega el servidor en el campo URL, por ejemplo `rtmps://servidor.example/live`, y la clave en su campo separado. Puedes omitirla solo si el servidor personalizado lo permite. Activa usuario y contraseña únicamente si el proveedor los requiere.
3. Deja **Automático** para usar la resolución de salida de OBS y la pista 1. Guarda y pulsa **Iniciar canal**. Con varios destinos, **Iniciar todos** intenta conectar todos los canales inactivos, incluidos los que fallaron. OBS debe estar abierto. Puedes dejar vacía la clave de su transmisión principal.
4. Espera **EN VIVO** y comprueba la previsualización del proveedor. Algunas plataformas requieren publicar el evento desde su propio panel. Si un canal falla, revisa su tarjeta. Un problema de conexión puede deberse al servidor o la red. Un rechazo de publicación puede indicar una clave caducada, un evento sin habilitar o una sesión ya abierta.
5. Pulsa **Detener** en la tarjeta o **Detener todos** en el panel. Confirma si está activo el modo seguro. Espera a que aparezca **Listo**. Reserva **Forzar corte** para una parada bloqueada. Comprueba el cierre del evento en la plataforma.

### Sincronización opcional

Los canales nuevos funcionan en modo manual. Las preferencias existentes se conservan. Para que un destino acompañe a la emisión principal, activa la sincronización en el panel y en el canal. Al iniciar la transmisión principal desde OBS necesitarás la configuración de su propio destino. Los canales automáticos en calidad **Automático** comparten sus codificadores. Al detener la emisión principal solo se cierran los canales que inició OBS. Los iniciados manualmente siguen emitiendo hasta que los detengas en Multi-RTMP.

### Seguir al predicador en vertical

En **Nuevo canal** o **Editar**, ve a **Calidad → Orientación**. Usa **Horizontal** para enviar el programa completo y **Vertical 9:16** para compartir un único recorte entre todos los destinos verticales. Cada destino vertical conserva su resolución (720 × 1280 o 1080 × 1920), bitrate y pista de audio. Los canales guardados en vertical se agrupan automáticamente.

Mueve **Vertical 9:16** en el panel Multi-RTMP o arrastra el marco en el monitor Wi-Fi. **Centrar** devuelve el encuadre al medio. El recorte incluye los gráficos del programa. Los destinos horizontales conservan el plano completo. Detener un canal vertical deja los demás en su posición.

### Monitor Wi-Fi### Monitor Wi-Fi desde el móvil, la tablet o el PC

1. Guarda al menos un canal vertical y abre **Multi-RTMP → Monitor Wi-Fi**. No hace falta emitir para ensayar.
2. Elige la dirección IPv4 de la red privada que comparte el PC con tu dispositivo. Si solo vas a trabajar en el ordenador, elige **Solo este PC**. Pulsa **Activar monitor**.
3. En el navegador del móvil escribe la dirección completa que muestra OBS, incluido el puerto `4500`. También puedes pulsar **Abrir monitor y QR en este PC** y usar el icono QR de la cabecera. Escanea el código e introduce el PIN de seis cifras de OBS. El QR contiene solo la dirección.
4. La cabecera muestra los destinos verticales. Toca al predicador en **Programa**, arrastra el marco o usa la barra. **Recorte** muestra una simulación local del área enviada. Las flechas ajustan un punto y **Centrar** vuelve al 50 %. Con el teclado puedes usar Mayús + flecha para avanzar cinco puntos.
5. Para ceder el control a otro operador, deja de mover el canal durante algo más de un segundo. Si se corta el Wi-Fi, el canal mantiene su posición. Puedes seguir manejándolo desde el control compartido de OBS. Cuando vuelva la conexión, el monitor se sincroniza de nuevo.
6. Para salir de un dispositivo, pulsa **Salir** en su navegador. Las sesiones de los demás operadores siguen activas.
7. Si cambia el equipo de operadores, pulsa **Renovar PIN y desconectar a todos** en OBS. El monitor mantiene su dirección, invalida las sesiones anteriores y muestra un nuevo PIN. Los navegadores conectados vuelven a la pantalla de acceso. Los dispositivos sin conexión deberán autenticarse al volver. El encuadre y las emisiones continúan.
8. Al terminar pulsa **Desactivar monitor** en OBS. Esto cierra las sesiones y libera la captura. Cerrar el diálogo por sí solo deja el servidor encendido.

El monitor funciona sin internet y muestra el programa sin audio en una vista ligera de hasta 960 × 720, con una frecuencia objetivo de unos 12 fps. La salida RTMP mantiene la resolución y frecuencia que hayas configurado. Verifica la recepción y el audio en la plataforma. El acceso remoto no permite iniciar o detener canales ni consultar claves.

**Red de confianza.** El monitor usa HTTP local sin cifrado. Evita redes públicas y no expongas el puerto a internet. Si no abre, comprueba la IP elegida, que el punto de acceso permita la comunicación entre dispositivos y que el cortafuegos permita OBS en tu red privada. Si OBS impide modificar los ajustes de vídeo, desactiva antes el monitor y detén las salidas activas.

Si quitas el último destino vertical, el monitor oculta los controles hasta que configures otro. **Sin datos** indica que el navegador no puede confirmar el estado de la emisión. Compruébalo en OBS antes de actuar. Los FPS del monitor cuentan las imágenes nuevas recibidas en el navegador.

### Restaurar canales

Detén los canales y espera a que finalice el cierre. En el menú de respaldos selecciona el archivo JSON exportado por Multi-RTMP. El módulo rechaza archivos de otros módulos, entradas sin plataforma ni servidor y listas vacías que borrarían canales existentes. Al aplicar un respaldo se cierra el monitor Wi-Fi. Actívalo de nuevo y comparte el nuevo PIN con los operadores.

### Bitrates recomendados por plataforma
| Plataforma | Resolución / FPS | Bitrate Video | Audio | Clave / Notas |
| :--- | :---: | :---: | :---: | :--- |
| **YouTube Live** | 1080p @ 60fps | 6,000 – 9,000 kbps | 160 kbps | Keyframe `2s`. |
| **Facebook Live** | 1080p @ 30/60fps | 4,000 – 6,000 kbps | 128 kbps | Máx. 6,000 kbps en muchos perfiles. |
| **Twitch** | 1080p @ 60fps | 6,000 kbps | 160 kbps | Keyframe `2s`, perfil CBR. |
| **Kick** | 1080p @ 60fps | 6,000 – 8,000 kbps | 160 kbps | RTMPS nativo. |
| **TikTok / Instagram (Vertical)** | 1080×1920 @ 30fps | 3,500 – 5,000 kbps | 128 kbps | Usa resolución Vertical 9:16 en el asistente. |

> Cada canal iniciado manualmente utiliza su propio codificador y ancho de banda. Si el equipo se sobrecarga, reduce la resolución o el número de canales simultáneos.

---

## 7. Seguridad Wi-Fi, Actualizaciones Seguras y Desinstalación Selectiva

- **Control Wi-Fi con PIN:** por defecto los servidores escuchan solo en `127.0.0.1` (este PC). Al activar Wi-Fi en el Dock, se exige un PIN de 6 dígitos con bloqueo automático por IP tras 8 intentos fallidos (`429`).
- **Actualizaciones sin pérdida de datos:** tus archivos se guardan en `%APPDATA%\obs-studio\plugin_config\` (separados de los binarios en `C:\ProgramData\obs-studio\plugins\`). Antes de que una versión nueva modifique tus configuraciones, crea automáticamente una copia inmutable en la carpeta `snapshots/`.
- **Desinstalación selectiva:** desde *Configuración de Windows → Aplicaciones* (o el acceso directo en el Menú Inicio), puedes desinstalar **solo los módulos que elijas** y decidir si conservar (por defecto) o borrar tus configuraciones personales.

---

## 8. Solución Rápida de Problemas

1. **No se ven las letras u overlays en OBS:** revisa el indicador superior del Dock; si aparece en ámbar (*"ojito apagado"* o *"falta en esta escena"*), pulsa el botón verde de reparación 1-clic y luego **`👁 Probar`** para confirmar con el pulso verde de 3 segundos en la vista previa de OBS.
2. **El proyector muestra mi OBS en lugar de las letras:** presiona **`Win + P`** → elige **Extender** y luego abre el Proyector desde el Monitor 2.
3. **Mi tablet no conecta al Wi-Fi:** confirma que el PC y la tablet estén en la misma red Wi-Fi (perfil *Red Privada*) y permite los puertos TCP `4480` (Overlays) y `4490` (Letras) en el Firewall de Windows.
4. **Soporte y desarrollo a medida:** visita **[https://judaservices.com](https://judaservices.com)** — Juan Vera · Juda Services.
