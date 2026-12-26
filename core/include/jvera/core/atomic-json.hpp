#pragma once

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QMutex>
#include <QMutexLocker>
#include <QSaveFile>
#include <QString>
#include <QThread>

namespace jvera::core {

enum class JsonReadStatus {
    Ok,
    NotFound,
    OpenError,
    ParseError
};

namespace detail {
inline QMutex &atomicJsonMutex()
{
    static QMutex m;
    return m;
}

inline bool writeSaveFileWithRetry(const QString &targetPath, const QByteArray &bytes)
{
    for (int attempt = 0; attempt < 4; ++attempt) {
        QSaveFile f(targetPath);
        if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            if (f.write(bytes) == bytes.size() && f.commit()) {
                return true;
            }
            f.cancelWriting();
        }
        if (attempt < 3) {
            QThread::msleep(15);
        }
    }
    return false;
}
} // namespace detail

inline JsonReadStatus readJsonObjectWithStatus(const QString &filePath, QJsonObject &out)
{
    QFile f(filePath);
    if (!f.exists()) {
        return JsonReadStatus::NotFound;
    }
    if (!f.open(QIODevice::ReadOnly)) {
        return JsonReadStatus::OpenError;
    }
    const QByteArray raw = f.readAll();
    f.close();
    QJsonParseError err{};
    const QJsonDocument doc = QJsonDocument::fromJson(raw, &err);
    if (err.error != QJsonParseError::NoError || !doc.isObject()) {
        return JsonReadStatus::ParseError;
    }
    out = doc.object();
    return JsonReadStatus::Ok;
}

inline bool readJsonObjectFromFile(const QString &filePath, QJsonObject &out)
{
    return readJsonObjectWithStatus(filePath, out) == JsonReadStatus::Ok;
}

// Escritura atómica resistente a cortes de energía (QSaveFile + copia .bak atómica verificada)
inline bool atomicWriteJson(const QString &filePath, const QJsonObject &obj, bool keepBackup = true)
{
    QMutexLocker locker(&detail::atomicJsonMutex());
    QDir().mkpath(QFileInfo(filePath).absolutePath());

    if (keepBackup && QFile::exists(filePath)) {
        // Solo actualizar .bak si el archivo actual es JSON válido (evita pisar un .bak bueno con datos corruptos)
        QJsonObject existing;
        if (readJsonObjectWithStatus(filePath, existing) == JsonReadStatus::Ok) {
            const QString bak = filePath + QStringLiteral(".bak");
            const QByteArray existingBytes = QJsonDocument(existing).toJson(QJsonDocument::Indented);
            detail::writeSaveFileWithRetry(bak, existingBytes);
        }
    }

    const QByteArray bytes = QJsonDocument(obj).toJson(QJsonDocument::Indented);
    return detail::writeSaveFileWithRetry(filePath, bytes);
}

// Lee el archivo principal y, si se corrompió por corte de luz (ParseError/NotFound), recupera desde .bak.
// Nunca sobrescribe el archivo principal si hubo un error transitorio de bloqueo (OpenError).
inline bool readJsonWithBackupFallback(const QString &filePath, QJsonObject &out, bool *recoveredFromBackup = nullptr)
{
    if (recoveredFromBackup)
        *recoveredFromBackup = false;

    const JsonReadStatus status = readJsonObjectWithStatus(filePath, out);
    if (status == JsonReadStatus::Ok) {
        return true;
    }
    if (status == JsonReadStatus::OpenError) {
        // Archivo temporalmente bloqueado (ej. antivirus): leer .bak en memoria SIN pisar el archivo principal
        return readJsonObjectWithStatus(filePath + QStringLiteral(".bak"), out) == JsonReadStatus::Ok;
    }

    const QString bakPath = filePath + QStringLiteral(".bak");
    if (readJsonObjectWithStatus(bakPath, out) == JsonReadStatus::Ok) {
        if (recoveredFromBackup)
            *recoveredFromBackup = true;
        atomicWriteJson(filePath, out, false);
        return true;
    }
    return false;
}

} // namespace jvera::core
