#include "stream-config.hpp"
#include "platform-presets.hpp"
#include "plugin-macros.hpp"

#include <obs-module.h>
#include <util/bmem.h>

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSaveFile>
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

QJsonObject targetToJson(const StreamTargetConfig &t, bool includeSecrets)
{
    QJsonObject obj;
    obj[QStringLiteral("id")] = t.id;
    obj[QStringLiteral("name")] = t.name;
    obj[QStringLiteral("platformId")] = t.platformId;
    obj[QStringLiteral("serverUrl")] = t.serverUrl;
    obj[QStringLiteral("streamKey")] = includeSecrets ? t.streamKey : QString();
    obj[QStringLiteral("useAuth")] = t.useAuth;
    obj[QStringLiteral("username")] = includeSecrets ? t.username : QString();
    obj[QStringLiteral("password")] = includeSecrets ? t.password : QString();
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
    t.id = obj.value(QStringLiteral("id")).toString();
    if (t.id.isEmpty()) {
        t.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    }
    t.platformId = obj.value(QStringLiteral("platformId")).toString(QStringLiteral("youtube"));
    const auto preset = findPlatformPreset(t.platformId);
    t.name = obj.value(QStringLiteral("name")).toString(preset.name);
    t.serverUrl = obj.value(QStringLiteral("serverUrl")).toString(preset.defaultServerUrl);
    t.streamKey = obj.value(QStringLiteral("streamKey")).toString();
    t.useAuth = obj.value(QStringLiteral("useAuth")).toBool(false);
    t.username = obj.value(QStringLiteral("username")).toString();
    t.password = obj.value(QStringLiteral("password")).toString();
    t.syncWithObs = obj.value(QStringLiteral("syncWithObs")).toBool(true);
    t.autoReconnect = obj.value(QStringLiteral("autoReconnect")).toBool(true);
    t.reconnectDelaySec = qBound(2, obj.value(QStringLiteral("reconnectDelaySec")).toInt(5), 60);
    t.maxReconnectRetries = qBound(0, obj.value(QStringLiteral("maxReconnectRetries")).toInt(20), 100);
    t.qualityMode = qualityModeFromString(obj.value(QStringLiteral("qualityMode")).toString());
    t.videoBitrateKbps = qBound(500, obj.value(QStringLiteral("videoBitrateKbps")).toInt(preset.recommendedBitrateKbps), 25000);
    t.audioBitrateKbps = qBound(64, obj.value(QStringLiteral("audioBitrateKbps")).toInt(160), 320);
    t.scaleWidth = qMax(0, obj.value(QStringLiteral("scaleWidth")).toInt(0));
    t.scaleHeight = qMax(0, obj.value(QStringLiteral("scaleHeight")).toInt(0));
    t.videoEncoderId = obj.value(QStringLiteral("videoEncoderId")).toString(QStringLiteral("auto"));
    t.audioTrackIndex = qBound(0, obj.value(QStringLiteral("audioTrackIndex")).toInt(0), 5);
    t.keyframeIntervalSec = qBound(1, obj.value(QStringLiteral("keyframeIntervalSec")).toInt(2), 10);
    return t;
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
    cfg.syncWithObs = true;
    cfg.autoReconnect = true;
    return cfg;
}

QString StreamTargetConfig::humanQualitySummary() const
{
    switch (qualityMode) {
    case QualityMode::SameAsObs:
        return QStringLiteral("Misma senal de OBS (0% CPU extra)");
    case QualityMode::IndependentBalanced:
        return QStringLiteral("Independiente • 720p • 3.0 Mbps");
    case QualityMode::IndependentHigh:
        return QStringLiteral("Independiente • 1080p • 4.5 Mbps");
    case QualityMode::IndependentCustom: {
        QString res = (scaleWidth > 0 && scaleHeight > 0)
                          ? QStringLiteral("%1p").arg(scaleHeight)
                          : QStringLiteral("Resolucion OBS");
        return QStringLiteral("Independiente • %1 • %2 Mbps")
            .arg(res)
            .arg(QString::number(videoBitrateKbps / 1000.0, 'f', 1));
    }
    }
    return QStringLiteral("Misma senal de OBS");
}

double StreamTargetConfig::estimatedUploadMbps() const
{
    switch (qualityMode) {
    case QualityMode::SameAsObs:
        return 5.0; // Referencia estimada cuando sigue la configuracion de OBS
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
    SuiteGlobalConfig config;
    QString err;
    const QString path = defaultConfigFilePath();
    if (QFile::exists(path) && importFromFile(path, config, err)) {
        return config;
    }

    // Respaldo automatico .bak si un corte de luz dano el JSON principal
    const QString bakPath = path + QStringLiteral(".bak");
    if (QFile::exists(bakPath)) {
        QString bakErr;
        if (importFromFile(bakPath, config, bakErr)) {
            logWarn("Archivo principal danado; configuracion recuperada automaticamente desde .bak.");
            save(config);
            return config;
        }
    }

    if (!err.isEmpty()) {
        logWarn("No se pudo cargar configuracion guardada: " + err.toStdString());
    }
    return config;
}

bool ConfigStore::save(const SuiteGlobalConfig &config)
{
    const QString path = defaultConfigFilePath();
    if (QFile::exists(path)) {
        const QString bakPath = path + QStringLiteral(".bak");
        QFile::remove(bakPath);
        QFile::copy(path, bakPath);
    }
    return exportToFile(config, path, true);
}

bool ConfigStore::exportToFile(const SuiteGlobalConfig &config,
                               const QString &filePath,
                               bool includeStreamKeys)
{
    QFileInfo info(filePath);
    QDir().mkpath(info.absolutePath());

    QJsonObject root;
    root[QStringLiteral("schemaVersion")] = 1;
    root[QStringLiteral("suite")] = QStringLiteral("jvera-obs-multisuite");
    root[QStringLiteral("module")] = QStringLiteral("iglesia-multi-rtmp");
    root[QStringLiteral("safeModeEnabled")] = config.safeModeEnabled;
    root[QStringLiteral("globalSyncWithObs")] = config.globalSyncWithObs;
    root[QStringLiteral("autoCheckUpdates")] = config.autoCheckUpdates;
    root[QStringLiteral("skippedUpdateVersion")] = config.skippedUpdateVersion;

    QJsonArray arr;
    for (const auto &target : config.targets) {
        arr.append(targetToJson(target, includeStreamKeys));
    }
    root[QStringLiteral("targets")] = arr;

    // Escritura atomica con QSaveFile (previene corrupcion de 0 bytes ante cortes de energia)
    QSaveFile file(filePath);
    if (!file.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        logError("No se pudo abrir el archivo atomico para guardar: " + filePath.toStdString());
        return false;
    }

    const QJsonDocument doc(root);
    const QByteArray payload = doc.toJson(QJsonDocument::Indented);
    if (file.write(payload) != payload.size() || !file.commit()) {
        logError("Error al confirmar escritura atomica en: " + filePath.toStdString());
        return false;
    }
    return true;
}

bool ConfigStore::importFromFile(const QString &filePath,
                                 SuiteGlobalConfig &outConfig,
                                 QString &outError)
{
    QFile file(filePath);
    if (!file.open(QIODevice::ReadOnly)) {
        outError = QStringLiteral("No se pudo abrir el archivo seleccionado.");
        return false;
    }

    QJsonParseError parseError{};
    const QJsonDocument doc = QJsonDocument::fromJson(file.readAll(), &parseError);
    file.close();

    if (parseError.error != QJsonParseError::NoError || !doc.isObject()) {
        outError = QStringLiteral("El archivo no tiene un formato JSON valido.");
        return false;
    }

    const QJsonObject root = doc.object();
    SuiteGlobalConfig loaded;
    loaded.safeModeEnabled = root.value(QStringLiteral("safeModeEnabled")).toBool(true);
    loaded.globalSyncWithObs = root.value(QStringLiteral("globalSyncWithObs")).toBool(true);
    loaded.autoCheckUpdates = root.value(QStringLiteral("autoCheckUpdates")).toBool(true);
    loaded.skippedUpdateVersion = root.value(QStringLiteral("skippedUpdateVersion")).toString();

    const QJsonArray arr = root.value(QStringLiteral("targets")).toArray();
    for (const auto &val : arr) {
        if (val.isObject()) {
            loaded.targets.append(targetFromJson(val.toObject()));
        }
    }

    outConfig = loaded;
    return true;
}

} // namespace iglesia
