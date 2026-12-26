#pragma once

#include <jvera/core/atomic-json.hpp>

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include <QString>

#include <atomic>

namespace jvera::core {

namespace detail {
inline QJsonObject redactSecretsForSnapshot(const QJsonObject &obj)
{
    QJsonObject copy = obj;
    if (copy.contains(QStringLiteral("targets")) && copy.value(QStringLiteral("targets")).isArray()) {
        QJsonArray arr = copy.value(QStringLiteral("targets")).toArray();
        for (int i = 0; i < arr.size(); ++i) {
            QJsonObject t = arr[i].toObject();
            const QString key = t.value(QStringLiteral("streamKey")).toString();
            if (!key.isEmpty() && !key.startsWith(QStringLiteral("dpapi:"))) {
                t[QStringLiteral("streamKey")] = QStringLiteral("[REDACTED_LEGACY_SNAPSHOT]");
            }
            const QString pass = t.value(QStringLiteral("password")).toString();
            if (!pass.isEmpty() && !pass.startsWith(QStringLiteral("dpapi:"))) {
                t[QStringLiteral("password")] = QStringLiteral("[REDACTED_LEGACY_SNAPSHOT]");
            }
            arr[i] = t;
        }
        copy[QStringLiteral("targets")] = arr;
    }
    if (copy.contains(QStringLiteral("pin"))) {
        copy[QStringLiteral("pin")] = QStringLiteral("[REDACTED]");
    }
    return copy;
}
} // namespace detail

// Antes de que una versión nueva modifique un archivo de configuración del usuario,
// guarda automáticamente una copia sanitizada en <configDir>/snapshots/ (conserva los últimos 5).
inline bool createPreUpgradeSnapshot(const QString &filePath,
                                     const QString &currentSuiteVersion,
                                     const QJsonObject &loadedObj)
{
    const QString prevVer = loadedObj.value(QStringLiteral("suiteVersion")).toString().trimmed();
    if (!prevVer.isEmpty() && prevVer == currentSuiteVersion) {
        return false; // Misma versión, no hace falta snapshot
    }

    const QFileInfo fi(filePath);
    if (!fi.exists()) {
        return false;
    }

    const QString snapDir = fi.absolutePath() + QStringLiteral("/snapshots");
    QDir().mkpath(snapDir);

    static std::atomic<uint32_t> sSeq{0};
    const uint32_t seq = ++sSeq;

    QString safeVer = currentSuiteVersion;
    safeVer.replace(QRegularExpression(QStringLiteral(R"([^0-9A-Za-z._\-])")), QStringLiteral("_"));
    const QString stamp = QDateTime::currentDateTimeUtc().toString(QStringLiteral("yyyyMMdd-HHmmss-zzz"));
    const QString snapName = QStringLiteral("pre-%1-v%2-%3-%4")
                                 .arg(stamp, safeVer)
                                 .arg(seq, 3, 10, QLatin1Char('0'))
                                 .arg(fi.fileName());
    const QString snapPath = snapDir + QLatin1Char('/') + snapName;

    // Escribir versión sanitizada (jamás deja claves RTMP o PINs legacy en texto plano dentro de snapshots/)
    const QJsonObject safeObj = detail::redactSecretsForSnapshot(loadedObj);
    const bool written = atomicWriteJson(snapPath, safeObj, false);

    // Mantener solo los últimos 5 snapshots exactos de este archivo ordenados por nombre (timestamp UTC)
    QDir dir(snapDir);
    const QString suffix = QLatin1Char('-') + fi.fileName();
    const auto allFiles = dir.entryInfoList(QStringList{QStringLiteral("pre-*")}, QDir::Files, QDir::Name | QDir::Reversed);
    int kept = 0;
    for (const QFileInfo &entry : allFiles) {
        if (!entry.fileName().endsWith(suffix)) {
            continue;
        }
        kept++;
        if (kept > 5) {
            QFile::remove(entry.absoluteFilePath());
        }
    }

    return written;
}

inline bool isNewerSchemaVersion(const QJsonObject &loadedObj, int supportedSchemaVersion)
{
    const int loadedSchema = loadedObj.value(QStringLiteral("schemaVersion")).toInt(0);
    return loadedSchema > supportedSchemaVersion;
}

inline void stampConfigMetadata(QJsonObject &obj, int schemaVersion, const QString &suiteVersion)
{
    // No degradar schemaVersion si el archivo provenía de una versión superior
    const int existing = obj.value(QStringLiteral("schemaVersion")).toInt(0);
    obj[QStringLiteral("schemaVersion")] = qMax(existing, schemaVersion);
    obj[QStringLiteral("suiteVersion")] = suiteVersion;
}

} // namespace jvera::core
