#pragma once

#include <QList>
#include <QString>

namespace iglesia {

enum class QualityMode {
    SameAsObs = 0,           // Comparte codificadores solo en el inicio sincronizado
    IndependentBalanced = 1, // 720p @ 3000 kbps (ideal Facebook / internet moderado)
    IndependentHigh = 2,     // 1080p @ 4500 kbps (alta calidad independiente)
    IndependentCustom = 3    // Parametros elegidos por el usuario
};

struct StreamTargetConfig {
    QString id;
    QString name;
    QString platformId = QStringLiteral("youtube");
    QString serverUrl = QStringLiteral("rtmp://a.rtmp.youtube.com/live2");
    QString streamKey;

    bool useAuth = false;
    QString username;
    QString password;

    bool syncWithObs = false;
    bool autoReconnect = true;
    int reconnectDelaySec = 5;
    int maxReconnectRetries = 20;

    QualityMode qualityMode = QualityMode::SameAsObs;
    int videoBitrateKbps = 4500;
    int audioBitrateKbps = 160;
    int scaleWidth = 0;  // 0 = mantener resolucion de salida de OBS
    int scaleHeight = 0;
    QString videoEncoderId = QStringLiteral("auto");
    int audioTrackIndex = 0;
    int keyframeIntervalSec = 2;

    static StreamTargetConfig createDefault(const QString &platformId = QStringLiteral("youtube"));
    bool isVertical() const {
        return qualityMode == QualityMode::IndependentCustom && scaleWidth > 0 && scaleHeight > scaleWidth;
    }
    QString humanQualitySummary() const;
    double estimatedUploadMbps() const;
};

struct SuiteGlobalConfig {
    bool safeModeEnabled = true;
    bool globalSyncWithObs = true;
    bool autoCheckUpdates = true;
    QString skippedUpdateVersion;
    QList<StreamTargetConfig> targets;
};

class ConfigStore {
public:
    static QString defaultConfigFilePath();
    static SuiteGlobalConfig load();
    static SuiteGlobalConfig loadFromPath(const QString &path);
    static bool save(const SuiteGlobalConfig &config);

    static bool exportToFile(const SuiteGlobalConfig &config,
                             const QString &filePath,
                             bool includeStreamKeys = true);
    static bool importFromFile(const QString &filePath,
                               SuiteGlobalConfig &outConfig,
                               QString &outError);
};

} // namespace iglesia
