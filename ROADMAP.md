# Arquitectura y Roadmap — JVERA OBS MultiSuite

> Desarrollado por **Juan Vera — Juda Services** ([https://judaservices.com](https://judaservices.com))  
> Licencia de código fuente: **GNU GPL-3.0-or-later** ([`LICENSE`](LICENSE))

**JVERA OBS MultiSuite v1.1.1** sigue un diseño modular estricto basado en **SRP (Principio de Responsabilidad Única)**: **1 núcleo compartido (`core/`) + 3 plugins nativos C++20/Qt6 100% independientes**, instalables, actualizables y desinstalables por separado.

```text
OBS MULTISUITE JVERA/
├── core/                         # Núcleo compartido header-only C++20/Qt6 (jvera::core)
│   └── include/jvera/core/
│       ├── brand.hpp             # Logo oficial JV HiDPI unificado
│       ├── suite-meta.hpp        # Metadatos y paleta broadcast Obsidian
│       ├── atomic-json.hpp       # Escritura atómica QSaveFile + recuperación .bak
│       ├── config-migration.hpp  # Snapshots automáticos pre-actualización (snapshots/)
│       ├── display-manager.hpp   # Detección de lienzo OBS, monitores físicos e identificación HDMI
│       ├── http-security.hpp     # Límite 16 KB headers, PIN tiempo constante, Rate-Limit IP,
│       │                         # sesiones HttpOnly, anti-DNS-rebinding (Host) y magic-bytes
│       ├── obs-scene-helper.hpp  # Inspección por escena/ojito + attach 1-clic con orden superior
│       ├── qr-code.hpp           # Generador QR nativo ISO/IEC 18004 (Wi-Fi en los 3 Docks sin navegador)
│       ├── shared-brand.hpp      # Marca compartida offline (logo, iglesia y colores entre Overlays y Letras)
│       ├── suite-backup.hpp      # Respaldo total unificado cifrado AES-256-GCM (.jverabackup)
│       ├── suite-backup-ui.hpp   # Diálogo nativo Qt6 de respaldo/restauración 1-clic en los 3 Docks
│       └── suite-meta.hpp        # Metadatos y paleta broadcast Obsidian
├── modules/
│   ├── multi-rtmp/               # Utilidad 1: JVERA Multi-RTMP (iglesia-multi-rtmp.dll)
│   ├── overlays/                 # Utilidad 2: JVERA Overlays & Biblia Studio (jvera-overlays.dll :4480)
│   └── lyrics/                   # Utilidad 3: JVERA Letras & Proyección (jvera-lyrics.dll :4490)
├── installer/                    # Instalador por componente + Desinstalador gráfico selectivo
├── tests/                        # Pruebas nativas C++ (CTest) + suite de regresión JS/UX/Seguridad
└── .github/                      # CI/CD Windows x64, Releases automáticos y plantillas de Issues
```

## Garantías de Ingeniería (v1.1.x)

- **Aislamiento de RAM y puertos:** Overlays (`:4480`) y Letras (`:4490`) disponen cada uno de su propio botón **`⏹ Detener / ▶ Iniciar servidor`** en su Dock nativo de OBS.
- **Actualizaciones 100% no destructivas y avisador silencioso:** los 3 módulos comprueban GitHub Releases sin mostrar avisos mientras transmites en vivo, guardan snapshots en `snapshots/pre-vX.Y.Z-*.json` antes de migrar datos, y `[InstallDelete]` opera estrictamente por componente seleccionado.
- **Desinstalación selectiva real:** ventana gráfica para desinstalar uno, varios o todos los módulos, conservando por defecto tus configuraciones personales (canales RTMP, plantillas propias, Biblias y cancionero).
- **Verificación automatizada continua:** cada compilación valida pruebas C++ nativas de seguridad/criptografía/QR (`jvera-core-security-tests`) y 42 suites de regresión Web/Biblia/Letras/Anti-XSS/UX (`tests/verify-suite.mjs`).

## Hoja de Ruta (Próximas Versiones)

- **v1.2.x:** Modo Voluntario (candado anti-accidentes), paletas orgánicas y preset Letterbox 2.35:1, acordes con transposición en Monitor de Confianza, vista de solo lectura por QR para congregación y salida Vertical 9:16 dedicada en Overlays.
- **v1.3.x:** Firma digital de binarios Windows (Code Signing), sincronización opcional de Setlist entre equipos de iglesia y soporte inicial para macOS/Linux.
