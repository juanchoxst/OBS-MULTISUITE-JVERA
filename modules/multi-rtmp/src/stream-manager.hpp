#pragma once

#include "stream-config.hpp"
#include "stream-target.hpp"
#include "update-checker.hpp"

#include <QList>
#include <QObject>
#include <cstdint>

namespace iglesia {

struct BroadcastSummary {
    int totalCount = 0;
    int liveCount = 0;
    int connectingCount = 0;
    int stoppingCount = 0;
    int errorCount = 0;
    double totalBitrateKbps = 0.0;
    qint64 maxUptimeSeconds = 0;
};

class StreamManager : public QObject {
    Q_OBJECT

public:
    explicit StreamManager(QObject *parent = nullptr);
    ~StreamManager() override;

    void loadConfig();
    bool saveConfig();

    PortraitOutput &portrait() { return portrait_; }
    const QList<StreamTarget *> &targets() const { return targets_; }
    StreamTarget *findById(const QString &id) const;

    bool safeModeEnabled() const { return safeModeEnabled_; }
    void setSafeModeEnabled(bool enabled);

    bool globalSyncWithObs() const { return globalSyncWithObs_; }
    bool syncPending() const { return syncPending_; }
    void setGlobalSyncWithObs(bool enabled);

    bool autoCheckUpdates() const { return autoCheckUpdates_; }
    void setAutoCheckUpdates(bool enabled);

    QString skippedUpdateVersion() const { return skippedUpdateVersion_; }
    void setSkippedUpdateVersion(const QString &version);

    UpdateChecker *updateChecker() const { return updateChecker_; }
    bool hasAnyActiveStream() const;
    double totalEstimatedUploadMbps() const;
    int missingKeyCount() const;

    BroadcastSummary summary() const;

    StreamTarget *addTarget(const StreamTargetConfig &config);
    void updateTarget(const QString &id, const StreamTargetConfig &config);
    bool updateStreamKey(const QString &id, const QString &newKey);
    bool moveTarget(const QString &id, int delta);
    StreamTarget *duplicateTarget(const QString &id);
    void removeTarget(const QString &id);

    void startAll();
    void stopAll(bool force = false);

    // Eventos del ciclo de vida de OBS Studio
    void onObsStreamingStarted();
    void onObsStreamingStopping(bool obsAlreadyStopped = false);
    void onObsShutdown();

    bool exportConfig(const QString &filePath, bool includeKeys) const;
    bool importConfig(const QString &filePath, QString &outError);

signals:
    void configSaveFailed();
    void replacingChannels();
    void shuttingDown();
    void targetsChanged();
    void summaryChanged();
    void settingsChanged();

private:
    SuiteGlobalConfig buildSnapshot() const;
    void connectTargetSignals(StreamTarget *target);
    void clearAllTargetsSafely();
    void startSyncedTargetsWithRetry(int attempt, uint64_t epoch);
    void cancelPendingSync();

    PortraitOutput portrait_;
    QList<StreamTarget *> targets_;
    UpdateChecker *updateChecker_ = nullptr;
    bool safeModeEnabled_ = true;
    bool globalSyncWithObs_ = true;
    bool autoCheckUpdates_ = true;
    QString skippedUpdateVersion_;
    uint64_t syncEpoch_ = 0;
    bool syncPending_ = false;
};

} // namespace iglesia
