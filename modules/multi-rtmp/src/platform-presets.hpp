#pragma once

#include <QColor>
#include <QList>
#include <QString>

namespace iglesia {

struct PlatformPreset {
    QString id;
    QString name;
    QString shortTag;
    QString category;            // "Social", "Video / Iglesia", "Multistream", "Personalizado"
    QString subtitle;
    QString defaultServerUrl;
    QString protocolLabel;       // "RTMP", "RTMPS (Cifrado)"
    QString recommendedResFps;   // Ej: "1080p @ 30/60 fps"
    QString bitrateRangeLabel;   // Ej: "4.5 - 6.0 Mbps"
    QString keyTypeLabel;        // "Clave permanente" o "Clave nueva en cada vivo"
    bool keyIsReusable = true;
    QString colorHex;
    QString accentHex;
    int recommendedBitrateKbps = 4500;
    bool serverEditableByDefault = false;
    QString keyHelpSteps;
    QString tipBanner;
};

inline QList<PlatformPreset> getPlatformPresets()
{
    return {
        {
            QStringLiteral("youtube"),
            QStringLiteral("YouTube Live"),
            QStringLiteral("YT"),
            QStringLiteral("Social"),
            QStringLiteral("Cultos en HD/4K con archivo automatico"),
            QStringLiteral("rtmp://a.rtmp.youtube.com/live2"),
            QStringLiteral("RTMP / RTMPS"),
            QStringLiteral("1080p @ 30/60 fps (hasta 4K)"),
            QStringLiteral("4.5 - 6.8 Mbps"),
            QStringLiteral("Clave permanente"),
            true,
            QStringLiteral("#FF1E42"),
            QStringLiteral("#FF5C77"),
            4500,
            false,
            QStringLiteral(
                "1. Entra a studio.youtube.com con la cuenta de tu iglesia.\n"
                "2. Pulsa 'Crear' (arriba a la derecha) -> 'Emitir en directo'.\n"
                "3. En 'Configuracion de la emision', copia la 'Clave de emision' y pegala aqui.\n"
                "   (Tip: Puedes crear una clave reutilizable para todos los domingos)."
            ),
            QStringLiteral("Ideal como canal principal de la iglesia. Acepta 1080p60 sin limite de duracion y guarda la predica automaticamente. Recomendado: 'Igual que OBS'.")
        },
        {
            QStringLiteral("facebook"),
            QStringLiteral("Facebook Live"),
            QStringLiteral("FB"),
            QStringLiteral("Social"),
            QStringLiteral("Pagina de la iglesia en vivo (RTMPS seguro)"),
            QStringLiteral("rtmps://live-api-s.facebook.com:443/rtmp/"),
            QStringLiteral("RTMPS (Cifrado)"),
            QStringLiteral("720p @ 60 fps o 1080p @ 30 fps"),
            QStringLiteral("3.0 - 4.5 Mbps"),
            QStringLiteral("Clave permanente (opcional)"),
            true,
            QStringLiteral("#1877F2"),
            QStringLiteral("#5AA2FF"),
            4000,
            false,
            QStringLiteral(
                "1. Abre facebook.com/live/producer desde la pagina de tu iglesia.\n"
                "2. Selecciona 'Software de streaming'.\n"
                "3. Activa 'Clave de stream permanente' para no cambiarla cada semana y copiala aqui."
            ),
            QStringLiteral("Facebook exige RTMPS cifrado (ya preconfigurado). Para mayor estabilidad en paginas de iglesia usa 3.0 a 4.5 Mbps (720p o 1080p30).")
        },
        {
            QStringLiteral("instagram"),
            QStringLiteral("Instagram Live"),
            QStringLiteral("IG"),
            QStringLiteral("Social"),
            QStringLiteral("Alcanza jovenes y visitantes (via Live Producer)"),
            QStringLiteral("rtmps://live-upload.instagram.com:443/rtmp/"),
            QStringLiteral("RTMPS (Cifrado)"),
            QStringLiteral("720p @ 30 fps (Vertical 9:16 ideal)"),
            QStringLiteral("2.5 - 3.5 Mbps"),
            QStringLiteral("Cambia en cada vivo"),
            false,
            QStringLiteral("#E1306C"),
            QStringLiteral("#F77737"),
            3500,
            false,
            QStringLiteral(
                "1. Entra a instagram.com desde el navegador (requiere cuenta Profesional/Creador).\n"
                "2. Pulsa '+' -> 'Video en vivo', escribe el titulo y pulsa 'Siguiente'.\n"
                "3. Copia la 'Clave de transmision' y pegala aqui (Instagram genera una clave nueva cada vez)."
            ),
            QStringLiteral("Atencion: Instagram genera una clave distinta para cada transmision y recomienda maximo 3.5 Mbps. Recuerda actualizar la clave antes del culto.")
        },
        {
            QStringLiteral("tiktok"),
            QStringLiteral("TikTok Live"),
            QStringLiteral("TT"),
            QStringLiteral("Social"),
            QStringLiteral("Alcance abierto a nuevas personas"),
            QStringLiteral(""),
            QStringLiteral("RTMP / RTMPS"),
            QStringLiteral("720p / 1080p @ 30 fps"),
            QStringLiteral("3.0 - 4.0 Mbps"),
            QStringLiteral("Cambia en cada vivo"),
            false,
            QStringLiteral("#00C2B8"),
            QStringLiteral("#FE2C55"),
            3500,
            true,
            QStringLiteral(
                "1. Abre tu panel de TikTok LIVE en PC y elige 'Emitir con software externo (RTMP)'.\n"
                "2. TikTok te dara dos datos: 'URL del servidor' y 'Clave de stream'.\n"
                "3. Pega ambos campos aqui abajo antes de iniciar."
            ),
            QStringLiteral("TikTok asigna un servidor distinto segun tu region y renueva la clave por sesion, por eso mostramos la URL y la clave visibles.")
        },
        {
            QStringLiteral("twitch"),
            QStringLiteral("Twitch"),
            QStringLiteral("TW"),
            QStringLiteral("Social"),
            QStringLiteral("Baja latencia y alta estabilidad"),
            QStringLiteral("rtmp://live.twitch.tv/app/"),
            QStringLiteral("RTMP"),
            QStringLiteral("1080p @ 30/60 fps"),
            QStringLiteral("4.5 - 6.0 Mbps"),
            QStringLiteral("Clave permanente"),
            true,
            QStringLiteral("#9146FF"),
            QStringLiteral("#B98AFF"),
            4500,
            false,
            QStringLiteral(
                "1. Entra a dashboard.twitch.tv -> Configuracion -> Stream.\n"
                "2. Pulsa 'Copiar' en tu 'Clave de transmision principal'.\n"
                "3. Pegala aqui abajo."
            ),
            QStringLiteral("Muy estable para eventos de jovenes, conferencias o conciertos. Soporta hasta 6.0 Mbps en 1080p60.")
        },
        {
            QStringLiteral("vimeo"),
            QStringLiteral("Vimeo Live"),
            QStringLiteral("VM"),
            QStringLiteral("Video / Iglesia"),
            QStringLiteral("Transmision limpia sin anuncios para web de iglesia"),
            QStringLiteral("rtmps://rtmp-global.cloud.vimeo.com:443/live"),
            QStringLiteral("RTMPS (Cifrado)"),
            QStringLiteral("1080p @ 30/60 fps"),
            QStringLiteral("4.0 - 6.0 Mbps"),
            QStringLiteral("Clave permanente (recurrente)"),
            true,
            QStringLiteral("#0EA5E9"),
            QStringLiteral("#38BDF8"),
            4500,
            false,
            QStringLiteral(
                "1. Entra a vimeo.com -> 'Nuevo video' -> 'Crear evento en vivo' (elige Recurrente).\n"
                "2. Abre la pestana 'Conectar (RTMP)'.\n"
                "3. Copia la 'Clave de transmision' y pegala aqui (la URL RTMPS global ya viene cargada)."
            ),
            QStringLiteral("Excelente para incrustar el culto en la web de tu iglesia o en Church Online Platform sin anuncios ni videos sugeridos.")
        },
        {
            QStringLiteral("kick"),
            QStringLiteral("Kick"),
            QStringLiteral("KK"),
            QStringLiteral("Social"),
            QStringLiteral("Alternativa abierta de alta calidad"),
            QStringLiteral("rtmps://fa723fc1b171.global-contribute.live-video.net/app/"),
            QStringLiteral("RTMPS (Cifrado)"),
            QStringLiteral("1080p @ 60 fps"),
            QStringLiteral("4.5 - 8.0 Mbps"),
            QStringLiteral("Clave permanente"),
            true,
            QStringLiteral("#22C55E"),
            QStringLiteral("#4ADE80"),
            5000,
            false,
            QStringLiteral(
                "1. Entra a dashboard.kick.com -> Configuracion -> Clave de transmision.\n"
                "2. Copia tu 'Clave de transmision' (y verifica la URL si Kick te indica otra).\n"
                "3. Pegala aqui abajo."
            ),
            QStringLiteral("Soporta bitrates altos en 1080p60 con conexion RTMPS cifrada.")
        },
        {
            QStringLiteral("restream"),
            QStringLiteral("Restream / Castr"),
            QStringLiteral("RS"),
            QStringLiteral("Multistream"),
            QStringLiteral("Puente en la nube si tienes poco internet de subida"),
            QStringLiteral("rtmp://live.restream.io/live"),
            QStringLiteral("RTMP / RTMPS"),
            QStringLiteral("1080p @ 30/60 fps"),
            QStringLiteral("4.0 - 6.0 Mbps"),
            QStringLiteral("Clave permanente"),
            true,
            QStringLiteral("#6366F1"),
            QStringLiteral("#818CF8"),
            4500,
            true,
            QStringLiteral(
                "1. En tu cuenta de Restream.io o Castr.io, abre 'Configuracion RTMP'.\n"
                "2. Verifica la URL del servidor mas cercano a tu pais y copia tu Clave de stream.\n"
                "3. Pegalos aqui abajo."
            ),
            QStringLiteral("Util si el internet de la iglesia tiene poca subida: envias una sola senal al puente y ellos la reparten en la nube.")
        },
        {
            QStringLiteral("church_web"),
            QStringLiteral("Web Iglesia / RTMP Propio"),
            QStringLiteral("RTMP"),
            QStringLiteral("Personalizado"),
            QStringLiteral("BoxCast, Resi, Mux, Owncast, Nginx-RTMP o radio TV"),
            QStringLiteral("rtmp://"),
            QStringLiteral("RTMP / RTMPS"),
            QStringLiteral("Segun tu servidor (720p / 1080p)"),
            QStringLiteral("2.5 - 8.0 Mbps"),
            QStringLiteral("Segun proveedor"),
            true,
            QStringLiteral("#F59E0B"),
            QStringLiteral("#FCD34D"),
            3500,
            true,
            QStringLiteral(
                "1. Copia la direccion RTMP o RTMPS entregada por tu proveedor (BoxCast, Mux, Owncast, ChurchStreaming, servidor propio).\n"
                "2. Pega la Clave de stream (y activa 'Usuario y contrasena' solo si tu servidor exige autenticacion)."
            ),
            QStringLiteral("Compatible con el 100% de servidores RTMP y RTMPS estandar, incluyendo autenticacion por usuario/contrasena.")
        }
    };
}

inline PlatformPreset findPlatformPreset(const QString &platformId)
{
    const auto presets = getPlatformPresets();
    for (const auto &p : presets) {
        if (p.id == platformId) {
            return p;
        }
    }
    return presets.last();
}

} // namespace iglesia
