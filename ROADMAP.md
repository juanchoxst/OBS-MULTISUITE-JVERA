# Arquitectura y Roadmap — JVERA OBS MultiSuite

> Desarrollado por **Juan Vera — Juda Services** ([https://judaservices.com](https://judaservices.com))  
> Licencia de código fuente: **GNU GPL-3.0-or-later** ([`LICENSE`](LICENSE))

**JVERA OBS MultiSuite v1.0.0** sigue un diseño modular estricto basado en **SRP (Principio de Responsabilidad Única)**: **1 núcleo compartido (`core/`) + 3 plugins nativos C++20/Qt6 100% independientes**, instalables, actualizables y desinstalables por separado.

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
│       └── suite-backup.hpp      # Respaldo total unificado cifrado AES-256-GCM (.jverabackup)
├── modules/
│   ├── multi-rtmp/               # Utilidad 1: JVERA Multi-RTMP (iglesia-multi-rtmp.dll)
│   ├── overlays/                 # Utilidad 2: JVERA Overlays & Biblia Studio (jvera-overlays.dll :4480)
│   └── lyrics/                   # Utilidad 3: JVERA Letras & Proyección (jvera-lyrics.dll :4490)
├── installer/                    # Instalador por componente + Desinstalador gráfico selectivo
├── tests/                        # Pruebas nativas C++ (CTest) + suite de regresión JS/UX/Seguridad
└── .github/                      # CI/CD Windows x64, Releases automáticos y plantillas de Issues
```

## Garantías de Ingeniería (v1.0.0)

- **Aislamiento de RAM y puertos:** Overlays (`:4480`) y Letras (`:4490`) disponen cada uno de su propio botón **`⏹ Detener / ▶ Iniciar servidor`** en su Dock nativo de OBS.
- **Actualizaciones 100% no destructivas:** cada módulo guarda automáticamente un snapshot en `snapshots/pre-vX.Y.Z-*.json` antes de migrar datos, y `[InstallDelete]` en el instalador opera estrictamente por componente seleccionado.
- **Desinstalación selectiva real:** ventana gráfica para desinstalar uno, varios o todos los módulos, conservando por defecto tus configuraciones personales (canales RTMP, plantillas propias, Biblias y cancionero).
- **Verificación automatizada continua:** cada compilación valida 38 pruebas C++ de seguridad/criptografía (`jvera-core-security-tests`) y 30 suites de regresión Web/Biblia/Anti-XSS/UX (`tests/verify-suite.mjs`).

## Hoja de Ruta (Futuras Versiones)

- **v1.1.x:** Firma digital de binarios Windows (Code Signing), código QR imprimible dentro de la pestaña `🔗 IPs y Enlaces` para escaneo instantáneo desde tablet/celular y soporte inicial para macOS/Linux.
- **v1.2.x:** Exportación/importación de paquetes de cancionero con fondos incluidos, sincronización opcional de Setlist entre equipos de iglesia y nuevos packs temáticos de plantillas broadcast.
