#include "stream-target.hpp"
#include "portrait.hpp"
#include "platform-presets.hpp"
#include "plugin-macros.hpp"

#include <obs-frontend-api.h>

#include <QMetaObject>
#include <QPointer>
#include <QUrl>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <unordered_map>

namespace iglesia {

namespace {

constexpr int kMaxHistoryPoints = 60;
constexpr int kStoppingWatchdogMs = 10000;

struct CallbackRegistryEntry {
    QPointer<StreamTarget> target;
    uint64_t sessionId = 0;
};

std::mutex &callbackRegistryMutex()
{
    static std::mutex m;
    return m;
}

std::unordered_map<uintptr_t, CallbackRegistryEntry> &callbackRegistry()
{
    static std::unordered_map<uintptr_t, CallbackRegistryEntry> reg;
    return reg;
}

uintptr_t registerCallbackEntry(StreamTarget *target, uint64_t sid)
{
    static std::atomic<uintptr_t> sNextKey{1};
    const uintptr_t key = sNextKey.fetch_add(1, std::memory_order_relaxed);
    std::lock_guard<std::mutex> lock(callbackRegistryMutex());
    callbackRegistry()[key] = CallbackRegistryEntry{QPointer<StreamTarget>(target), sid};
    return key;
}

void unregisterCallbackEntry(uintptr_t key)
{
    if (key == 0) return;
    std::lock_guard<std::mutex> lock(callbackRegistryMutex());
    callbackRegistry().erase(key);
}

bool lookupCallbackEntry(void *data, QPointer<StreamTarget> &outTarget, uint64_t &outSid)
{
    const uintptr_t key = reinterpret_cast<uintptr_t>(data);
    if (key == 0) return false;
    std::lock_guard<std::mutex> lock(callbackRegistryMutex());
    const auto it = callbackRegistry().find(key);
    if (it == callbackRegistry().end() || !it->second.target) {
        return false;
    }
    outTarget = it->second.target;
    outSid = it->second.sessionId;
    return true;
}

QString sanitizeServerUrlForLog(const QString &raw)
{
    QUrl u(raw.trimmed());
    if (!u.isValid() || u.host().isEmpty()) {
        return QStringLiteral("<url-invalida>");
    }
    u.setUserInfo(QString());
    u.setQuery(QString());
    u.setFragment(QString());
    return u.host();
}

bool isValidRtmpUrl(const QString &raw)
{
    const QString s = raw.trimmed();
    if (s.contains(QLatin1Char(' ')) || s.contains(QLatin1Char('\n')) || s.contains(QLatin1Char('\r'))) {
        return false;
    }
    const QUrl u(s, QUrl::StrictMode);
    if (!u.isValid() || u.host().trimmed().isEmpty()) {
        return false;
    }
    const QString scheme = u.scheme().toLower();
    return scheme == QStringLiteral("rtmp") || scheme == QStringLiteral("rtmps");
}

bool encoderExistsAndValid(const char *candidateId, enum obs_encoder_type expectedType)
{
    size_t idx = 0;
    const char *id = nullptr;
    while (obs_enum_encoder_types(idx++, &id)) {
        if (!id)
            continue;
        if (std::string(id) == candidateId && obs_get_encoder_type(id) == expectedType) {
            const uint32_t caps = obs_get_encoder_caps(id);
            if (!(caps & OBS_ENCODER_CAP_DEPRECATED)) {
                return true;
            }
        }
    }
    return false;
}

QString friendlyEncoderName(const QString &id)
{
    if (id.contains(QStringLiteral("nvenc"), Qt::CaseInsensitive))
        return QStringLiteral("NVIDIA NVENC H.264 (Tarjeta gráfica — Recomendado)");
    if (id.contains(QStringLiteral("qsv"), Qt::CaseInsensitive))
        return QStringLiteral("Intel QuickSync H.264 (Gráficos Intel)");
    if (id.contains(QStringLiteral("amf"), Qt::CaseInsensitive))
        return QStringLiteral("AMD AMF H.264 (Tarjeta gráfica AMD)");
    if (id.contains(QStringLiteral("videotoolbox"), Qt::CaseInsensitive))
        return QStringLiteral("Apple VideoToolbox H.264 (Hardware Mac)");
    if (id == QStringLiteral("obs_x264"))
        return QStringLiteral("x264 (Procesador CPU — Compatible con todo)");
    const char *display = obs_encoder_get_display_name(id.toUtf8().constData());
    return display ? QString::fromUtf8(display) : id;
}

} // namespace

StreamTarget::StreamTarget(const StreamTargetConfig &config, PortraitOutput &portrait, QObject *parent)
    : QObject(parent), config_(config), portrait_(portrait)
{
    telemetry_.bitrateHistory.reserve(kMaxHistoryPoints);
    pollTimer_.setInterval(1000);
    connect(&pollTimer_, &QTimer::timeout, this, &StreamTarget::pollTelemetry);

    stoppingWatchdogTimer_.setSingleShot(true);
    stoppingWatchdogTimer_.setInterval(kStoppingWatchdogMs);
    connect(&stoppingWatchdogTimer_, &QTimer::timeout, this, &StreamTarget::onStoppingWatchdogTimeout);

    autoReconnectTimer_.setSingleShot(true);
    connect(&autoReconnectTimer_, &QTimer::timeout, this, &StreamTarget::onAutoReconnectTimeout);
}

StreamTarget::~StreamTarget()
{
    // Bloquear señales durante destrucción para impedir UAF en listeners (ej. qDeleteAll)
    blockSignals(true);
    stop(true);
    cleanupObsObjects();
}

void StreamTarget::updateConfig(const StreamTargetConfig &newConfig)
{
    if (isRunning()) {
        return;
    }
    config_ = newConfig;
    clearError();
    emit configChanged();
}

bool StreamTarget::isRunning() const
{
    return telemetry_.state == StreamState::Connecting ||
           telemetry_.state == StreamState::Live ||
           telemetry_.state == StreamState::Reconnecting ||
           telemetry_.state == StreamState::Stopping;
}

QList<QPair<QString, QString>> StreamTarget::availableVideoEncoders()
{
    QList<QPair<QString, QString>> list;
    list.append({QStringLiteral("auto"),
                 QStringLiteral("Automático (elige la mejor GPU o CPU disponible)")});

    const QStringList preferredOrder = {
        QStringLiteral("obs_nvenc_h264_tex"),
        QStringLiteral("jim_nvenc"),
        QStringLiteral("ffmpeg_nvenc"),
        QStringLiteral("obs_qsv11_v2"),
        QStringLiteral("obs_qsv11"),
        QStringLiteral("h264_texture_amf"),
        QStringLiteral("amd_amf_h264"),
        QStringLiteral("com.apple.videotoolbox.videoencoder.ave.avc"),
        QStringLiteral("obs_x264")
    };

    for (const auto &encId : preferredOrder) {
        if (encoderExistsAndValid(encId.toUtf8().constData(), OBS_ENCODER_VIDEO)) {
            list.append({encId, friendlyEncoderName(encId)});
        }
    }
    return list;
}

QString StreamTarget::resolveVideoEncoderId(const QString &preferredId)
{
    if (!preferredId.isEmpty() && preferredId != QStringLiteral("auto")) {
        if (encoderExistsAndValid(preferredId.toUtf8().constData(), OBS_ENCODER_VIDEO)) {
            return preferredId;
        }
    }

    const QStringList autoPriority = {
        QStringLiteral("obs_nvenc_h264_tex"),
        QStringLiteral("jim_nvenc"),
        QStringLiteral("ffmpeg_nvenc"),
        QStringLiteral("obs_qsv11_v2"),
        QStringLiteral("obs_qsv11"),
        QStringLiteral("h264_texture_amf"),
        QStringLiteral("amd_amf_h264"),
        QStringLiteral("com.apple.videotoolbox.videoencoder.ave.avc"),
        QStringLiteral("obs_x264")
    };

    for (const auto &encId : autoPriority) {
        if (encoderExistsAndValid(encId.toUtf8().constData(), OBS_ENCODER_VIDEO)) {
            return encId;
        }
    }

    return QStringLiteral("obs_x264");
}

QString StreamTarget::resolveAudioEncoderId()
{
    const QStringList audioPriority = {
        QStringLiteral("ffmpeg_aac"),
        QStringLiteral("CoreAudio_AAC"),
        QStringLiteral("mf_aac"),
        QStringLiteral("libfdk_aac")
    };
    for (const auto &encId : audioPriority) {
        if (encoderExistsAndValid(encId.toUtf8().constData(), OBS_ENCODER_AUDIO)) {
            return encId;
        }
    }
    return QStringLiteral("ffmpeg_aac");
}

video_t *PortraitOutput::acquire()
{
    if (!video_) {
        video_ = createPortraitVideo(width, height, pan_, view_, source_);
        if (!video_) {
            if (view_) obs_view_destroy(view_);
            if (source_) obs_source_release(source_);
            view_ = nullptr;
            source_ = nullptr;
            return nullptr;
        }
    }
    ++users_;
    return video_;
}

void PortraitOutput::release()
{
    Q_ASSERT(users_ > 0);
    if (--users_) return;
    obs_view_remove(view_);
    obs_view_destroy(view_);
    obs_source_release(source_);
    video_ = nullptr;
    view_ = nullptr;
    source_ = nullptr;
}

void PortraitOutput::setPan(int percent)
{
    percent = std::clamp(percent, 0, 100);
    if (pan_ == percent) return;
    pan_ = percent;
    if (source_) {
        obs_data_t *settings = obs_data_create();
        obs_data_set_int(settings, "pan", pan_);
        obs_source_update(source_, settings);
        obs_data_release(settings);
    }
    emit panChanged(pan_);
}

bool StreamTarget::start(bool synced)
{
    if (isRunning()) {
        return true;
    }

    stoppingWatchdogTimer_.stop();
    autoReconnectTimer_.stop();
    cleanupObsObjects();
    ++sessionId_;
    startedByObs_ = synced;
    activeUsesSharedEncoders_ = synced && (config_.qualityMode == QualityMode::SameAsObs);

    const QString server = config_.serverUrl.trimmed();
    if (!isValidRtmpUrl(server)) {
        setErrorState(
            QStringLiteral("Dirección de servidor incompleta o inválida"),
            QStringLiteral("La URL debe empezar con rtmp:// o rtmps:// e incluir un servidor válido sin espacios. Pulsa 'Editar' para revisarla."));
        return false;
    }

    const QString keyTrimmed = config_.streamKey.trimmed();
    if (keyTrimmed.isEmpty() && config_.platformId != QStringLiteral("church_web")) {
        setErrorState(
            QStringLiteral("Falta la clave de transmisión"),
            QStringLiteral("Aún no has pegado la clave de transmisión para este canal. Pulsa '🔑 Clave' o 'Editar' para agregarla."));
        return false;
    }

    // 1. Preparar codificadores de video y audio
    if (activeUsesSharedEncoders_) {
        obs_output_t *mainOutput = obs_frontend_get_streaming_output();
        if (!mainOutput || !obs_output_active(mainOutput)) {
            if (mainOutput) {
                obs_output_release(mainOutput);
            }
            setErrorState(
                QStringLiteral("OBS dejó de emitir durante la sincronización"),
                QStringLiteral("No hay señal que compartir. "
                               "Pulsa Iniciar canal para emitir de forma independiente "
                               "sin utilizar la clave principal de OBS."),
                true);
            return false;
        }

        obs_encoder_t *sharedVideo = obs_output_get_video_encoder(mainOutput);
        obs_encoder_t *sharedAudio = obs_output_get_audio_encoder(mainOutput, 0);

        if (!sharedVideo || !sharedAudio) {
            obs_output_release(mainOutput);
            setErrorState(
                QStringLiteral("Señal principal de OBS aún iniciando"),
                QStringLiteral("Espera 2 segundos a que OBS termine de conectar e inténtalo de nuevo."),
                true);
            return false;
        }

        // Verificación de compatibilidad de códec antes de conectar (Facebook/Instagram/TikTok exigen H.264)
        const char *codecRaw = obs_encoder_get_codec(sharedVideo);
        const QString codec = codecRaw ? QString::fromUtf8(codecRaw).toLower() : QString();
        const bool requiresH264 = (config_.platformId == QStringLiteral("facebook") ||
                                   config_.platformId == QStringLiteral("instagram") ||
                                   config_.platformId == QStringLiteral("tiktok") ||
                                   config_.platformId == QStringLiteral("twitch") ||
                                   config_.platformId == QStringLiteral("kick"));
        if (requiresH264 && !codec.isEmpty() && codec != QStringLiteral("h264")) {
            obs_output_release(mainOutput);
            const auto preset = findPlatformPreset(config_.platformId);
            setErrorState(
                QStringLiteral("Códec %1 no aceptado por %2").arg(codec.toUpper(), preset.name),
                QStringLiteral("Tu transmisión principal de OBS está usando %1, pero %2 solo acepta H.264 por RTMP. "
                               "Edita este canal y elige 'Independiente — Ahorro 720p' o 'Alta 1080p' para recodificar automáticamente en H.264.")
                    .arg(codec.toUpper(), preset.name));
            return false;
        }

        videoEncoder_ = obs_encoder_get_ref(sharedVideo);
        audioEncoder_ = obs_encoder_get_ref(sharedAudio);
        obs_output_release(mainOutput);

        if (!videoEncoder_ || !audioEncoder_) {
            cleanupObsObjects();
            setErrorState(
                QStringLiteral("No se pudo enlazar la señal de OBS"),
                QStringLiteral("Intenta reiniciar la transmisión principal o usa 'Calidad independiente'."));
            return false;
        }
    } else {
        video_t *obsVideo = obs_get_video();
        audio_t *obsAudio = obs_get_audio();
        if (!obsVideo || !obsAudio) {
            setErrorState(
                QStringLiteral("Motor de video/audio de OBS no disponible"),
                QStringLiteral("OBS aún no ha terminado de inicializar sus salidas de video y audio."));
            return false;
        }

        int bitrateKbps = config_.videoBitrateKbps;
        int audioBitrate = config_.audioBitrateKbps;
        uint32_t scaleW = static_cast<uint32_t>(std::clamp(config_.scaleWidth, 0, 7680)) & ~1U;
        uint32_t scaleH = static_cast<uint32_t>(std::clamp(config_.scaleHeight, 0, 7680)) & ~1U;
        int trackIndex = std::clamp(config_.audioTrackIndex, 0, 5);
        int keyintSec = std::clamp(config_.keyframeIntervalSec, 1, 10);

        if (config_.qualityMode == QualityMode::SameAsObs) {
            // Inicio manual incluso en perfiles antiguos con ajustes personalizados residuales.
            scaleW = scaleH = 0;
            audioBitrate = 128;
            trackIndex = 0;
            keyintSec = 2;
        } else if (config_.qualityMode == QualityMode::IndependentBalanced) {
            bitrateKbps = 3000;
            audioBitrate = 128;
            scaleW = 1280;
            scaleH = 720;
            trackIndex = 0;
            keyintSec = 2;
        } else if (config_.qualityMode == QualityMode::IndependentHigh) {
            bitrateKbps = 4500;
            audioBitrate = 160;
            scaleW = 1920;
            scaleH = 1080;
            trackIndex = 0;
            keyintSec = 2;
        }

        const QString vEncId = resolveVideoEncoderId(config_.qualityMode == QualityMode::SameAsObs ? QStringLiteral("auto") : config_.videoEncoderId);
        const QString aEncId = resolveAudioEncoderId();

        obs_data_t *vSettings = obs_data_create();
        obs_data_set_string(vSettings, "rate_control", "CBR");
        obs_data_set_int(vSettings, "bitrate", bitrateKbps);
        obs_data_set_int(vSettings, "keyint_sec", keyintSec);
        if (vEncId == QStringLiteral("obs_x264")) {
            obs_data_set_string(vSettings, "preset", "veryfast");
            obs_data_set_string(vSettings, "profile", "main");
        }

        const std::string vEncName = (QStringLiteral("iglesia_venc_") + config_.id).toStdString();
        videoEncoder_ = obs_video_encoder_create(
            vEncId.toUtf8().constData(), vEncName.c_str(), vSettings, nullptr);
        obs_data_release(vSettings);

        if (!videoEncoder_) {
            cleanupObsObjects();
            setErrorState(
                QStringLiteral("No se pudo iniciar el codificador de video"),
                QStringLiteral("El codificador '%1' no respondió. Edita el canal y prueba con 'Automático' o 'x264'.").arg(vEncId));
            return false;
        }

        if (scaleW && scaleH > scaleW) {
            obsVideo = portrait_.acquire();
            if (!obsVideo) {
                cleanupObsObjects();
                setErrorState(QStringLiteral("OBS no pudo crear la salida vertical"),
                              QStringLiteral("Prueba 720 × 1280 o revisa los recursos de vídeo disponibles."));
                return false;
            }
            usingPortrait_ = true;
        }
        obs_encoder_set_video(videoEncoder_, obsVideo);
        if (scaleW > 0 && scaleH > 0) {
            const bool needsScale = video_output_get_width(obsVideo) != scaleW ||
                                    video_output_get_height(obsVideo) != scaleH;
            if (needsScale) {
                obs_encoder_set_scaled_size(videoEncoder_, scaleW, scaleH);
                obs_encoder_set_gpu_scale_type(videoEncoder_, OBS_SCALE_BICUBIC);
            }
        }

        obs_data_t *aSettings = obs_data_create();
        obs_data_set_int(aSettings, "bitrate", audioBitrate);

        const std::string aEncName = (QStringLiteral("iglesia_aenc_") + config_.id).toStdString();
        audioEncoder_ = obs_audio_encoder_create(
            aEncId.toUtf8().constData(),
            aEncName.c_str(),
            aSettings,
            static_cast<size_t>(trackIndex),
            nullptr);
        obs_data_release(aSettings);

        if (!audioEncoder_) {
            cleanupObsObjects();
            setErrorState(
                QStringLiteral("No se pudo iniciar el codificador de audio"),
                QStringLiteral("Verifica la configuración de audio de OBS e intenta de nuevo."));
            return false;
        }
        obs_encoder_set_audio(audioEncoder_, obsAudio);
    }

    // 2. Crear servicio RTMP personalizado
    obs_data_t *svcSettings = obs_data_create();
    obs_data_set_string(svcSettings, "server", server.toUtf8().constData());
    obs_data_set_string(svcSettings, "key", keyTrimmed.toUtf8().constData());
    obs_data_set_bool(svcSettings, "use_auth", config_.useAuth);
    if (config_.useAuth) {
        obs_data_set_string(svcSettings, "username", config_.username.toUtf8().constData());
        obs_data_set_string(svcSettings, "password", config_.password.toUtf8().constData());
    }

    const std::string svcName = (QStringLiteral("iglesia_svc_") + config_.id).toStdString();
    service_ = obs_service_create("rtmp_custom", svcName.c_str(), svcSettings, nullptr);
    obs_data_release(svcSettings);

    if (!service_) {
        cleanupObsObjects();
        setErrorState(
            QStringLiteral("Error creando el destino RTMP"),
            QStringLiteral("OBS no pudo inicializar el servicio RTMP. Revisa la URL del servidor."));
        return false;
    }

    // 3. Crear salida RTMP nativa
    const std::string outName = (QStringLiteral("iglesia_rtmp_") + config_.id).toStdString();
    output_ = obs_output_create("rtmp_output", outName.c_str(), nullptr, nullptr);
    if (!output_) {
        cleanupObsObjects();
        setErrorState(
            QStringLiteral("No se pudo crear la salida RTMP"),
            QStringLiteral("Verifica que el módulo RTMP de OBS esté disponible."));
        return false;
    }

    obs_output_set_video_encoder(output_, videoEncoder_);
    obs_output_set_audio_encoder(output_, audioEncoder_, 0);
    obs_output_set_service(output_, service_);

    if (config_.autoReconnect) {
        obs_output_set_reconnect_settings(
            output_, std::max(1, config_.maxReconnectRetries), config_.reconnectDelaySec);
    } else {
        obs_output_set_reconnect_settings(output_, 0, 0);
    }

    signal_handler_t *sh = obs_output_get_signal_handler(output_);
    if (sh) {
        callbackToken_ = std::make_shared<SignalToken>();
        callbackToken_->target = this;
        callbackToken_->sessionId = sessionId_;
        callbackToken_->registryKey = registerCallbackEntry(this, sessionId_);
        void *opaqueKey = reinterpret_cast<void *>(callbackToken_->registryKey);
        signal_handler_connect(sh, "start", &StreamTarget::onObsOutputStart, opaqueKey);
        signal_handler_connect(sh, "stop", &StreamTarget::onObsOutputStop, opaqueKey);
        signal_handler_connect(sh, "reconnect", &StreamTarget::onObsOutputReconnect, opaqueKey);
        signal_handler_connect(sh, "reconnect_success", &StreamTarget::onObsOutputReconnectSuccess, opaqueKey);
        signalsConnected_ = true;
    }

    // 4. Reiniciar telemetria y arrancar
    telemetry_ = StreamTelemetry{};
    telemetry_.state = StreamState::Connecting;
    telemetry_.healthLabel = QStringLiteral("Conectando...");
    telemetry_.bitrateHistory.reserve(kMaxHistoryPoints);
    prevBytes_ = 0;
    prevFrames_ = 0;

    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();

    logInfo("Iniciando transmision hacia '" + config_.name.toStdString() +
            "' (" + sanitizeServerUrlForLog(server).toStdString() + ")");

    if (!obs_output_start(output_)) {
        const char *rawErr = obs_output_get_last_error(output_);
        const QString rawQ = rawErr ? QString::fromUtf8(rawErr) : QString();
        QString title, detail;
        translateObsError(
            OBS_OUTPUT_ERROR,
            rawQ,
            title,
            detail);
        cleanupObsObjects();
        setErrorState(title, detail);
        return false;
    }

    return true;
}

void StreamTarget::stop(bool force)
{
    pollTimer_.stop();
    stoppingWatchdogTimer_.stop();
    autoReconnectTimer_.stop();
    smartRetryCount_ = 0;
    telemetry_.nextReconnectSec = 0;

    if (!output_) {
        if (telemetry_.state != StreamState::Stopped) {
            ++sessionId_;
            telemetry_.state = StreamState::Stopped;
            telemetry_.bitrateKbps = 0.0;
            telemetry_.fps = 0.0;
            telemetry_.congestion = 0.0;
            telemetry_.healthLabel = QStringLiteral("Listo");
            emit stateChanged(telemetry_.state);
            emit telemetryUpdated();
        }
        return;
    }

    const bool forceImmediate = force ||
                                (telemetry_.state == StreamState::Reconnecting) ||
                                (telemetry_.state == StreamState::Connecting) ||
                                (telemetry_.state == StreamState::Stopping);

    telemetry_.state = StreamState::Stopping;
    telemetry_.healthLabel = QStringLiteral("Deteniendo...");
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();

    if (forceImmediate) {
        ++sessionId_;
        disconnectSignals();
        obs_output_force_stop(output_);
        cleanupObsObjects();
        telemetry_.state = StreamState::Stopped;
        telemetry_.bitrateKbps = 0.0;
        telemetry_.fps = 0.0;
        telemetry_.congestion = 0.0;
        telemetry_.healthLabel = QStringLiteral("Listo");
        emit stateChanged(telemetry_.state);
        emit telemetryUpdated();
    } else {
        obs_output_stop(output_);
        // Watchdog anti-bloqueo: si el flush RTMP se queda colgado >10s, forzar cierre limpio
        stoppingWatchdogTimer_.start();
    }
}

void StreamTarget::onStoppingWatchdogTimeout()
{
    if (telemetry_.state == StreamState::Stopping && output_) {
        logWarn("Watchdog: el canal '" + config_.name.toStdString() +
                "' tardó >10s en detenerse -> forzando desconexión.");
        stop(true);
    }
}

void StreamTarget::onAutoReconnectTimeout()
{
    if (telemetry_.state != StreamState::Reconnecting) return;
    telemetry_.state = StreamState::Stopped;
    telemetry_.nextReconnectSec = 0;
    const bool keepSynced = startedByObs_;
    logInfo("Reintento automatico #" + std::to_string(smartRetryCount_) +
            " para canal '" + config_.name.toStdString() + "'...");
    start(keepSynced);
}

void StreamTarget::clearError()
{
    if (telemetry_.state == StreamState::Error) {
        telemetry_.state = StreamState::Stopped;
        telemetry_.lastErrorTitle.clear();
        telemetry_.lastErrorDetail.clear();
        telemetry_.errorIsWaitingForObs = false;
        telemetry_.healthLabel = QStringLiteral("Listo");
        emit stateChanged(telemetry_.state);
        emit telemetryUpdated();
    }
}

void StreamTarget::onObsOutputStart(void *data, calldata_t *)
{
    QPointer<StreamTarget> self;
    uint64_t sid = 0;
    if (!lookupCallbackEntry(data, self, sid)) return;
    QMetaObject::invokeMethod(
        self.data(),
        [self, sid]() {
            if (self)
                self->handleStartedOnUiThread(sid);
        },
        Qt::QueuedConnection);
}

void StreamTarget::onObsOutputStop(void *data, calldata_t *cd)
{
    QPointer<StreamTarget> self;
    uint64_t sid = 0;
    if (!lookupCallbackEntry(data, self, sid)) return;

    const int code = static_cast<int>(calldata_int(cd, "code"));
    obs_output_t *out = static_cast<obs_output_t *>(calldata_ptr(cd, "output"));
    const char *raw = out ? obs_output_get_last_error(out) : nullptr;
    const QString rawErr = raw ? QString::fromUtf8(raw) : QString();

    QMetaObject::invokeMethod(
        self.data(),
        [self, sid, code, rawErr]() {
            if (self)
                self->handleStoppedOnUiThread(sid, code, rawErr);
        },
        Qt::QueuedConnection);
}

void StreamTarget::onObsOutputReconnect(void *data, calldata_t *)
{
    QPointer<StreamTarget> self;
    uint64_t sid = 0;
    if (!lookupCallbackEntry(data, self, sid)) return;
    QMetaObject::invokeMethod(
        self.data(),
        [self, sid]() {
            if (self)
                self->handleReconnectingOnUiThread(sid);
        },
        Qt::QueuedConnection);
}

void StreamTarget::onObsOutputReconnectSuccess(void *data, calldata_t *)
{
    QPointer<StreamTarget> self;
    uint64_t sid = 0;
    if (!lookupCallbackEntry(data, self, sid)) return;
    QMetaObject::invokeMethod(
        self.data(),
        [self, sid]() {
            if (self)
                self->handleReconnectedOnUiThread(sid);
        },
        Qt::QueuedConnection);
}

void StreamTarget::handleStartedOnUiThread(uint64_t sid)
{
    if (sid != sessionId_ || !output_ || telemetry_.state == StreamState::Stopping) return;

    telemetry_.state = StreamState::Live;
    telemetry_.reconnectAttempt = 0;
    telemetry_.nextReconnectSec = 0;
    smartRetryCount_ = 0;
    telemetry_.lastErrorTitle.clear();
    telemetry_.lastErrorDetail.clear();
    telemetry_.errorIsWaitingForObs = false;
    telemetry_.healthScore = 3;
    telemetry_.healthLabel = QStringLiteral("Excelente");

    liveClock_.start();
    sampleClock_.start();
    prevBytes_ = obs_output_get_total_bytes(output_);
    prevFrames_ = static_cast<int>(obs_output_get_total_frames(output_));

    pollTimer_.start();
    logInfo("EN VIVO conectado: " + config_.name.toStdString());
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();
}

void StreamTarget::handleStoppedOnUiThread(uint64_t sid, int code, const QString &rawError)
{
    if (sid != sessionId_ || !output_) return;

    pollTimer_.stop();
    stoppingWatchdogTimer_.stop();
    const bool userRequestedStop = (telemetry_.state == StreamState::Stopping);
    cleanupObsObjects();

    telemetry_.bitrateKbps = 0.0;
    telemetry_.fps = 0.0;
    telemetry_.congestion = 0.0;

    if (code == OBS_OUTPUT_SUCCESS || userRequestedStop) {
        telemetry_.state = StreamState::Stopped;
        telemetry_.lastErrorTitle.clear();
        telemetry_.lastErrorDetail.clear();
        telemetry_.errorIsWaitingForObs = false;
        telemetry_.healthLabel = QStringLiteral("Listo");
        logInfo("Transmision detenida correctamente: " + config_.name.toStdString());
        emit stateChanged(telemetry_.state);
        emit telemetryUpdated();
        return;
    }

    const bool transientNetDrop = (code == OBS_OUTPUT_DISCONNECTED || code == OBS_OUTPUT_CONNECT_FAILED);
    const int maxSmartRetries = std::clamp(config_.maxReconnectRetries, 1, 10);
    if (config_.autoReconnect && transientNetDrop && smartRetryCount_ < maxSmartRetries) {
        ++smartRetryCount_;
        const int baseDelay = std::clamp(config_.reconnectDelaySec, 3, 20);
        const int delaySec = std::min(30, baseDelay * (1 << std::min(smartRetryCount_ - 1, 2)));
        telemetry_.state = StreamState::Reconnecting;
        telemetry_.reconnectAttempt = smartRetryCount_;
        telemetry_.nextReconnectSec = delaySec;
        telemetry_.healthScore = 1;
        telemetry_.healthLabel = QStringLiteral("Reintento %1/%2 (%3s)")
                                     .arg(smartRetryCount_)
                                     .arg(maxSmartRetries)
                                     .arg(delaySec);
        logWarn("Caida de red en '" + config_.name.toStdString() +
                "' -> reintento automatico " + std::to_string(smartRetryCount_) + "/" +
                std::to_string(maxSmartRetries) + " en " + std::to_string(delaySec) + "s.");
        autoReconnectTimer_.start(delaySec * 1000);
        emit stateChanged(telemetry_.state);
        emit telemetryUpdated();
        return;
    }

    smartRetryCount_ = 0;
    telemetry_.nextReconnectSec = 0;
    QString title, detail;
    translateObsError(code, rawError, title, detail);
    setErrorState(title, detail);
}

void StreamTarget::handleReconnectingOnUiThread(uint64_t sid)
{
    if (sid != sessionId_ || !output_ || telemetry_.state == StreamState::Stopping) return;

    pollTimer_.stop();
    telemetry_.state = StreamState::Reconnecting;
    telemetry_.reconnectAttempt += 1;
    telemetry_.bitrateKbps = 0.0;
    telemetry_.fps = 0.0;
    telemetry_.congestion = 0.0;
    telemetry_.healthScore = 1;
    telemetry_.healthLabel = QStringLiteral("Reconectando...");
    logWarn("Reconectando canal: " + config_.name.toStdString());
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();
}

void StreamTarget::handleReconnectedOnUiThread(uint64_t sid)
{
    if (sid != sessionId_ || !output_ || telemetry_.state == StreamState::Stopping) return;

    telemetry_.state = StreamState::Live;
    telemetry_.reconnectAttempt = 0;
    telemetry_.nextReconnectSec = 0;
    smartRetryCount_ = 0;
    telemetry_.healthScore = 3;
    telemetry_.healthLabel = QStringLiteral("Reconectado");
    if (!liveClock_.isValid()) {
        liveClock_.start();
    }
    sampleClock_.restart();
    prevBytes_ = obs_output_get_total_bytes(output_);
    prevFrames_ = static_cast<int>(obs_output_get_total_frames(output_));
    if (!pollTimer_.isActive()) {
        pollTimer_.start();
    }
    logInfo("Reconexion exitosa: " + config_.name.toStdString());
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();
}

void StreamTarget::pollTelemetry()
{
    if (!output_ || telemetry_.state != StreamState::Live) {
        return;
    }

    const qint64 deltaMs = std::max<qint64>(1, sampleClock_.restart());
    const uint64_t currentBytes = obs_output_get_total_bytes(output_);
    const int currentFrames = static_cast<int>(obs_output_get_total_frames(output_));
    const int dropped = obs_output_get_frames_dropped(output_);
    const double congestion = static_cast<double>(obs_output_get_congestion(output_));

    const uint64_t deltaBytes = (currentBytes >= prevBytes_) ? (currentBytes - prevBytes_) : 0;
    const int deltaFrames = (currentFrames >= prevFrames_) ? (currentFrames - prevFrames_) : 0;

    prevBytes_ = currentBytes;
    prevFrames_ = currentFrames;

    telemetry_.totalBytes = currentBytes;
    telemetry_.totalFrames = currentFrames;
    telemetry_.droppedFrames = dropped;
    telemetry_.droppedPercent = (currentFrames > 0)
                                    ? (100.0 * static_cast<double>(dropped) / static_cast<double>(currentFrames))
                                    : 0.0;
    telemetry_.congestion = std::clamp(congestion, 0.0, 1.0);
    telemetry_.bitrateKbps = (static_cast<double>(deltaBytes) * 8.0) / static_cast<double>(deltaMs);
    telemetry_.fps = (static_cast<double>(deltaFrames) * 1000.0) / static_cast<double>(deltaMs);
    telemetry_.uptimeSeconds = liveClock_.isValid() ? (liveClock_.elapsed() / 1000) : 0;

    if (telemetry_.droppedPercent >= 10.0 || telemetry_.congestion >= 0.75) {
        telemetry_.healthScore = 0;
        telemetry_.healthLabel = QStringLiteral("Señal crítica");
    } else if (telemetry_.droppedPercent >= 3.0 || telemetry_.congestion >= 0.35) {
        telemetry_.healthScore = 1;
        telemetry_.healthLabel = QStringLiteral("Internet inestable");
    } else if (telemetry_.droppedPercent >= 0.8 || telemetry_.congestion >= 0.15) {
        telemetry_.healthScore = 2;
        telemetry_.healthLabel = QStringLiteral("Buena");
    } else {
        telemetry_.healthScore = 3;
        telemetry_.healthLabel = QStringLiteral("Excelente");
    }

    if (telemetry_.bitrateHistory.size() >= kMaxHistoryPoints) {
        telemetry_.bitrateHistory.removeFirst();
    }
    telemetry_.bitrateHistory.append(telemetry_.bitrateKbps);

    emit telemetryUpdated();
}

void StreamTarget::disconnectSignals()
{
    if (callbackToken_) {
        const uintptr_t key = callbackToken_->registryKey;
        void *opaqueKey = reinterpret_cast<void *>(key);
        if (output_ && signalsConnected_ && key != 0) {
            signal_handler_t *sh = obs_output_get_signal_handler(output_);
            if (sh) {
                signal_handler_disconnect(sh, "start", &StreamTarget::onObsOutputStart, opaqueKey);
                signal_handler_disconnect(sh, "stop", &StreamTarget::onObsOutputStop, opaqueKey);
                signal_handler_disconnect(sh, "reconnect", &StreamTarget::onObsOutputReconnect, opaqueKey);
                signal_handler_disconnect(sh, "reconnect_success", &StreamTarget::onObsOutputReconnectSuccess, opaqueKey);
            }
        }
        unregisterCallbackEntry(key);
        std::lock_guard<std::mutex> lock(callbackToken_->mtx);
        callbackToken_->target = nullptr;
        callbackToken_->registryKey = 0;
    }
    signalsConnected_ = false;
}

void StreamTarget::cleanupObsObjects()
{
    disconnectSignals();

    if (output_) {
        obs_output_release(output_);
        output_ = nullptr;
    }
    if (service_) {
        obs_service_release(service_);
        service_ = nullptr;
    }
    if (videoEncoder_) {
        obs_encoder_release(videoEncoder_);
        videoEncoder_ = nullptr;
    }
    if (audioEncoder_) {
        obs_encoder_release(audioEncoder_);
        audioEncoder_ = nullptr;
    }
    if (usingPortrait_) {
        usingPortrait_ = false;
        portrait_.release();
    }
}

void StreamTarget::setErrorState(const QString &title, const QString &detail, bool waitingForObs)
{
    telemetry_.state = StreamState::Error;
    telemetry_.healthScore = 0;
    telemetry_.healthLabel = QStringLiteral("Revisar");
    telemetry_.lastErrorTitle = title;
    telemetry_.lastErrorDetail = detail;
    telemetry_.errorIsWaitingForObs = waitingForObs;
    logError(config_.name.toStdString() + ": " + title.toStdString() + " — " + detail.toStdString());
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();
}

void StreamTarget::translateObsError(int code,
                                     const QString &rawError,
                                     QString &outTitle,
                                     QString &outDetail) const
{
    const auto preset = findPlatformPreset(config_.platformId);

    switch (code) {
    case OBS_OUTPUT_BAD_PATH:
        outTitle = QStringLiteral("Dirección del servidor no válida");
        outDetail = QStringLiteral("Revisa que la URL RTMP/RTMPS de %1 esté escrita correctamente.").arg(preset.name);
        break;
    case OBS_OUTPUT_CONNECT_FAILED:
        outTitle = QStringLiteral("No se pudo conectar con %1").arg(preset.name);
        outDetail = QStringLiteral("Comprueba el servidor, el puerto, RTMP/RTMPS y tu conexión. No se pudo confirmar la clave.");
        break;
    case OBS_OUTPUT_INVALID_STREAM:
        outTitle = QStringLiteral("El servidor rechazó la publicación");
        outDetail = QStringLiteral("Revisa la clave de %1, su vigencia, los permisos del evento y si otro equipo ya está emitiendo con ella.").arg(preset.name);
        break;
    case OBS_OUTPUT_DISCONNECTED:
        outTitle = QStringLiteral("Se perdió la conexión con %1").arg(preset.name);
        outDetail = QStringLiteral("Hubo un corte de internet o el servidor cerró la sesión. Puedes pulsar 'Reintentar'.");
        break;
    case OBS_OUTPUT_UNSUPPORTED:
        outTitle = QStringLiteral("Formato no compatible");
        outDetail = QStringLiteral("%1 rechazó el formato de video/audio. Prueba usar calidad 'Ahorro 720p' o 'Alta 1080p'.").arg(preset.name);
        break;
    case OBS_OUTPUT_ENCODE_ERROR:
        outTitle = QStringLiteral("Error o sobrecarga en el codificador");
        outDetail = QStringLiteral("Revisa la carga de CPU/GPU y el límite de sesiones. Prueba 720p u otro codificador.");
        break;
    case OBS_OUTPUT_HDR_DISABLED:
        outTitle = QStringLiteral("Salida HDR incompatible");
        outDetail = QStringLiteral("Revisa el formato y espacio de color en Ajustes → Avanzado de OBS.");
        break;
    default:
        outTitle = QStringLiteral("OBS no pudo mantener la salida a %1").arg(preset.name);
        outDetail = QStringLiteral("Revisa el registro de OBS en Ayuda → Archivos de registro y prueba 720p. La causa no está confirmada.");
        break;
    }

    // Los mensajes libres pueden incluir la URL completa o credenciales.
    const auto contains = [&rawError](const char *term) {
        return rawError.contains(QString::fromLatin1(term), Qt::CaseInsensitive);
    };
    if (contains("unauthorized") || contains("authentication failed") || contains("forbidden")) {
        outTitle = QStringLiteral("Acceso denegado por el servidor");
        outDetail = QStringLiteral("Comprueba usuario, contraseña, clave y permisos de publicación del destino.");
    } else if (contains("host not found") || contains("host no encontrado")) {
        outTitle = QStringLiteral("No se encontró el servidor");
        outDetail = QStringLiteral("Revisa el dominio en Editar → Servidor y la conexión DNS de este equipo.");
    } else if (contains("timed out") || contains("timeout") || contains("agotado el tiempo")) {
        outTitle = QStringLiteral("El servidor tardó demasiado en responder");
        outDetail = QStringLiteral("Comprueba el servidor, el puerto y tu conexión a internet.");
    } else if (contains("nvenc") || contains("encoder")) {
        outTitle = QStringLiteral("OBS informó de un problema de codificación");
        outDetail = QStringLiteral("Revisa el controlador de vídeo y prueba con x264 o una resolución menor.");
    }
    outDetail += QStringLiteral(" · OBS %1 · %2").arg(code).arg(
        activeUsesSharedEncoders_ ? QStringLiteral("señal compartida") : QStringLiteral("salida independiente"));
}

} // namespace iglesia
