#pragma once

#include <jvera/core/atomic-json.hpp>
#include <jvera/core/suite-backup.hpp>

#include <QDateTime>
#include <QDir>
#include <QJsonObject>
#include <QString>

namespace jvera::core {

inline QString sharedBrandFilePath(const QString &activeModuleConfigDir = QString())
{
    return obsPluginConfigRoot(activeModuleConfigDir) + QStringLiteral("/jvera-shared/shared-brand.json");
}

inline QJsonObject loadSharedBrand(const QString &activeModuleConfigDir = QString())
{
    QJsonObject obj;
    if (!readJsonObjectFromFile(sharedBrandFilePath(activeModuleConfigDir), obj)) {
        return QJsonObject();
    }
    return obj;
}

inline bool saveSharedBrand(const QJsonObject &brand, const QString &activeModuleConfigDir = QString())
{
    if (brand.isEmpty()) return false;
    QJsonObject clean;
    auto copyIfPresent = [&](const char *key) {
        const QString k = QString::fromUtf8(key);
        if (brand.contains(k) && brand.value(k).isString()) {
            const QString val = brand.value(k).toString().trimmed();
            if (!val.isEmpty()) clean[k] = val;
        }
    };
    copyIfPresent("churchName");
    copyIfPresent("primary");
    copyIfPresent("accent");
    copyIfPresent("bg");
    copyIfPresent("text");
    copyIfPresent("textMuted");
    copyIfPresent("font");
    copyIfPresent("logoUrl");
    copyIfPresent("logoDiskPath");
    if (clean.isEmpty()) return false;

    // Preservar campos existentes que el modulo emisor no haya sobreescrito
    QJsonObject merged = loadSharedBrand(activeModuleConfigDir);
    for (auto it = clean.begin(); it != clean.end(); ++it) {
        merged[it.key()] = it.value();
    }
    merged[QStringLiteral("updatedAt")] = QDateTime::currentDateTimeUtc().toString(Qt::ISODate);
    return atomicWriteJson(sharedBrandFilePath(activeModuleConfigDir), merged, false);
}

} // namespace jvera::core
