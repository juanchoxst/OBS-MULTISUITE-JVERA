#include "stream-config.hpp"
#include "platform-presets.hpp"
#include "plugin-macros.hpp"

#include <jvera/core/atomic-json.hpp>
#include <jvera/core/config-migration.hpp>
#include <jvera/core/secret-store.hpp>
#include <obs-module.h>
#include <util/bmem.h>

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSaveFile>
#include <QSet>
#include <QUuid>

namespace iglesia {

namespace {

QString qualityModeToString(QualityMode mode)
{
    switch (mode) {
    case QualityMode::SameAsObs:
        return QStringLiteral("same_as_obs");
    case QualityMode::IndependentBalanced:
        return QStringLiteral("independent_balanced");
    case QualityMode::IndependentHigh:
        return QStringLiteral("independent_high");
    case QualityMode::IndependentCustom:
        return QStringLiteral("independent_custom");
    }
    return QStringLiteral("same_as_obs");
}

QualityMode qualityModeFromString(const QString &value)
{
    if (value == QStringLiteral("independent_balanced"))
        return QualityMode::IndependentBalanced;
    if (value == QStringLiteral("independent_high"))
        return QualityMode::IndependentHigh;
    if (value == QStringLiteral("independent_custom"))
        return QualityMode::IndependentCustom;
    return QualityMode::SameAsObs;
}

QJsonObject targetToJson(const StreamTargetConfig &t, bool includeSecrets, bool encryptLocalSecrets)
{
    QJsonObject obj;
    obj[QStringLiteral("id")] = t.id;
    obj[QStringLiteral("name")] = t.name;
    obj[QStringLiteral("platformId")] = t.platformId;
    obj[QStringLiteral("serverUrl")] = t.serverUrl;
    bool keyEncOk = true;
    bool passEncOk = true;
    const QString keyVal = includeSecrets
                               ? (encryptLocalSecrets ? jvera::core::protectSecretForLocalDisk(t.streamKey, &keyEncOk) : t.streamKey)
                               : QString();
    const QString passVal = includeSecrets
                                ? (encryptLocalSecrets ? jvera::core::protectSecretForLocalDisk(t.password, &passEncOk) : t.password)
                                : QString();
    if (encryptLocalSecrets && (!keyEncOk || !passEncOk)) {
        logWarn("Aviso: DPAPI no pudo cifrar un secreto local para '" + t.name.toStdString() + "'.");
    }
    obj[QStringLiteral("streamKey")] = keyVal;
    obj[QStringLiteral("useAuth")] = t.useAuth;
    obj[QStringLiteral("username")] = includeSecrets ? t.username : QString();
    obj[QStringLiteral("password")] = passVal;
    obj[QStringLiteral("syncWithObs")] = t.syncWithObs;
    obj[QStringLiteral("autoReconnect")] = t.autoReconnect;
    obj[QStringLiteral("reconnectDelaySec")] = t.reconnectDelaySec;
    obj[QStringLiteral("maxReconnectRetries")] = t.maxReconnectRetries;
    obj[QStringLiteral("qualityMode")] = qualityModeToString(t.qualityMode);
    obj[QStringLiteral("videoBitrateKbps")] = t.videoBitrateKbps;
    obj[QStringLiteral("audioBitrateKbps")] = t.audioBitrateKbps;
    obj[QStringLiteral("scaleWidth")] = t.scaleWidth;
    obj[QStringLiteral("scaleHeight")] = t.scaleHeight;
    obj[QStringLiteral("videoEncoderId")] = t.videoEncoderId;
    obj[QStringLiteral("audioTrackIndex")] = t.audioTrackIndex;
    obj[QStringLiteral("keyframeIntervalSec")] = t.keyframeIntervalSec;
    return obj;
}

StreamTargetConfig targetFromJson(const QJsonObject &obj)
{
    StreamTargetConfig t;
    t.id = obj.value(QStringLiteral("id")).toString().trimmed();
    if (t.id.isEmpty()) {
        t.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    }
    t.platformId = obj.value(QStringLiteral("platformId")).toString(QStringLiteral("youtube"));
    const auto preset = findPlatformPreset(t.platformId);
    t.name = obj.value(QStringLiteral("name")).toString(preset.name);
    t.serverUrl = obj.value(QStringLiteral("serverUrl")).toString(preset.defaultServerUrl);
    bool keyOk = true;
    t.streamKey = jvera::core::unprotectSecretFromDisk(obj.value(QStringLiteral("streamKey")).toString(), &keyOk);
    if (!keyOk) {
        logWarn("No se pudo descifrar con DPAPI la clave de transmisión del canal '" + t.name.toStdString() +
                "' (puede haber sido copiado de otro usuario Windows). Deberás pegarla de nuevo.");
    }
    t.useAuth = obj.value(QStringLiteral("useAuth")).toBool(false);
    t.username = obj.value(QStringLiteral("username")).toString();
    bool passOk = true;
    t.password = jvera::core::unprotectSecretFromDisk(obj.value(QStringLiteral("password")).toString(), &passOk);
    if (!passOk) {
        logWarn("No se pudo descifrar con DPAPI la contraseña RTMP del canal '" + t.name.toStdString() + "'.");
    }
    t.syncWithObs = obj.value(QStringLiteral("syncWithObs")).toBool(true);
    t.autoReconnect = obj.value(QStringLiteral("autoReconnect")).toBool(true);
    t.reconnectDelaySec = qBound(2, obj.value(QStringLiteral("reconnectDelaySec")).toInt(5), 60);
    t.maxReconnectRetries = qBound(1, obj.value(QStringLiteral("maxReconnectRetries")).toInt(20), 100);
    t.qualityMode = qualityModeFromString(obj.value(QStringLiteral("qualityMode")).toString());
    t.videoBitrateKbps = qBound(500, obj.value(QStringLiteral("videoBitrateKbps")).toInt(preset.recommendedBitrateKbps), 25000);
    t.audioBitrateKbps = qBound(64, obj.value(QStringLiteral("audioBitrateKbps")).toInt(160), 320);
    t.scaleWidth = qBound(0, obj.value(QStringLiteral("scaleWidth")).toInt(0), 7680) & ~1;
    t.scaleHeight = qBound(0, obj.value(QStringLiteral("scaleHeight")).toInt(0), 7680) & ~1;
    t.videoEncoderId = obj.value(QStringLiteral("videoEncoderId")).toString(QStringLiteral("auto"));
    t.audioTrackIndex = qBound(0, obj.value(QStringLiteral("audioTrackIndex")).toInt(0), 5);
    t.keyframeIntervalSec = qBound(1, obj.value(QStringLiteral("keyframeIntervalSec")).toInt(2), 10);
    return t;
}

bool writeConfigFile(const SuiteGlobalConfig &config,
                     const QString &filePath,
                     bool includeStreamKeys,
                     bool encryptLocalSecrets,
                     bool keepBackup)
{
    QJsonObject root;
    jvera::core::stampConfigMetadata(root, 1, QString::fromUtf8(IGLESIA_PLUGIN_VERSION));
    root[QStringLiteral("suite")] = QStringLiteral("jvera-obs-multisuite");
    root[QStringLiteral("module")] = QStringLiteral("iglesia-multi-rtmp");
    root[QStringLiteral("safeModeEnabled")] = config.safeModeEnabled;
    root[QStringLiteral("globalSyncWithObs")] = config.globalSyncWithObs;
    root[QStringLiteral("autoCheckUpdates")] = config.autoCheckUpdates;
    root[QStringLiteral("skippedUpdateVersion")] = config.skippedUpdateVersion;

    QJsonArray arr;
    for (const auto &target : config.targets) {
        arr.append(targetToJson(target, includeStreamKeys, encryptLocalSecrets));
    }
    root[QStringLiteral("targets")] = arr;

    if (!jvera::core::atomicWriteJson(filePath, root, keepBackup)) {
        logError("Error al confirmar escritura atomica en: " + filePath.toStdString());
        return false;
    }
    return true;
}

bool parseConfig(const QJsonObject &root, SuiteGlobalConfig &outConfig, QString &outError)
{
    if (!root.value("targets").isArray() ||
        (root.contains("module") && root.value("module").toString() != QStringLiteral("iglesia-multi-rtmp"))) {
        outError = QStringLiteral("Selecciona un respaldo de canales Multi-RTMP. Este archivo no corresponde al módulo.");
        return false;
    }
    SuiteGlobalConfig loaded;
    loaded.safeModeEnabled = root.value(QStringLiteral("safeModeEnabled")).toBool(true);
    loaded.globalSyncWithObs = root.value(QStringLiteral("globalSyncWithObs")).toBool(true);
    loaded.autoCheckUpdates = root.value(QStringLiteral("autoCheckUpdates")).toBool(true);
    loaded.skippedUpdateVersion = root.value(QStringLiteral("skippedUpdateVersion")).toString();

    QSet<QString> seenIds;
    const QJsonArray arr = root.value(QStringLiteral("targets")).toArray();
    for (const auto &val : arr) {
        const QJsonObject entry = val.toObject();
        if (entry.value("platformId").toString().trimmed().isEmpty() &&
            entry.value("serverUrl").toString().trimmed().isEmpty()) {
            outError = QStringLiteral("El canal %1 no contiene una plataforma ni un servidor. No se aplicó el respaldo.")
                           .arg(loaded.targets.size() + 1);
            return false;
        }
        StreamTargetConfig t = targetFromJson(entry);
        if (seenIds.contains(t.id))
            t.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
        seenIds.insert(t.id);
        loaded.targets.append(t);
    }

    outError.clear();
    outConfig = loaded;
    return true;
}

} // namespace

StreamTargetConfig StreamTargetConfig::createDefault(const QString &platformId)
{
    const auto preset = findPlatformPreset(platformId);
    StreamTargetConfig cfg;
    cfg.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    cfg.platformId = preset.id;
    cfg.name = preset.name;
    cfg.serverUrl = preset.defaultServerUrl;
    cfg.videoBitrateKbps = preset.recommendedBitrateKbps;
    cfg.qualityMode = QualityMode::SameAsObs;
    cfg.syncWithObs = false;
    cfg.autoReconnect = true;
    return cfg;
}

QString StreamTargetConfig::humanQualitySummary() const
{
    switch (qualityMode) {
    case QualityMode::SameAsObs:
        return QStringLiteral("Automático · Resolución OBS");
    case QualityMode::IndependentBalanced:
        return QStringLiteral("Independiente • 720p • 3.0 Mbps");
    case QualityMode::IndependentHigh:
        return QStringLiteral("Independiente • 1080p • 4.5 Mbps");
    case QualityMode::IndependentCustom: {
        QString res;
        if (scaleWidth > 0 && scaleHeight > 0) {
            res = (scaleWidth < scaleHeight)
                      ? QStringLiteral("Vertical %1×%2").arg(scaleWidth).arg(scaleHeight)
                      : QStringLiteral("%1p").arg(scaleHeight);
        } else {
            res = QStringLiteral("Resolución OBS");
        }
        QString trackTag = (audioTrackIndex > 0)
                               ? QStringLiteral(" • Pista %1").arg(audioTrackIndex + 1)
                               : QString();
        return QStringLiteral("Independiente • %1 • %2 Mbps%3")
            .arg(res, QString::number(videoBitrateKbps / 1000.0, 'f', 1), trackTag);
    }
    }
    return QStringLiteral("Misma señal de OBS");
}

double StreamTargetConfig::estimatedUploadMbps() const
{
    switch (qualityMode) {
    case QualityMode::SameAsObs:
        return (videoBitrateKbps + 128) / 1000.0;
    case QualityMode::IndependentBalanced:
        return 3.2;
    case QualityMode::IndependentHigh:
        return 4.7;
    case QualityMode::IndependentCustom:
        return (videoBitrateKbps + audioBitrateKbps) / 1000.0;
    }
    return 4.5;
}

QString ConfigStore::defaultConfigFilePath()
{
    char *rawPath = obs_module_config_path("iglesia-multi-rtmp.json");
    if (!rawPath) {
        return QDir::homePath() + QStringLiteral("/iglesia-multi-rtmp.json");
    }
    QString path = QString::fromUtf8(rawPath);
    bfree(rawPath);
    return path;
}

SuiteGlobalConfig ConfigStore::load()
{
    return loadFromPath(defaultConfigFilePath());
}

SuiteGlobalConfig ConfigStore::loadFromPath(const QString &path)
{
    SuiteGlobalConfig config;
    QJsonObject rawObj;
    QString err;
    const auto status = jvera::core::readJsonObjectWithStatus(path, rawObj);
    if (status == jvera::core::JsonReadStatus::Ok && parseConfig(rawObj, config, err)) {
        if (jvera::core::createPreUpgradeSnapshot(path, QString::fromUtf8(IGLESIA_PLUGIN_VERSION), rawObj))
            writeConfigFile(config, path, true, true, true);
    } else if (jvera::core::readJsonObjectFromFile(path + QStringLiteral(".bak"), rawObj) &&
               parseConfig(rawObj, config, err)) {
        logWarn("Configuracion Multi-RTMP recuperada desde .bak.");
        // Preserve the known-good backup and never overwrite a temporarily locked file.
        if (status != jvera::core::JsonReadStatus::OpenError)
            jvera::core::atomicWriteJson(path, rawObj, false);
    }
    return config;
}

bool ConfigStore::save(const SuiteGlobalConfig &config)
{
    return writeConfigFile(config, defaultConfigFilePath(), true, /*encryptLocalSecrets=*/true, /*keepBackup=*/true);
}

bool ConfigStore::exportToFile(const SuiteGlobalConfig &config,
                               const QString &filePath,
                               bool includeStreamKeys)
{
    // Nunca cifrar con DPAPI local al exportar un archivo portable para otra PC
    return writeConfigFile(config, filePath, includeStreamKeys, /*encryptLocalSecrets=*/false, /*keepBackup=*/false);
}

bool ConfigStore::importFromFile(const QString &filePath,
                                 SuiteGlobalConfig &outConfig,
                                 QString &outError)
{
    QJsonObject root;
    const auto status = jvera::core::readJsonObjectWithStatus(filePath, root);
    if (status == jvera::core::JsonReadStatus::NotFound || status == jvera::core::JsonReadStatus::OpenError) {
        outError = QStringLiteral("No se pudo abrir el archivo seleccionado.");
        return false;
    }
    if (status != jvera::core::JsonReadStatus::Ok) {
        outError = QStringLiteral("El archivo no tiene un formato JSON válido.");
        return false;
    }

    return parseConfig(root, outConfig, outError);
}

} // namespace iglesia
