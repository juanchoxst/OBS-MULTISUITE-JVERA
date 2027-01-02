#pragma once

#include "stream-config.hpp"

#include <obs-module.h>

#include <QElapsedTimer>
#include <QList>
#include <QObject>
#include <QPair>
#include <QTimer>
#include <QVector>
#include <cstdint>
#include <memory>
#include <mutex>

namespace iglesia {

enum class StreamState {
    Stopped = 0,
    Connecting,
    Live,
    Reconnecting,
    Stopping,
    Error
};

struct StreamTelemetry {
    StreamState state = StreamState::Stopped;
    double bitrateKbps = 0.0;
    double fps = 0.0;
    uint64_t totalBytes = 0;
    int totalFrames = 0;
    int droppedFrames = 0;
    double droppedPercent = 0.0;
    double congestion = 0.0;
    qint64 uptimeSeconds = 0;
    int reconnectAttempt = 0;
    int nextReconnectSec = 0;

    // 3 = Excelente (verde), 2 = Buena (verde-amarillo), 1 = Inestable (naranja), 0 = Critica (rojo)
    int healthScore = 3;
    QString healthLabel = QStringLiteral("Listo");

    QString lastErrorTitle;
    QString lastErrorDetail;
    bool errorIsWaitingForObs = false;

    QVector<double> bitrateHistory; // Ultimas 60 muestras (1 muestra/seg)
};

// All vertical encoders read one program crop. The last user releases its OBS view.
class PortraitOutput final : public QObject {
    Q_OBJECT
public:
    static constexpr uint32_t width = 1080, height = 1920;
    video_t *acquire();
    void release();
    int pan() const { return pan_; }
    void setPan(int percent);
signals:
    void panChanged(int percent);
private:
    int pan_ = 50;
    int users_ = 0;
    obs_view_t *view_ = nullptr;
    obs_source_t *source_ = nullptr;
    video_t *video_ = nullptr;
};

class StreamTarget : public QObject {
    Q_OBJECT

public:
    explicit StreamTarget(const StreamTargetConfig &config, PortraitOutput &portrait, QObject *parent = nullptr);
    ~StreamTarget() override;

    const StreamTargetConfig &config() const { return config_; }
    void updateConfig(const StreamTargetConfig &newConfig);

    const StreamTelemetry &telemetry() const { return telemetry_; }
    StreamState state() const { return telemetry_.state; }
    bool isRunning() const;
    bool isLive() const { return telemetry_.state == StreamState::Live; }
    bool usesSharedObsEncoders() const {
        return isRunning() && activeUsesSharedEncoders_;
    }

    static QList<QPair<QString, QString>> availableVideoEncoders();
    static QString resolveVideoEncoderId(const QString &preferredId);
    static QString resolveAudioEncoderId();

    bool start(bool synced = false);
    bool startedByObs() const { return startedByObs_; }
    void stop(bool force = false);
    void clearError();

signals:
    void configChanged();
    void stateChanged(iglesia::StreamState newState);
    void telemetryUpdated();

private slots:
    void pollTelemetry();
    void onStoppingWatchdogTimeout();
    void onAutoReconnectTimeout();

private:
    static void onObsOutputStart(void *data, calldata_t *cd);
    static void onObsOutputStop(void *data, calldata_t *cd);
    static void onObsOutputReconnect(void *data, calldata_t *cd);
    static void onObsOutputReconnectSuccess(void *data, calldata_t *cd);

    void handleStartedOnUiThread(uint64_t sid);
    void handleStoppedOnUiThread(uint64_t sid, int code, const QString &rawError);
    void handleReconnectingOnUiThread(uint64_t sid);
    void handleReconnectedOnUiThread(uint64_t sid);

    void disconnectSignals();
    void cleanupObsObjects();
    void setErrorState(const QString &title, const QString &detail, bool waitingForObs = false);
    void translateObsError(int code, const QString &rawError, QString &outTitle, QString &outDetail) const;

    StreamTargetConfig config_;
    StreamTelemetry telemetry_;

    obs_output_t *output_ = nullptr;
    obs_service_t *service_ = nullptr;
    obs_encoder_t *videoEncoder_ = nullptr;
    obs_encoder_t *audioEncoder_ = nullptr;
    bool signalsConnected_ = false;
    bool startedByObs_ = false;
    PortraitOutput &portrait_;
    bool usingPortrait_ = false;
    bool activeUsesSharedEncoders_ = false;
    uint64_t sessionId_ = 0;

    struct SignalToken {
        std::mutex mtx;
        StreamTarget *target = nullptr;
        uint64_t sessionId = 0;
        uintptr_t registryKey = 0;
    };
    std::shared_ptr<SignalToken> callbackToken_;

    QTimer pollTimer_;
    QTimer stoppingWatchdogTimer_;
    QTimer autoReconnectTimer_;
    int smartRetryCount_ = 0;
    QElapsedTimer liveClock_;
    QElapsedTimer sampleClock_;
    uint64_t prevBytes_ = 0;
    int prevFrames_ = 0;
};

} // namespace iglesia
