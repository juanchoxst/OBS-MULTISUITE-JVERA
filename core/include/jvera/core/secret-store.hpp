#pragma once

#include <QByteArray>
#include <QString>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <wincrypt.h>
#endif

namespace jvera::core {

inline void secureZeroBytes(QByteArray &buf)
{
    if (buf.isEmpty()) return;
#ifdef _WIN32
    SecureZeroMemory(buf.data(), static_cast<SIZE_T>(buf.size()));
#else
    volatile char *p = buf.data();
    for (qsizetype i = 0; i < buf.size(); ++i) {
        p[i] = 0;
    }
#endif
    buf.clear();
}

// Protege secretos locales (claves RTMP / contraseñas) vinculados al usuario actual de Windows vía DPAPI.
// Si outOk se provee, indica si el cifrado DPAPI tuvo éxito (evita caídas silenciosas a texto plano).
inline QString protectSecretForLocalDisk(const QString &plain, bool *outOk = nullptr)
{
    if (outOk) *outOk = true;
    if (plain.isEmpty() || plain.startsWith(QStringLiteral("dpapi:"))) {
        return plain;
    }
#ifdef _WIN32
    QByteArray utf8 = plain.toUtf8();
    DATA_BLOB inBlob{};
    inBlob.pbData = reinterpret_cast<BYTE *>(utf8.data());
    inBlob.cbData = static_cast<DWORD>(utf8.size());
    DATA_BLOB outBlob{};
    const BOOL ok = CryptProtectData(&inBlob, L"JVERA-OBS-MultiSuite", nullptr, nullptr, nullptr,
                                     CRYPTPROTECT_UI_FORBIDDEN, &outBlob);
    secureZeroBytes(utf8);
    if (ok) {
        const QByteArray encrypted(reinterpret_cast<const char *>(outBlob.pbData),
                                   static_cast<int>(outBlob.cbData));
        SecureZeroMemory(outBlob.pbData, outBlob.cbData);
        LocalFree(outBlob.pbData);
        return QStringLiteral("dpapi:") + QString::fromLatin1(encrypted.toBase64());
    }
    if (outOk) *outOk = false;
    return plain;
#else
    if (outOk) *outOk = false;
    return plain;
#endif
}

// Descifra secretos locales protegidos con DPAPI.
// Retrocompatible: valores sin prefijo "dpapi:" se devuelven tal cual (ok=true).
// Si un valor "dpapi:" falla al descifrar (cambio de usuario/PC/perfil), outOk=false y devuelve QString().
inline QString unprotectSecretFromDisk(const QString &stored, bool *outOk = nullptr)
{
    if (outOk) *outOk = true;
    if (!stored.startsWith(QStringLiteral("dpapi:"))) {
        return stored;
    }
#ifdef _WIN32
    QByteArray raw = QByteArray::fromBase64(stored.mid(6).toLatin1());
    if (raw.isEmpty()) {
        if (outOk) *outOk = false;
        return QString();
    }
    DATA_BLOB inBlob{};
    inBlob.pbData = reinterpret_cast<BYTE *>(raw.data());
    inBlob.cbData = static_cast<DWORD>(raw.size());
    DATA_BLOB outBlob{};
    const BOOL ok = CryptUnprotectData(&inBlob, nullptr, nullptr, nullptr, nullptr,
                                       CRYPTPROTECT_UI_FORBIDDEN, &outBlob);
    secureZeroBytes(raw);
    if (ok) {
        const QString plain = QString::fromUtf8(reinterpret_cast<const char *>(outBlob.pbData),
                                                static_cast<int>(outBlob.cbData));
        SecureZeroMemory(outBlob.pbData, outBlob.cbData);
        LocalFree(outBlob.pbData);
        return plain;
    }
    if (outOk) *outOk = false;
    return QString();
#else
    if (outOk) *outOk = false;
    return QString();
#endif
}

} // namespace jvera::core
