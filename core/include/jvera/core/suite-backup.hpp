#pragma once

#include <jvera/core/atomic-json.hpp>
#include <jvera/core/secret-store.hpp>
#include <jvera/core/suite-meta.hpp>

#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QStandardPaths>
#include <QString>

#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <bcrypt.h>
#endif

namespace jvera::core {

// Devuelve la carpeta raíz de configuraciones de plugins de OBS Studio.
// Si se proporciona activeModuleConfigDir (obtenido vía obs_module_config_path("")),
// funciona automáticamente en Windows Roaming, OBS Portable Mode, macOS y Linux.
inline QString obsPluginConfigRoot(const QString &activeModuleConfigDir = QString())
{
    const QString cleanedMod = QDir::cleanPath(activeModuleConfigDir.trimmed());
    if (!cleanedMod.isEmpty()) {
        QDir d(cleanedMod);
        if (d.cdUp()) {
            return QDir::cleanPath(d.absolutePath());
        }
    }
#ifdef _WIN32
    // OBS Studio en Windows usa %APPDATA%\obs-studio\plugin_config (Roaming), NO GenericConfigLocation (Local)!
    const QString roaming = qEnvironmentVariable("APPDATA");
    if (!roaming.isEmpty()) {
        return QDir::cleanPath(roaming + QStringLiteral("/obs-studio/plugin_config"));
    }
    const QString appData = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
    if (!appData.isEmpty()) {
        QDir d(appData);
        if (d.cdUp()) {
            return QDir::cleanPath(d.absolutePath() + QStringLiteral("/obs-studio/plugin_config"));
        }
    }
#endif
    const QString cfgBase = QStandardPaths::writableLocation(QStandardPaths::GenericConfigLocation);
    return QDir::cleanPath(cfgBase + QStringLiteral("/obs-studio/plugin_config"));
}

namespace detail {

inline void sanitizeServerConfigForTransfer(QJsonObject &obj)
{
    // Nunca exportar ni importar PINs Wi-Fi ni activar LAN silenciosamente desde un archivo de respaldo
    obj.remove(QStringLiteral("pin"));
    obj[QStringLiteral("allowLan")] = false;
}

#ifdef _WIN32
inline bool deriveAes256KeyPbkdf2(const QString &passphrase,
                                  const QByteArray &salt,
                                  quint32 iterations,
                                  QByteArray &outKey)
{
    BCRYPT_ALG_HANDLE hHash = nullptr;
    if (!BCRYPT_SUCCESS(BCryptOpenAlgorithmProvider(&hHash, BCRYPT_SHA256_ALGORITHM, nullptr, BCRYPT_ALG_HANDLE_HMAC_FLAG))) {
        return false;
    }
    QByteArray pwdBytes = passphrase.toUtf8();
    outKey.resize(32);
    const NTSTATUS st = BCryptDeriveKeyPBKDF2(
        hHash,
        reinterpret_cast<PUCHAR>(pwdBytes.data()),
        static_cast<ULONG>(pwdBytes.size()),
        reinterpret_cast<PUCHAR>(const_cast<char *>(salt.data())),
        static_cast<ULONG>(salt.size()),
        static_cast<ULONGLONG>(iterations),
        reinterpret_cast<PUCHAR>(outKey.data()),
        static_cast<ULONG>(outKey.size()),
        0);
    secureZeroBytes(pwdBytes);
    BCryptCloseAlgorithmProvider(hHash, 0);
    return BCRYPT_SUCCESS(st);
}

inline bool encryptBundleAesGcm(const QByteArray &plainJson,
                                const QString &passphrase,
                                QJsonObject &outEnvelope,
                                QString &outError)
{
    constexpr quint32 kIterations = 200000;
    QByteArray salt(16, Qt::Uninitialized);
    QByteArray nonce(12, Qt::Uninitialized);
    if (!BCRYPT_SUCCESS(BCryptGenRandom(nullptr, reinterpret_cast<PUCHAR>(salt.data()), static_cast<ULONG>(salt.size()), BCRYPT_USE_SYSTEM_PREFERRED_RNG)) ||
        !BCRYPT_SUCCESS(BCryptGenRandom(nullptr, reinterpret_cast<PUCHAR>(nonce.data()), static_cast<ULONG>(nonce.size()), BCRYPT_USE_SYSTEM_PREFERRED_RNG))) {
        outError = QStringLiteral("No se pudo generar entropía criptográfica del sistema.");
        return false;
    }

    QByteArray key;
    if (!deriveAes256KeyPbkdf2(passphrase, salt, kIterations, key)) {
        outError = QStringLiteral("Error al derivar la clave criptográfica (PBKDF2).");
        return false;
    }

    BCRYPT_ALG_HANDLE hAes = nullptr;
    BCRYPT_KEY_HANDLE hKey = nullptr;
    bool ok = false;
    QByteArray cipher(plainJson.size(), Qt::Uninitialized);
    QByteArray tag(16, Qt::Uninitialized);

    if (BCRYPT_SUCCESS(BCryptOpenAlgorithmProvider(&hAes, BCRYPT_AES_ALGORITHM, nullptr, 0)) &&
        BCRYPT_SUCCESS(BCryptSetProperty(hAes, BCRYPT_CHAINING_MODE,
                                         reinterpret_cast<PUCHAR>(const_cast<wchar_t *>(BCRYPT_CHAIN_MODE_GCM)),
                                         static_cast<ULONG>(sizeof(BCRYPT_CHAIN_MODE_GCM)), 0)) &&
        BCRYPT_SUCCESS(BCryptGenerateSymmetricKey(hAes, &hKey, nullptr, 0,
                                                  reinterpret_cast<PUCHAR>(key.data()),
                                                  static_cast<ULONG>(key.size()), 0))) {
        BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO authInfo;
        BCRYPT_INIT_AUTH_MODE_INFO(authInfo);
        authInfo.pbNonce = reinterpret_cast<PUCHAR>(nonce.data());
        authInfo.cbNonce = static_cast<ULONG>(nonce.size());
        authInfo.pbTag = reinterpret_cast<PUCHAR>(tag.data());
        authInfo.cbTag = static_cast<ULONG>(tag.size());

        ULONG outLen = 0;
        const NTSTATUS encSt = BCryptEncrypt(
            hKey,
            reinterpret_cast<PUCHAR>(const_cast<char *>(plainJson.data())),
            static_cast<ULONG>(plainJson.size()),
            &authInfo,
            nullptr, 0,
            reinterpret_cast<PUCHAR>(cipher.data()),
            static_cast<ULONG>(cipher.size()),
            &outLen,
            0);
        if (BCRYPT_SUCCESS(encSt)) {
            cipher.resize(static_cast<qsizetype>(outLen));
            ok = true;
        }
    }

    if (hKey) BCryptDestroyKey(hKey);
    if (hAes) BCryptCloseAlgorithmProvider(hAes, 0);
    secureZeroBytes(key);

    if (!ok) {
        outError = QStringLiteral("Error al cifrar el respaldo con AES-256-GCM.");
        return false;
    }

    outEnvelope[QStringLiteral("format")] = QStringLiteral("jvera-obs-multisuite-backup-encrypted");
    outEnvelope[QStringLiteral("schemaVersion")] = 3;
    outEnvelope[QStringLiteral("cipher")] = QStringLiteral("AES-256-GCM");
    outEnvelope[QStringLiteral("kdf")] = QStringLiteral("PBKDF2-HMAC-SHA256");
    outEnvelope[QStringLiteral("iterations")] = static_cast<int>(kIterations);
    outEnvelope[QStringLiteral("salt")] = QString::fromLatin1(salt.toBase64());
    outEnvelope[QStringLiteral("nonce")] = QString::fromLatin1(nonce.toBase64());
    outEnvelope[QStringLiteral("tag")] = QString::fromLatin1(tag.toBase64());
    outEnvelope[QStringLiteral("ciphertext")] = QString::fromLatin1(cipher.toBase64());
    outEnvelope[QStringLiteral("exportedAt")] = QDateTime::currentDateTimeUtc().toString(Qt::ISODate);
    outEnvelope[QStringLiteral("author")] = QString::fromUtf8(kAuthorName);
    return true;
}

inline bool decryptBundleAesGcm(const QJsonObject &envelope,
                                const QString &passphrase,
                                QJsonObject &outBundle,
                                QString &outError)
{
    const quint32 iterations = static_cast<quint32>(qBound(100000, envelope.value(QStringLiteral("iterations")).toInt(200000), 1000000));
    const QByteArray salt = QByteArray::fromBase64(envelope.value(QStringLiteral("salt")).toString().toLatin1());
    const QByteArray nonce = QByteArray::fromBase64(envelope.value(QStringLiteral("nonce")).toString().toLatin1());
    const QByteArray tag = QByteArray::fromBase64(envelope.value(QStringLiteral("tag")).toString().toLatin1());
    const QByteArray cipher = QByteArray::fromBase64(envelope.value(QStringLiteral("ciphertext")).toString().toLatin1());

    if (salt.size() != 16 || nonce.size() != 12 || tag.size() != 16 || cipher.isEmpty()) {
        outError = QStringLiteral("El archivo de respaldo cifrado está dañado o incompleto.");
        return false;
    }

    QByteArray key;
    if (!deriveAes256KeyPbkdf2(passphrase, salt, iterations, key)) {
        outError = QStringLiteral("No se pudo derivar la clave criptográfica.");
        return false;
    }

    BCRYPT_ALG_HANDLE hAes = nullptr;
    BCRYPT_KEY_HANDLE hKey = nullptr;
    bool ok = false;
    QByteArray plain(cipher.size(), Qt::Uninitialized);

    if (BCRYPT_SUCCESS(BCryptOpenAlgorithmProvider(&hAes, BCRYPT_AES_ALGORITHM, nullptr, 0)) &&
        BCRYPT_SUCCESS(BCryptSetProperty(hAes, BCRYPT_CHAINING_MODE,
                                         reinterpret_cast<PUCHAR>(const_cast<wchar_t *>(BCRYPT_CHAIN_MODE_GCM)),
                                         static_cast<ULONG>(sizeof(BCRYPT_CHAIN_MODE_GCM)), 0)) &&
        BCRYPT_SUCCESS(BCryptGenerateSymmetricKey(hAes, &hKey, nullptr, 0,
                                                  reinterpret_cast<PUCHAR>(key.data()),
                                                  static_cast<ULONG>(key.size()), 0))) {
        BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO authInfo;
        BCRYPT_INIT_AUTH_MODE_INFO(authInfo);
        authInfo.pbNonce = reinterpret_cast<PUCHAR>(const_cast<char *>(nonce.data()));
        authInfo.cbNonce = static_cast<ULONG>(nonce.size());
        authInfo.pbTag = reinterpret_cast<PUCHAR>(const_cast<char *>(tag.data()));
        authInfo.cbTag = static_cast<ULONG>(tag.size());

        ULONG outLen = 0;
        const NTSTATUS decSt = BCryptDecrypt(
            hKey,
            reinterpret_cast<PUCHAR>(const_cast<char *>(cipher.data())),
            static_cast<ULONG>(cipher.size()),
            &authInfo,
            nullptr, 0,
            reinterpret_cast<PUCHAR>(plain.data()),
            static_cast<ULONG>(plain.size()),
            &outLen,
            0);
        if (BCRYPT_SUCCESS(decSt)) {
            plain.resize(static_cast<qsizetype>(outLen));
            ok = true;
        }
    }

    if (hKey) BCryptDestroyKey(hKey);
    if (hAes) BCryptCloseAlgorithmProvider(hAes, 0);
    secureZeroBytes(key);

    if (!ok) {
        secureZeroBytes(plain);
        outError = QStringLiteral("Contraseña incorrecta o archivo de respaldo manipulado.");
        return false;
    }

    QJsonParseError jerr{};
    const QJsonDocument doc = QJsonDocument::fromJson(plain, &jerr);
    secureZeroBytes(plain);
    if (jerr.error != QJsonParseError::NoError || !doc.isObject()) {
        outError = QStringLiteral("El contenido descifrado no es un respaldo JSON válido.");
        return false;
    }
    outBundle = doc.object();
    return true;
}
#endif

} // namespace detail

inline bool isEncryptedSuiteBackupFile(const QString &filePath)
{
    QJsonObject obj;
    if (!readJsonObjectFromFile(filePath, obj)) return false;
    return obj.value(QStringLiteral("format")).toString() == QStringLiteral("jvera-obs-multisuite-backup-encrypted");
}

// Exporta la configuración de los 3 módulos independientes en 1 archivo .jverabackup.
// - Nunca exporta PINs Wi-Fi ni fuerza allowLan=true.
// - Si includeStreamKeys=true, exige passphrase (mín. 8 caracteres) y cifra con AES-256-GCM + PBKDF2.
inline bool exportFullSuiteBackup(const QString &filePath,
                                  bool includeStreamKeys,
                                  QString &outError,
                                  const QString &passphrase = QString(),
                                  const QString &activeModuleConfigDir = QString())
{
    if (includeStreamKeys && passphrase.trimmed().size() < 8) {
        outError = QStringLiteral("Para incluir claves RTMP en el respaldo debes establecer una contraseña de al menos 8 caracteres (cifrado AES-256-GCM).");
        return false;
    }

    const QString root = obsPluginConfigRoot(activeModuleConfigDir);
    QJsonObject bundle;
    bundle[QStringLiteral("format")] = QStringLiteral("jvera-obs-multisuite-backup");
    bundle[QStringLiteral("schemaVersion")] = 3;
    bundle[QStringLiteral("exportedAt")] = QDateTime::currentDateTimeUtc().toString(Qt::ISODate);
    bundle[QStringLiteral("author")] = QString::fromUtf8(kAuthorName);

    QJsonObject files;
    const QStringList relPaths = {
        QStringLiteral("iglesia-multi-rtmp/iglesia-multi-rtmp.json"),
        QStringLiteral("jvera-overlays/overlays-state.json"),
        QStringLiteral("jvera-overlays/live-messages.json"),
        QStringLiteral("jvera-overlays/server-config.json"),
        QStringLiteral("jvera-lyrics/lyrics-library.json"),
        QStringLiteral("jvera-lyrics/lyrics-state.json"),
        QStringLiteral("jvera-lyrics/server-config.json"),
        QStringLiteral("jvera-shared/shared-brand.json")
    };

    for (const QString &rel : relPaths) {
        QJsonObject obj;
        if (readJsonObjectFromFile(root + QLatin1Char('/') + rel, obj)) {
            if (rel.contains(QStringLiteral("multi-rtmp"))) {
                QJsonArray targets = obj.value(QStringLiteral("targets")).toArray();
                for (int i = 0; i < targets.size(); ++i) {
                    QJsonObject t = targets[i].toObject();
                    if (includeStreamKeys) {
                        t[QStringLiteral("streamKey")] = unprotectSecretFromDisk(t.value(QStringLiteral("streamKey")).toString());
                        t[QStringLiteral("password")] = unprotectSecretFromDisk(t.value(QStringLiteral("password")).toString());
                    } else {
                        t[QStringLiteral("streamKey")] = QString();
                        t[QStringLiteral("password")] = QString();
                    }
                    targets[i] = t;
                }
                obj[QStringLiteral("targets")] = targets;
            } else if (rel.endsWith(QStringLiteral("server-config.json"))) {
                detail::sanitizeServerConfigForTransfer(obj);
            }
            files[rel] = obj;
        }
    }

    if (files.isEmpty()) {
        outError = QStringLiteral("No se encontraron configuraciones guardadas para respaldar en:\n%1").arg(root);
        return false;
    }

    bundle[QStringLiteral("files")] = files;

    QJsonObject finalOutput = bundle;
    if (includeStreamKeys) {
#ifdef _WIN32
        QByteArray plain = QJsonDocument(bundle).toJson(QJsonDocument::Compact);
        QJsonObject envelope;
        const bool encOk = detail::encryptBundleAesGcm(plain, passphrase, envelope, outError);
        secureZeroBytes(plain);
        if (!encOk) {
            return false;
        }
        finalOutput = envelope;
#else
        outError = QStringLiteral("El cifrado AES-256-GCM de respaldos con claves solo está disponible en Windows.");
        return false;
#endif
    }

    if (!atomicWriteJson(filePath, finalOutput, false)) {
        outError = QStringLiteral("No se pudo escribir el archivo de respaldo en esa ubicación.");
        return false;
    }
    return true;
}

// Restaura un archivo .jverabackup de forma transaccional (si falla cualquier archivo, revierte todos).
// Nunca permite que un respaldo importado active allowLan ni inyecte PINs Wi-Fi ajenos.
inline bool importFullSuiteBackup(const QString &filePath,
                                  int &outRestoredCount,
                                  QString &outError,
                                  const QString &passphrase = QString(),
                                  const QString &activeModuleConfigDir = QString())
{
    outRestoredCount = 0;
    QJsonObject rawDoc;
    if (!readJsonObjectFromFile(filePath, rawDoc)) {
        outError = QStringLiteral("No se pudo leer el archivo .jverabackup.");
        return false;
    }

    QJsonObject bundle = rawDoc;
    const QString fmt = rawDoc.value(QStringLiteral("format")).toString();
    if (fmt == QStringLiteral("jvera-obs-multisuite-backup-encrypted")) {
        if (passphrase.isEmpty()) {
            outError = QStringLiteral("Este respaldo está cifrado. Introduce la contraseña para restaurarlo.");
            return false;
        }
#ifdef _WIN32
        if (!detail::decryptBundleAesGcm(rawDoc, passphrase, bundle, outError)) {
            return false;
        }
#else
        outError = QStringLiteral("El descifrado AES-256-GCM solo está disponible en Windows.");
        return false;
#endif
    } else if (fmt != QStringLiteral("jvera-obs-multisuite-backup")) {
        outError = QStringLiteral("El archivo seleccionado no es un respaldo válido de JVERA OBS MultiSuite.");
        return false;
    }

    const int schemaVer = bundle.value(QStringLiteral("schemaVersion")).toInt(1);
    if (schemaVer > 3) {
        outError = QStringLiteral("Este respaldo pertenece a una versión más reciente de la suite (esquema v%1). Actualiza la suite primero.").arg(schemaVer);
        return false;
    }
    if (!bundle.value(QStringLiteral("files")).isObject()) {
        outError = QStringLiteral("El archivo de respaldo no contiene el bloque 'files'.");
        return false;
    }

    const QString root = obsPluginConfigRoot(activeModuleConfigDir);
    const QJsonObject files = bundle.value(QStringLiteral("files")).toObject();
    const QStringList allowed = {
        QStringLiteral("iglesia-multi-rtmp/iglesia-multi-rtmp.json"),
        QStringLiteral("jvera-overlays/overlays-state.json"),
        QStringLiteral("jvera-overlays/live-messages.json"),
        QStringLiteral("jvera-overlays/server-config.json"),
        QStringLiteral("jvera-lyrics/lyrics-library.json"),
        QStringLiteral("jvera-lyrics/lyrics-state.json"),
        QStringLiteral("jvera-lyrics/server-config.json"),
        QStringLiteral("jvera-shared/shared-brand.json")
    };

    struct PendingWrite {
        QString destPath;
        QJsonObject newObj;
        bool hadPrevious = false;
        QJsonObject previousObj;
    };
    std::vector<PendingWrite> plan;

    for (const QString &rel : allowed) {
        if (!files.contains(rel) || !files.value(rel).isObject()) continue;
        QJsonObject obj = files.value(rel).toObject();
        const QString destPath = root + QLatin1Char('/') + rel;

        PendingWrite pw;
        pw.destPath = destPath;
        pw.hadPrevious = readJsonObjectFromFile(destPath, pw.previousObj);

        if (rel.contains(QStringLiteral("multi-rtmp"))) {
            QJsonArray targets = obj.value(QStringLiteral("targets")).toArray();
            for (int i = 0; i < targets.size(); ++i) {
                QJsonObject t = targets[i].toObject();
                t[QStringLiteral("streamKey")] = protectSecretForLocalDisk(t.value(QStringLiteral("streamKey")).toString());
                t[QStringLiteral("password")] = protectSecretForLocalDisk(t.value(QStringLiteral("password")).toString());
                targets[i] = t;
            }
            obj[QStringLiteral("targets")] = targets;
        } else if (rel.endsWith(QStringLiteral("server-config.json"))) {
            // Preservar PIN local actual (si existía) y jamás activar allowLan desde un archivo externo
            detail::sanitizeServerConfigForTransfer(obj);
            if (pw.hadPrevious && pw.previousObj.contains(QStringLiteral("pin"))) {
                obj[QStringLiteral("pin")] = pw.previousObj.value(QStringLiteral("pin"));
            }
        }
        pw.newObj = obj;
        plan.push_back(std::move(pw));
    }

    if (plan.empty()) {
        outError = QStringLiteral("El respaldo no contenía módulos restaurables.");
        return false;
    }

    // Escritura transaccional con rollback si algún archivo falla
    size_t applied = 0;
    for (size_t i = 0; i < plan.size(); ++i) {
        if (!atomicWriteJson(plan[i].destPath, plan[i].newObj, true)) {
            for (size_t r = 0; r < applied; ++r) {
                if (plan[r].hadPrevious) {
                    atomicWriteJson(plan[r].destPath, plan[r].previousObj, false);
                } else {
                    QFile::remove(plan[r].destPath);
                }
            }
            outError = QStringLiteral("No se pudo escribir '%1'. Se revirtió la restauración para evitar estados inconsistentes.").arg(plan[i].destPath);
            return false;
        }
        applied++;
    }

    outRestoredCount = static_cast<int>(applied);
    return true;
}

} // namespace jvera::core
