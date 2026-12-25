#include "stream-manager.hpp"
#include "plugin-macros.hpp"

#include <obs-frontend-api.h>

#include <QTimer>
#include <QUuid>
#include <algorithm>

namespace iglesia {

StreamManager::StreamManager(QObject *parent)
    : QObject(parent), updateChecker_(new UpdateChecker(this))
{
}

StreamManager::~StreamManager()
{
    stopAll(true);
}

void StreamManager::loadConfig()
{
    stopAll(true);
    qDeleteAll(targets_);
    targets_.clear();

    const SuiteGlobalConfig cfg = ConfigStore::load();
    safeModeEnabled_ = cfg.safeModeEnabled;
    globalSyncWithObs_ = cfg.globalSyncWithObs;
    autoCheckUpdates_ = cfg.autoCheckUpdates;
    skippedUpdateVersion_ = cfg.skippedUpdateVersion;

    for (const auto &targetCfg : cfg.targets) {
        auto *target = new StreamTarget(targetCfg, this);
        connectTargetSignals(target);
        targets_.append(target);
    }

    emit settingsChanged();
    emit targetsChanged();
    emit summaryChanged();

    // Comprobacion silenciosa de actualizaciones 4 segundos despues de cargar OBS
    if (autoCheckUpdates_ && updateChecker_) {
        QTimer::singleShot(4000, this, [this]() {
            if (!hasAnyActiveStream()) {
                updateChecker_->checkForUpdates(false);
            }
        });
    }
}

void StreamManager::saveConfig() const
{
    ConfigStore::save(buildSnapshot());
}

SuiteGlobalConfig StreamManager::buildSnapshot() const
{
    SuiteGlobalConfig cfg;
    cfg.safeModeEnabled = safeModeEnabled_;
    cfg.globalSyncWithObs = globalSyncWithObs_;
    cfg.autoCheckUpdates = autoCheckUpdates_;
    cfg.skippedUpdateVersion = skippedUpdateVersion_;
    for (const auto *t : targets_) {
        cfg.targets.append(t->config());
    }
    return cfg;
}

void StreamManager::connectTargetSignals(StreamTarget *target)
{
    connect(target, &StreamTarget::stateChanged, this, [this](StreamState) {
        emit summaryChanged();
    });
    connect(target, &StreamTarget::telemetryUpdated, this, [this]() {
        emit summaryChanged();
    });
}

StreamTarget *StreamManager::findById(const QString &id) const
{
    for (auto *t : targets_) {
        if (t->config().id == id)
            return t;
    }
    return nullptr;
}

void StreamManager::setSafeModeEnabled(bool enabled)
{
    if (safeModeEnabled_ == enabled)
        return;
    safeModeEnabled_ = enabled;
    saveConfig();
    emit settingsChanged();
}

void StreamManager::setGlobalSyncWithObs(bool enabled)
{
    if (globalSyncWithObs_ == enabled)
        return;
    globalSyncWithObs_ = enabled;
    saveConfig();
    emit settingsChanged();
}

void StreamManager::setAutoCheckUpdates(bool enabled)
{
    if (autoCheckUpdates_ == enabled)
        return;
    autoCheckUpdates_ = enabled;
    saveConfig();
    emit settingsChanged();
}

void StreamManager::setSkippedUpdateVersion(const QString &version)
{
    if (skippedUpdateVersion_ == version)
        return;
    skippedUpdateVersion_ = version;
    saveConfig();
    emit settingsChanged();
}

bool StreamManager::hasAnyActiveStream() const
{
    for (const auto *t : targets_) {
        if (t->isRunning())
            return true;
    }
    return false;
}

double StreamManager::totalEstimatedUploadMbps() const
{
    double total = 0.0;
    for (const auto *t : targets_) {
        total += t->config().estimatedUploadMbps();
    }
    return total;
}

BroadcastSummary StreamManager::summary() const
{
    BroadcastSummary s;
    s.totalCount = targets_.size();
    for (const auto *t : targets_) {
        const auto &tel = t->telemetry();
        switch (tel.state) {
        case StreamState::Live:
            s.liveCount++;
            s.totalBitrateKbps += tel.bitrateKbps;
            s.maxUptimeSeconds = std::max(s.maxUptimeSeconds, tel.uptimeSeconds);
            break;
        case StreamState::Connecting:
        case StreamState::Reconnecting:
            s.connectingCount++;
            break;
        case StreamState::Error:
            s.errorCount++;
            break;
        default:
            break;
        }
    }
    return s;
}

StreamTarget *StreamManager::addTarget(const StreamTargetConfig &config)
{
    StreamTargetConfig copy = config;
    if (copy.id.isEmpty()) {
        copy.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    }
    auto *target = new StreamTarget(copy, this);
    connectTargetSignals(target);
    targets_.append(target);
    saveConfig();
    emit targetsChanged();
    emit summaryChanged();
    return target;
}

void StreamManager::updateTarget(const QString &id, const StreamTargetConfig &config)
{
    StreamTarget *target = findById(id);
    if (!target)
        return;
    StreamTargetConfig updated = config;
    updated.id = id;
    target->updateConfig(updated);
    saveConfig();
    emit summaryChanged();
}

StreamTarget *StreamManager::duplicateTarget(const QString &id)
{
    StreamTarget *orig = findById(id);
    if (!orig)
        return nullptr;
    StreamTargetConfig copy = orig->config();
    copy.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    copy.name = orig->config().name + QStringLiteral(" (copia)");
    return addTarget(copy);
}

void StreamManager::removeTarget(const QString &id)
{
    for (int i = 0; i < targets_.size(); ++i) {
        if (targets_[i]->config().id == id) {
            StreamTarget *t = targets_.takeAt(i);
            t->stop(true);
            t->deleteLater();
            saveConfig();
            emit targetsChanged();
            emit summaryChanged();
            return;
        }
    }
}

void StreamManager::startAll()
{
    for (auto *t : targets_) {
        if (!t->isRunning()) {
            t->start();
        }
    }
}

void StreamManager::stopAll(bool force)
{
    for (auto *t : targets_) {
        if (t->isRunning()) {
            t->stop(force);
        }
    }
}

void StreamManager::onObsStreamingStarted()
{
    if (!globalSyncWithObs_)
        return;

    logInfo("OBS inicio transmision principal -> esperando encoders principales para canales sincronizados...");
    startSyncedTargetsWithRetry(0);
}

void StreamManager::startSyncedTargetsWithRetry(int attempt)
{
    if (!globalSyncWithObs_ || !obs_frontend_streaming_active())
        return;

    bool obsEncodersReady = false;
    if (obs_output_t *mainOut = obs_frontend_get_streaming_output()) {
        obsEncodersReady = obs_output_active(mainOut) &&
                           obs_output_get_video_encoder(mainOut) != nullptr &&
                           obs_output_get_audio_encoder(mainOut, 0) != nullptr;
        obs_output_release(mainOut);
    }

    if (!obsEncodersReady && attempt < 12) {
        QTimer::singleShot(350, this, [this, attempt]() {
            startSyncedTargetsWithRetry(attempt + 1);
        });
        return;
    }

    for (auto *t : targets_) {
        if (t->config().syncWithObs && !t->isRunning()) {
            t->start();
        }
    }
}

void StreamManager::onObsStreamingStopping()
{
    logInfo("OBS deteniendo transmision principal -> deteniendo canales enlazados...");
    for (auto *t : targets_) {
        if (!t->isRunning())
            continue;
        // Cualquier canal que comparta codificadores de OBS o este sincronizado debe detenerse limpio
        if (t->usesSharedObsEncoders() || (globalSyncWithObs_ && t->config().syncWithObs)) {
            t->stop(false);
        }
    }
}

void StreamManager::onObsShutdown()
{
    logInfo("Cierre de OBS detectado -> deteniendo todas las transmisiones activas...");
    stopAll(true);
}

bool StreamManager::exportConfig(const QString &filePath, bool includeKeys) const
{
    return ConfigStore::exportToFile(buildSnapshot(), filePath, includeKeys);
}

bool StreamManager::importConfig(const QString &filePath, QString &outError)
{
    SuiteGlobalConfig imported;
    if (!ConfigStore::importFromFile(filePath, imported, outError)) {
        return false;
    }

    stopAll(true);
    qDeleteAll(targets_);
    targets_.clear();

    safeModeEnabled_ = imported.safeModeEnabled;
    globalSyncWithObs_ = imported.globalSyncWithObs;
    for (const auto &tCfg : imported.targets) {
        auto *t = new StreamTarget(tCfg, this);
        connectTargetSignals(t);
        targets_.append(t);
    }

    saveConfig();
    emit settingsChanged();
    emit targetsChanged();
    emit summaryChanged();
    return true;
}

} // namespace iglesia
