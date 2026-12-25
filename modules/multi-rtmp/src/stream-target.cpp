#include "stream-target.hpp"
#include "platform-presets.hpp"
#include "plugin-macros.hpp"

#include <obs-frontend-api.h>

#include <QMetaObject>
#include <QPointer>
#include <algorithm>
#include <cmath>

namespace iglesia {

namespace {

constexpr int kMaxHistoryPoints = 60;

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
        return QStringLiteral("NVIDIA NVENC H.264 (Tarjeta grafica - Recomendado)");
    if (id.contains(QStringLiteral("qsv"), Qt::CaseInsensitive))
        return QStringLiteral("Intel QuickSync H.264 (Graficos Intel)");
    if (id.contains(QStringLiteral("amf"), Qt::CaseInsensitive))
        return QStringLiteral("AMD AMF H.264 (Tarjeta grafica AMD)");
    if (id.contains(QStringLiteral("videotoolbox"), Qt::CaseInsensitive))
        return QStringLiteral("Apple VideoToolbox H.264 (Hardware Mac)");
    if (id == QStringLiteral("obs_x264"))
        return QStringLiteral("x264 (Procesador CPU - Compatible con todo)");
    const char *display = obs_encoder_get_display_name(id.toUtf8().constData());
    return display ? QString::fromUtf8(display) : id;
}

} // namespace

StreamTarget::StreamTarget(const StreamTargetConfig &config, QObject *parent)
    : QObject(parent), config_(config)
{
    telemetry_.bitrateHistory.reserve(kMaxHistoryPoints);
    pollTimer_.setInterval(1000);
    connect(&pollTimer_, &QTimer::timeout, this, &StreamTarget::pollTelemetry);
}

StreamTarget::~StreamTarget()
{
    stop(true);
    cleanupObsObjects();
}

void StreamTarget::updateConfig(const StreamTargetConfig &newConfig)
{
    config_ = newConfig;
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
                 QStringLiteral("Automatico (elige la mejor GPU o CPU disponible)")});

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

bool StreamTarget::start()
{
    if (isRunning()) {
        return true;
    }

    cleanupObsObjects();

    const QString server = config_.serverUrl.trimmed();
    if (server.isEmpty() ||
        (!server.startsWith(QStringLiteral("rtmp://"), Qt::CaseInsensitive) &&
         !server.startsWith(QStringLiteral("rtmps://"), Qt::CaseInsensitive))) {
        setErrorState(
            QStringLiteral("Direccion de servidor incompleta"),
            QStringLiteral("La URL debe empezar con rtmp:// o rtmps://. Pulsa 'Editar' para revisarla."));
        return false;
    }

    if (config_.streamKey.trimmed().isEmpty() && config_.platformId != QStringLiteral("church_web")) {
        setErrorState(
            QStringLiteral("Falta la clave de transmision"),
            QStringLiteral("Aun no has pegado la clave de transmision para este canal. Pulsa 'Editar' para agregarla."));
        return false;
    }

    // 1. Preparar codificadores de video y audio
    if (config_.qualityMode == QualityMode::SameAsObs) {
        obs_output_t *mainOutput = obs_frontend_get_streaming_output();
        if (!mainOutput || !obs_output_active(mainOutput)) {
            if (mainOutput) {
                obs_output_release(mainOutput);
            }
            setErrorState(
                QStringLiteral("Esperando el boton principal de OBS"),
                QStringLiteral("Este canal reutiliza la senal principal de OBS (0% CPU extra). "
                               "Pulsa primero 'Iniciar transmision' en OBS, o edita este canal y elige "
                               "'Calidad independiente' para transmitir por separado."),
                true);
            return false;
        }

        obs_encoder_t *sharedVideo = obs_output_get_video_encoder(mainOutput);
        obs_encoder_t *sharedAudio = obs_output_get_audio_encoder(mainOutput, 0);

        if (!sharedVideo || !sharedAudio) {
            obs_output_release(mainOutput);
            setErrorState(
                QStringLiteral("Senal principal de OBS aun iniciando"),
                QStringLiteral("Espera 2 segundos a que OBS termine de conectar e intentalo de nuevo."),
                true);
            return false;
        }

        // Verificacion de compatibilidad de codec antes de conectar (Facebook/Instagram/TikTok exigen H.264)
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
                QStringLiteral("Codec %1 no aceptado por %2").arg(codec.toUpper(), preset.name),
                QStringLiteral("Tu transmision principal de OBS esta usando %1, pero %2 solo acepta H.264 por RTMP. "
                               "Edita este canal y elige 'Independiente — Ahorro 720p' o 'Alta 1080p' para recodificar automaticamente en H.264.")
                    .arg(codec.toUpper(), preset.name));
            return false;
        }

        videoEncoder_ = obs_encoder_get_ref(sharedVideo);
        audioEncoder_ = obs_encoder_get_ref(sharedAudio);
        obs_output_release(mainOutput);

        if (!videoEncoder_ || !audioEncoder_) {
            cleanupObsObjects();
            setErrorState(
                QStringLiteral("No se pudo enlazar la senal de OBS"),
                QStringLiteral("Intenta reiniciar la transmision principal o usa 'Calidad independiente'."));
            return false;
        }
    } else {
        int bitrateKbps = config_.videoBitrateKbps;
        int audioBitrate = config_.audioBitrateKbps;
        uint32_t scaleW = static_cast<uint32_t>(std::max(0, config_.scaleWidth));
        uint32_t scaleH = static_cast<uint32_t>(std::max(0, config_.scaleHeight));

        if (config_.qualityMode == QualityMode::IndependentBalanced) {
            bitrateKbps = 3000;
            audioBitrate = 128;
            scaleW = 1280;
            scaleH = 720;
        } else if (config_.qualityMode == QualityMode::IndependentHigh) {
            bitrateKbps = 4500;
            audioBitrate = 160;
            scaleW = 1920;
            scaleH = 1080;
        }

        const QString vEncId = resolveVideoEncoderId(config_.videoEncoderId);
        const QString aEncId = resolveAudioEncoderId();

        obs_data_t *vSettings = obs_data_create();
        obs_data_set_string(vSettings, "rate_control", "CBR");
        obs_data_set_int(vSettings, "bitrate", bitrateKbps);
        obs_data_set_int(vSettings, "keyint_sec", config_.keyframeIntervalSec);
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
                QStringLiteral("El codificador '%1' no respondio. Edita el canal y prueba con 'Automatico' o 'Igual que OBS'.").arg(vEncId));
            return false;
        }

        obs_encoder_set_video(videoEncoder_, obs_get_video());
        if (scaleW > 0 && scaleH > 0) {
            obs_encoder_set_scaled_size(videoEncoder_, scaleW, scaleH);
            obs_encoder_set_gpu_scale_type(videoEncoder_, OBS_SCALE_BICUBIC);
        }

        obs_data_t *aSettings = obs_data_create();
        obs_data_set_int(aSettings, "bitrate", audioBitrate);

        const std::string aEncName = (QStringLiteral("iglesia_aenc_") + config_.id).toStdString();
        audioEncoder_ = obs_audio_encoder_create(
            aEncId.toUtf8().constData(),
            aEncName.c_str(),
            aSettings,
            static_cast<size_t>(std::clamp(config_.audioTrackIndex, 0, 5)),
            nullptr);
        obs_data_release(aSettings);

        if (!audioEncoder_) {
            cleanupObsObjects();
            setErrorState(
                QStringLiteral("No se pudo iniciar el codificador de audio"),
                QStringLiteral("Verifica la configuracion de audio de OBS e intenta de nuevo."));
            return false;
        }
        obs_encoder_set_audio(audioEncoder_, obs_get_audio());
    }

    // 2. Crear servicio RTMP personalizado
    obs_data_t *svcSettings = obs_data_create();
    obs_data_set_string(svcSettings, "server", server.toUtf8().constData());
    obs_data_set_string(svcSettings, "key", config_.streamKey.trimmed().toUtf8().constData());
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
            QStringLiteral("Verifica que el modulo RTMP de OBS este disponible."));
        return false;
    }

    obs_output_set_video_encoder(output_, videoEncoder_);
    obs_output_set_audio_encoder(output_, audioEncoder_, 0);
    obs_output_set_service(output_, service_);

    if (config_.autoReconnect) {
        obs_output_set_reconnect_settings(
            output_, config_.maxReconnectRetries, config_.reconnectDelaySec);
    } else {
        obs_output_set_reconnect_settings(output_, 0, 0);
    }

    signal_handler_t *sh = obs_output_get_signal_handler(output_);
    if (sh) {
        signal_handler_connect(sh, "start", &StreamTarget::onObsOutputStart, this);
        signal_handler_connect(sh, "stop", &StreamTarget::onObsOutputStop, this);
        signal_handler_connect(sh, "reconnect", &StreamTarget::onObsOutputReconnect, this);
        signal_handler_connect(sh, "reconnect_success", &StreamTarget::onObsOutputReconnectSuccess, this);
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

    logInfo("Iniciando transmision hacia '" + config_.name.toStdString() + "' (" + server.toStdString() + ")");

    if (!obs_output_start(output_)) {
        const char *rawErr = obs_output_get_last_error(output_);
        QString title, detail;
        translateObsError(
            OBS_OUTPUT_CONNECT_FAILED,
            rawErr ? QString::fromUtf8(rawErr) : QString(),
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

    if (!output_) {
        if (telemetry_.state != StreamState::Stopped) {
            telemetry_.state = StreamState::Stopped;
            telemetry_.bitrateKbps = 0.0;
            telemetry_.fps = 0.0;
            telemetry_.healthLabel = QStringLiteral("Listo");
            emit stateChanged(telemetry_.state);
            emit telemetryUpdated();
        }
        return;
    }

    telemetry_.state = StreamState::Stopping;
    telemetry_.healthLabel = QStringLiteral("Deteniendo...");
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();

    if (force) {
        obs_output_force_stop(output_);
        cleanupObsObjects();
        telemetry_.state = StreamState::Stopped;
        telemetry_.bitrateKbps = 0.0;
        telemetry_.fps = 0.0;
        telemetry_.healthLabel = QStringLiteral("Listo");
        emit stateChanged(telemetry_.state);
        emit telemetryUpdated();
    } else {
        obs_output_stop(output_);
    }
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
    QPointer<StreamTarget> self(static_cast<StreamTarget *>(data));
    if (!self)
        return;
    QMetaObject::invokeMethod(
        self,
        [self]() {
            if (self)
                self->handleStartedOnUiThread();
        },
        Qt::QueuedConnection);
}

void StreamTarget::onObsOutputStop(void *data, calldata_t *cd)
{
    QPointer<StreamTarget> self(static_cast<StreamTarget *>(data));
    if (!self)
        return;

    const int code = static_cast<int>(calldata_int(cd, "code"));
    obs_output_t *out = static_cast<obs_output_t *>(calldata_ptr(cd, "output"));
    const char *raw = out ? obs_output_get_last_error(out) : nullptr;
    const QString rawErr = raw ? QString::fromUtf8(raw) : QString();

    QMetaObject::invokeMethod(
        self,
        [self, code, rawErr]() {
            if (self)
                self->handleStoppedOnUiThread(code, rawErr);
        },
        Qt::QueuedConnection);
}

void StreamTarget::onObsOutputReconnect(void *data, calldata_t *)
{
    QPointer<StreamTarget> self(static_cast<StreamTarget *>(data));
    if (!self)
        return;
    QMetaObject::invokeMethod(
        self,
        [self]() {
            if (self)
                self->handleReconnectingOnUiThread();
        },
        Qt::QueuedConnection);
}

void StreamTarget::onObsOutputReconnectSuccess(void *data, calldata_t *)
{
    QPointer<StreamTarget> self(static_cast<StreamTarget *>(data));
    if (!self)
        return;
    QMetaObject::invokeMethod(
        self,
        [self]() {
            if (self)
                self->handleReconnectedOnUiThread();
        },
        Qt::QueuedConnection);
}

void StreamTarget::handleStartedOnUiThread()
{
    telemetry_.state = StreamState::Live;
    telemetry_.reconnectAttempt = 0;
    telemetry_.lastErrorTitle.clear();
    telemetry_.lastErrorDetail.clear();
    telemetry_.errorIsWaitingForObs = false;
    telemetry_.healthScore = 3;
    telemetry_.healthLabel = QStringLiteral("Excelente");

    liveClock_.start();
    sampleClock_.start();
    prevBytes_ = output_ ? obs_output_get_total_bytes(output_) : 0;
    prevFrames_ = output_ ? static_cast<int>(obs_output_get_total_frames(output_)) : 0;

    pollTimer_.start();
    logInfo("EN VIVO conectado: " + config_.name.toStdString());
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();
}

void StreamTarget::handleStoppedOnUiThread(int code, const QString &rawError)
{
    pollTimer_.stop();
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

    QString title, detail;
    translateObsError(code, rawError, title, detail);
    setErrorState(title, detail);
}

void StreamTarget::handleReconnectingOnUiThread()
{
    telemetry_.state = StreamState::Reconnecting;
    telemetry_.reconnectAttempt += 1;
    telemetry_.healthScore = 1;
    telemetry_.healthLabel = QStringLiteral("Reconectando...");
    logWarn("Reconectando canal: " + config_.name.toStdString());
    emit stateChanged(telemetry_.state);
    emit telemetryUpdated();
}

void StreamTarget::handleReconnectedOnUiThread()
{
    telemetry_.state = StreamState::Live;
    telemetry_.reconnectAttempt = 0;
    telemetry_.healthScore = 3;
    telemetry_.healthLabel = QStringLiteral("Reconectado");
    sampleClock_.restart();
    if (output_) {
        prevBytes_ = obs_output_get_total_bytes(output_);
        prevFrames_ = static_cast<int>(obs_output_get_total_frames(output_));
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
        telemetry_.healthLabel = QStringLiteral("Senal critica");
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
    if (output_ && signalsConnected_) {
        signal_handler_t *sh = obs_output_get_signal_handler(output_);
        if (sh) {
            signal_handler_disconnect(sh, "start", &StreamTarget::onObsOutputStart, this);
            signal_handler_disconnect(sh, "stop", &StreamTarget::onObsOutputStop, this);
            signal_handler_disconnect(sh, "reconnect", &StreamTarget::onObsOutputReconnect, this);
            signal_handler_disconnect(sh, "reconnect_success", &StreamTarget::onObsOutputReconnectSuccess, this);
        }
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
        outTitle = QStringLiteral("Direccion del servidor no valida");
        outDetail = QStringLiteral("Revisa que la URL RTMP/RTMPS de %1 este escrita correctamente.").arg(preset.name);
        break;
    case OBS_OUTPUT_CONNECT_FAILED:
        outTitle = QStringLiteral("No se pudo conectar con %1").arg(preset.name);
        outDetail = QStringLiteral("Comprueba tu conexion a internet o que el firewall no bloquee el puerto RTMP.");
        break;
    case OBS_OUTPUT_INVALID_STREAM:
        outTitle = QStringLiteral("Clave de transmision rechazada");
        outDetail = QStringLiteral("Verifica que pegaste la clave correcta de %1 y que el evento en vivo este habilitado.").arg(preset.name);
        break;
    case OBS_OUTPUT_DISCONNECTED:
        outTitle = QStringLiteral("Se perdio la conexion con %1").arg(preset.name);
        outDetail = QStringLiteral("Hubo un corte de internet o el servidor cerro la sesion. Puedes pulsar 'Reintentar'.");
        break;
    case OBS_OUTPUT_UNSUPPORTED:
        outTitle = QStringLiteral("Formato no compatible");
        outDetail = QStringLiteral("%1 rechazo el formato de video/audio. Prueba usar calidad 'Ahorro 720p' o 'Alta 1080p'.").arg(preset.name);
        break;
    case OBS_OUTPUT_ENCODE_ERROR:
        outTitle = QStringLiteral("Sobrecarga en el codificador");
        outDetail = QStringLiteral("El equipo no pudo procesar otro video independiente. Cambia este canal a 'Igual que OBS (0% CPU extra)'.");
        break;
    default:
        outTitle = QStringLiteral("La transmision se detuvo inesperadamente");
        outDetail = rawError.isEmpty()
                        ? QStringLiteral("Ocurrio un problema de conexion con %1. Intenta nuevamente.").arg(preset.name)
                        : QStringLiteral("Detalle de %1: %2").arg(preset.name, rawError);
        break;
    }
}

} // namespace iglesia
