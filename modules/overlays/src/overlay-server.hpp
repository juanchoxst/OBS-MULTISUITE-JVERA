#pragma once

#include <jvera/core/http-security.hpp>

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

namespace jvera::overlays {

struct QuickOverlayItem {
    QString id;
    QString name;
    QString service;
    bool visible = false;
};

class OverlayServer : public QObject {
    Q_OBJECT

public:
    explicit OverlayServer(QObject *parent = nullptr);
    ~OverlayServer() override;

    bool start();
    void stop();

    bool isRunning() const { return server_.isListening(); }
    bool isServerEnabled() const { return serverEnabled_; }
    void setServerEnabled(bool enabled);
    quint16 port() const { return server_.serverPort(); }
    bool allowLan() const { return allowLan_; }
    QString accessPin() const { return accessPin_; }
    int connectedSseClients() const { return sseClients_.size(); }

    void setLanAccess(bool enabled, bool deferRestart = false);
    QString regeneratePin(bool deferRestart = false);
    bool setCustomPin(const QString &pin, bool deferRestart = false);
    void revokeAllRemoteSessions(const QString &reason, bool deferRestart = false);
    void restartServer(bool deferRestart = false);

    // Notificador seguro de actualizaciones (GitHub Releases, nunca interrumpe en vivo)
    void checkForUpdates(bool manualRequest = false);
    QJsonObject updateInfo() const { return updateInfo_; }
    bool autoCheckUpdates() const { return autoCheckUpdates_; }
    void setAutoCheckUpdates(bool enabled);
    QString skippedUpdateVersion() const { return skippedUpdateVersion_; }
    void skipUpdateVersion(const QString &ver);
    static bool isNewerVersion(const QString &remoteVer, const QString &localVer);

    QString stageUrl() const;
    QString deckLocalUrl() const;
    QString deckLanAuthenticatedUrl() const;
    QString studioLocalUrl() const;
    QString studioLanUrl() const;
    QString studioLanAuthenticatedUrl() const;
    QString lanIpAddress() const;

    QString webRootDir() const { return webRootDir_; }
    QString configDir() const { return configDir_; }
    QString assetsDir() const { return assetsDir_; }
    QString biblesDir() const { return biblesDir_; }

    QJsonObject currentState() const { return state_; }
    QList<QuickOverlayItem> quickItems() const;

    void setState(const QJsonObject &newState, bool persist = true, bool broadcast = true);
    void setItemVisibility(const QString &itemId, bool visible);
    void toggleItemVisibility(const QString &itemId);
    void toggleSlotIndex(int zeroBasedIndex);
    void hideAllItems();
    bool controlCountdown(const QString &itemId, const QString &action);
    void onObsStreamingStateChanged(bool streaming);
    void onObsFrontendStateChanged();

    // Control OBS en vivo para JVERA Control Deck Wi-Fi (/deck) y detección de capa
    QJsonObject buildObsStatusPayload() const;
    QJsonObject buildObsLayerStatusJson() const;
    QJsonObject attachOverlaySourceToObs(bool allScenes);
    void triggerVisualTestPulse();
    bool switchObsScene(const QString &sceneName);
    bool setObsAudioMute(const QString &sourceName, bool toggle, bool muted);
    bool setObsAudioVolume(const QString &sourceName, double mul);
    bool triggerObsAction(const QString &action);

    // Mensajes / Saludos / Peticiones de Oración en Pantalla
    QJsonObject liveMessagesState() const { return liveMessages_; }
    void setLiveMessagesState(const QJsonObject &obj);
    bool projectLiveMessage(const QJsonObject &msgObj);

signals:
    void serverStatusChanged();
    void stateUpdated();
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
    void loadServerConfig();
    void saveServerConfig() const;
    void loadStateFromDisk();
    void saveStateToDisk() const;
    void loadBiblesIndex();
    bool saveBiblesIndex() const;
    void broadcastObsSse();
    void loadLiveMessagesFromDisk();
    void saveLiveMessages() const;
    QJsonObject buildDefaultState() const;

    bool isPeerLoopback(const QTcpSocket *socket) const;
    bool isRequestAuthorized(const QTcpSocket *socket, const HttpRequest &req, bool *wasRateLimited = nullptr);
    bool isCrossSiteBrowserMutation(const HttpRequest &req) const;
    QString extractQueryParam(const QString &query, const QString &key) const;

    void applyExclusiveChannelRules(QJsonArray &items, const QString &justActivatedId);
    void syncAutoHideTimers();
    void clearAllAutoHideTimers();
    QJsonObject buildStatePayload() const;
    static qint64 computeCountdownRemainingMs(const QJsonObject &content, qint64 nowMs);

    void handleHttpRequest(QTcpSocket *socket, const HttpRequest &req);
    void handleSseUpgrade(QTcpSocket *socket);
    void handleBibleCatalogDownload(QTcpSocket *socket, const QString &slug);
    void sendResponse(QTcpSocket *socket,
                      int statusCode,
                      const QByteArray &statusText,
                      const QByteArray &contentType,
                      const QByteArray &body,
                      const QList<QPair<QByteArray, QByteArray>> &extraHeaders = {});
    void sendJson(QTcpSocket *socket, int statusCode, const QJsonDocument &doc);
    void serveFile(QTcpSocket *socket, const QString &filePath, const QString &allowedRootDir);
    void broadcastStateSse();
    void broadcastAuthRevokedToRemoteSse(const QString &reason);
    QJsonObject buildServerInfoPayload(bool includeSecrets) const;

    QJsonArray listLocalAssets() const;
    QJsonObject buildBiblesPayload() const;
    static QJsonArray openBibleCatalog();
    QJsonArray listInstalledFonts() const;
    static QByteArray mimeTypeForPath(const QString &path);
    static QString sanitizeFilename(const QString &name);
    static QString sanitizeSlug(const QString &raw);
    static QString generateSixDigitPin();

    QTcpServer server_;
    QNetworkAccessManager *netManager_ = nullptr;
    QHash<QTcpSocket *, QByteArray> readBuffers_;
    QHash<QTcpSocket *, qint64> socketActivityMs_;
    QHash<QTcpSocket *, qint64> socketCreatedMs_;
    QList<QTcpSocket *> sseClients_;
    QHash<QString, QTimer *> autoHideTimers_;
    QHash<QString, QByteArray> autoHideContentHashes_;
    QHash<QString, int> autoHideDurations_;
    QHash<QString, QTimer *> countdownFinishTimers_;
    QTimer keepAliveTimer_;
    jvera::core::PinRateLimiter pinLimiter_;
    jvera::core::SessionTokenStore sessionStore_;
    bool obsStreaming_ = false;
    bool destroying_ = false;

    QString webRootDir_;
    QString configDir_;
    QString serverConfigPath_;
    QString stateFilePath_;
    QString assetsDir_;
    QString biblesDir_;
    QString biblesIndexPath_;
    QString liveMessagesPath_;

    quint16 preferredPort_ = 4480;
    bool serverEnabled_ = true; // Permite detener el servidor desde el Dock para liberar RAM/puerto sin desinstalar
    bool allowLan_ = false;     // Seguro por defecto: solo este PC hasta que el usuario active Wi-Fi con PIN
    QString accessPin_;
    bool autoCheckUpdates_ = true;
    QString skippedUpdateVersion_;
    bool checkingUpdates_ = false;
    QJsonObject updateInfo_;

    QJsonObject state_;
    QJsonObject biblesIndex_;
    QJsonObject liveMessages_;
};

} // namespace jvera::overlays
