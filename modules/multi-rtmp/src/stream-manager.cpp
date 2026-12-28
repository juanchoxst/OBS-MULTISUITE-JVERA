#include "stream-manager.hpp"
#include "plugin-macros.hpp"

#include <obs-frontend-api.h>

#include <QTimer>
#include <QUuid>
#include <algorithm>
#include <utility>

namespace iglesia {

StreamManager::StreamManager(QObject *parent)
    : QObject(parent), updateChecker_(new UpdateChecker(this))
{
}

StreamManager::~StreamManager()
{
    clearAllTargetsSafely();
}

void StreamManager::clearAllTargetsSafely()
{
    ++syncEpoch_;
    syncPending_ = false;
    portrait_.setPan(50);
    // Extraer la lista a variable local ANTES de destruir objetos para eliminar UAF si se dispara alguna señal
    QList<StreamTarget *> oldTargets = std::exchange(targets_, {});
    for (StreamTarget *t : oldTargets) {
        if (!t) continue;
        t->blockSignals(true);
        t->disconnect(this);
        t->stop(true);
    }
    qDeleteAll(oldTargets);
}

void StreamManager::loadConfig()
{
    emit replacingChannels();
    clearAllTargetsSafely();

    const SuiteGlobalConfig cfg = ConfigStore::load();
    safeModeEnabled_ = cfg.safeModeEnabled;
    globalSyncWithObs_ = cfg.globalSyncWithObs;
    autoCheckUpdates_ = cfg.autoCheckUpdates;
    skippedUpdateVersion_ = cfg.skippedUpdateVersion;

    for (const auto &targetCfg : cfg.targets) {
        auto *target = new StreamTarget(targetCfg, portrait_, this);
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

bool StreamManager::saveConfig()
{
    if (ConfigStore::save(buildSnapshot())) return true;
    logWarn("No se pudo guardar la configuracion de Multi-RTMP.");
    emit configSaveFailed();
    return false;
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
    cancelPendingSync();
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

int StreamManager::missingKeyCount() const
{
    int missing = 0;
    for (const auto *t : targets_) {
        const auto &cfg = t->config();
        if (cfg.streamKey.trimmed().isEmpty() && cfg.platformId != QStringLiteral("church_web")) {
            missing++;
        }
    }
    return missing;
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
        case StreamState::Stopping:
            s.stoppingCount++;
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
    if (copy.id.isEmpty() || findById(copy.id) != nullptr) {
        copy.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    }
    auto *target = new StreamTarget(copy, portrait_, this);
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
    if (!target || target->isRunning())
        return;
    StreamTargetConfig updated = config;
    updated.id = id;
    target->updateConfig(updated);
    saveConfig();
    emit summaryChanged();
}

bool StreamManager::updateStreamKey(const QString &id, const QString &newKey)
{
    StreamTarget *target = findById(id);
    if (!target || target->isRunning())
        return false;
    const auto previous = target->config();
    StreamTargetConfig updated = previous;
    updated.streamKey = newKey.trimmed();
    target->updateConfig(updated);
    if (!ConfigStore::save(buildSnapshot())) {
        target->updateConfig(previous);
        return false;
    }
    emit summaryChanged();
    return true;
}

bool StreamManager::moveTarget(const QString &id, int delta)
{
    if (delta == 0)
        return false;
    int idx = -1;
    for (int i = 0; i < targets_.size(); ++i) {
        if (targets_[i]->config().id == id) {
            idx = i;
            break;
        }
    }
    if (idx < 0)
        return false;
    const int newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= targets_.size())
        return false;

    targets_.move(idx, newIdx);
    saveConfig();
    emit targetsChanged();
    emit summaryChanged();
    return true;
}

StreamTarget *StreamManager::duplicateTarget(const QString &id)
{
    StreamTarget *orig = findById(id);
    if (!orig)
        return nullptr;
    StreamTargetConfig copy = orig->config();
    copy.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    copy.name = orig->config().name + QStringLiteral(" (copia)");
    copy.streamKey.clear();
    copy.syncWithObs = false;
    return addTarget(copy);
}

void StreamManager::removeTarget(const QString &id)
{
    for (int i = 0; i < targets_.size(); ++i) {
        if (targets_[i]->config().id == id) {
            StreamTarget *t = targets_.takeAt(i);
            t->blockSignals(true);
            t->disconnect(this);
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

void StreamManager::cancelPendingSync()
{
    ++syncEpoch_;
    if (std::exchange(syncPending_, false)) emit summaryChanged();
}

void StreamManager::stopAll(bool force)
{
    cancelPendingSync();
    for (auto *t : targets_) {
        if (t->isRunning() && (force || t->state() != StreamState::Stopping)) {
            t->stop(force);
        }
    }
}

void StreamManager::onObsStreamingStarted()
{
    if (!globalSyncWithObs_)
        return;

    const uint64_t epoch = ++syncEpoch_;
    logInfo("OBS inicio transmision principal -> esperando encoders principales para canales sincronizados...");
    startSyncedTargetsWithRetry(0, epoch);
}

void StreamManager::startSyncedTargetsWithRetry(int attempt, uint64_t epoch)
{
    if (epoch != syncEpoch_) return;
    if (!globalSyncWithObs_ || !obs_frontend_streaming_active() ||
        std::none_of(targets_.cbegin(), targets_.cend(), [](const auto *t) {
            return t->config().syncWithObs && !t->isRunning();
        })) {
        cancelPendingSync();
        return;
    }

    bool obsEncodersReady = false;
    if (obs_output_t *mainOut = obs_frontend_get_streaming_output()) {
        obsEncodersReady = obs_output_active(mainOut) &&
                           obs_output_get_video_encoder(mainOut) != nullptr &&
                           obs_output_get_audio_encoder(mainOut, 0) != nullptr;
        obs_output_release(mainOut);
    }

    if (!obsEncodersReady && attempt < 30) {
        if (!std::exchange(syncPending_, true)) emit summaryChanged();
        QTimer::singleShot(350, this, [this, attempt, epoch]() {
            startSyncedTargetsWithRetry(attempt + 1, epoch);
        });
        return;
    }

    if (std::exchange(syncPending_, false)) emit summaryChanged();
    if (!obsEncodersReady) {
        logWarn("Los encoders principales de OBS tardaron demasiado (>10s); se comprobara cada canal.");
    }

    for (auto *t : targets_) {
        if (epoch != syncEpoch_) return;
        if (!t->config().syncWithObs || t->isRunning()) continue;
        t->start(true);
    }
}

void StreamManager::onObsStreamingStopping(bool obsAlreadyStopped)
{
    cancelPendingSync();
    logInfo(obsAlreadyStopped
                ? "OBS finalizo transmision principal -> asegurando cierre de canales enlazados..."
                : "OBS deteniendo transmision principal -> deteniendo canales enlazados...");
    for (auto *t : targets_) {
        if (!t->isRunning())
            continue;
        if (!t->startedByObs()) continue;
        if (obsAlreadyStopped && t->usesSharedObsEncoders())
            t->stop(true);
        else if (t->state() != StreamState::Stopping)
            t->stop(false);
    }
}

void StreamManager::onObsShutdown()
{
    emit shuttingDown();
    logInfo("Cierre de OBS detectado -> deteniendo todas las transmisiones activas...");
    stopAll(true);
}

bool StreamManager::exportConfig(const QString &filePath, bool includeKeys) const
{
    return ConfigStore::exportToFile(buildSnapshot(), filePath, includeKeys);
}

bool StreamManager::importConfig(const QString &filePath, QString &outError)
{
    if (hasAnyActiveStream()) {
        outError = QStringLiteral("Espera a que todos los canales terminen de detenerse antes de restaurar.");
        return false;
    }
    SuiteGlobalConfig imported;
    if (!ConfigStore::importFromFile(filePath, imported, outError)) {
        return false;
    }

    if (imported.targets.isEmpty() && !targets_.isEmpty()) {
        outError = QStringLiteral("El respaldo está vacío. Se conservaron los canales actuales.");
        return false;
    }
    if (!ConfigStore::save(imported)) {
        outError = QStringLiteral("No se pudo guardar el respaldo. Se conservaron los canales actuales.");
        return false;
    }
    emit replacingChannels();
    clearAllTargetsSafely();

    autoCheckUpdates_ = imported.autoCheckUpdates;
    skippedUpdateVersion_ = imported.skippedUpdateVersion;
    safeModeEnabled_ = imported.safeModeEnabled;
    globalSyncWithObs_ = imported.globalSyncWithObs;
    for (const auto &tCfg : imported.targets) {
        auto *t = new StreamTarget(tCfg, portrait_, this);
        connectTargetSignals(t);
        targets_.append(t);
    }

    emit settingsChanged();
    emit targetsChanged();
    emit summaryChanged();
    return true;
}

} // namespace iglesia
