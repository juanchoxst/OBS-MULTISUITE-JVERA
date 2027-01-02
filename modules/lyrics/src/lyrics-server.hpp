#pragma once

#include <jvera/core/http-security.hpp>
#include <obs.h>

#include <QByteArray>
#include <QHash>
#include <QJsonArray>
#include <QJsonObject>
#include <QList>
#include <QNetworkAccessManager>
#include <QObject>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTimer>

namespace jvera::lyrics {

struct QuickSongInfo {
    QString id;
    QString title;
    QString key;
    int slideCount = 0;
};

class LyricsServer : public QObject {
    Q_OBJECT

public:
    explicit LyricsServer(QObject *parent = nullptr);
    ~LyricsServer() override;

    bool start();
    void stop();
    void releaseProjectorSources();

    bool isRunning() const { return server_.isListening(); }
    bool isServerEnabled() const { return serverEnabled_; }
    void setServerEnabled(bool enabled);
    quint16 port() const { return server_.serverPort() ? server_.serverPort() : preferredPort_; }
    bool allowLan() const { return allowLan_; }
    void setLanAccess(bool enabled, bool deferRestart = false);
    QString accessPin() const { return accessPin_; }
    QString regeneratePin(bool deferRestart = false);
    bool setCustomPin(const QString &newPin, QString &outError, bool deferRestart = false);
    void revokeAllRemoteSessions(bool deferRestart = false);
    void restartServer(bool deferRestart = false);
    int connectedSseClients() const { return sseClients_.size(); }

    QString studioLocalUrl() const;
    QString studioLanUrl() const;
    QString studioLanAuthenticatedUrl() const;
    QString streamUrl() const;
    QString stageUrl() const;
    QString confidenceUrl() const;
    QString lanIpAddress() const;
    QStringList lanIpAddresses() const;

    QJsonObject library() const { return library_; }
    QList<QuickSongInfo> quickSongs() const;
    QJsonObject buildLivePayload() const;

    bool setLibrary(const QJsonObject &lib);
    void setState(const QJsonObject &patch, bool persist = true, bool broadcast = true);
    void selectSong(const QString &songId);
    void stepSlide(int delta);
    void stepSong(int delta);
    void toggleLive();
    void hideLive();
    void toggleBlackout();
    void toggleClearText();
    void toggleLogo();
    void controlStageTimer(const QString &action, int durationSec = -1, const QString &label = QString());

    // Integración nativa OBS + Multimonitor + Multi-resolución (720p / 1080p / 1440p / 4K / Vertical)
    QJsonObject buildObsStatusJson() const;
    QJsonObject attachStreamSourceToObs(bool allScenes, const QString &resolutionMode = QString());
    void triggerVisualTestPulse();
    void onObsFrontendStateChanged();
    QJsonObject launchMonitorOutput(const QString &role, int monitorIndex, const QString &mode = QStringLiteral("obs-projector"));
    void identifyMonitors();
    int stageMonitorIndex() const { return stageMonitorIndex_; }
    int confidenceMonitorIndex() const { return confidenceMonitorIndex_; }
    QString streamResolutionMode() const { return streamResolutionMode_; }
    void setMonitorPreferences(int stageIdx, int confIdx, const QString &resMode = QString());

    void checkForUpdates(bool manualRequest = false);
    QJsonObject updateInfo() const { return updateInfo_; }

signals:
    void serverStatusChanged();
    void stateUpdated();
    void libraryUpdated();
    void obsSceneChanged();
    void clientCountChanged(int count);
    void updateInfoChanged(bool manualRequest);

private slots:
    void onNewConnection();
    void onSocketReadyRead();
    void onSocketDisconnected();
    void sendSseKeepAlive();

private:
    struct HttpRequest {
        QString method;
        QString path;
        QString query;
        QHash<QString, QString> headers;
        QByteArray body;
    };

    void resolveDirectories();
    void migrateLegacyDataIfNeeded();
    void loadServerConfig();
    void saveServerConfig() const;
    void loadDataFromDisk();
    bool saveLibrary(QJsonObject copy) const;
    void saveState() const;
    QJsonObject buildDefaultState() const;

    bool isPeerLoopback(const QTcpSocket *socket) const;
    bool isRequestAuthorized(const QTcpSocket *socket, const HttpRequest &req, bool *wasRateLimited = nullptr);
    bool isCrossSiteBrowserMutation(const HttpRequest &req) const;
    QString extractQueryParam(const QString &query, const QString &key) const;

    void handleHttpRequest(QTcpSocket *socket, const HttpRequest &req);
    void handleSseUpgrade(QTcpSocket *socket);
    void sendResponse(QTcpSocket *socket,
                      int statusCode,
                      const QByteArray &statusText,
                      const QByteArray &contentType,
                      const QByteArray &body,
                      const QList<QPair<QByteArray, QByteArray>> &extraHeaders = {});
    void sendJson(QTcpSocket *socket, int statusCode, const QJsonDocument &doc);
    void serveFile(QTcpSocket *socket, const QString &filePath, const QString &allowedRootDir, const QString &rangeHeader = QString());
    QJsonArray listMediaItems() const;
    QJsonObject buildSharedBrandPayload() const;
    QJsonObject listSharedBiblesPayload() const;
    QString resolveSharedBiblePath(const QString &bibleId) const;
    void broadcastSse();
    void broadcastAuthRevokedToRemoteSse(const QString &reason);
    void scheduleDeferredRestart();

    static QByteArray mimeTypeForPath(const QString &path);
    static QString sanitizeMediaFilename(const QString &rawName);
    static QString generateSixDigitPin();

    QTcpServer server_;
    QHash<QTcpSocket *, QByteArray> readBuffers_;
    QHash<QTcpSocket *, qint64> socketActivityMs_;
    QHash<QTcpSocket *, qint64> socketCreatedMs_;
    QList<QTcpSocket *> sseClients_;
    QTimer keepAliveTimer_;
    jvera::core::PinRateLimiter pinLimiter_;
    jvera::core::SessionTokenStore sessionStore_;
    int libraryRevision_ = 1;
    bool destroying_ = false;

    QString webRootDir_;
    QString configDir_;
    QString mediaDir_;
    QString serverConfigPath_;
    QString libraryPath_;
    QString statePath_;

    quint16 preferredPort_ = 4490;
    bool serverEnabled_ = true;
    bool allowLan_ = false;
    QString accessPin_;
    int stageMonitorIndex_ = -1;       // -1 = auto (primer monitor secundario o 0)
    int confidenceMonitorIndex_ = -1;
    QString streamResolutionMode_ = QStringLiteral("auto");

    // Fuentes privadas retenidas solo para Proyector Nativo OBS (no ensucian escenas del usuario)
    obs_source_t *stageProjectorSource_ = nullptr;
    obs_source_t *confidenceProjectorSource_ = nullptr;

    QJsonObject library_;
    QJsonObject state_;

    QNetworkAccessManager *netManager_ = nullptr;
    QJsonObject updateInfo_;
    bool checkingUpdates_ = false;
};

} // namespace jvera::lyrics
