#pragma once

#include <QByteArray>
#include <QElapsedTimer>
#include <QHash>
#include <QHostAddress>
#include <QMutex>
#include <QMutexLocker>
#include <QNetworkInterface>
#include <QRandomGenerator>
#include <QSet>
#include <QString>
#include <QStringList>
#include <QUrl>

namespace jvera::core {

// Límite estándar anti-DoS para cabeceras HTTP antes de encontrar \r\n\r\n
inline constexpr qint64 kMaxHttpHeaderBytes = 16 * 1024;       // 16 KB
inline constexpr qint64 kMaxHttpBodyBytes = 24 * 1024 * 1024;  // 24 MB
inline constexpr int kMaxConcurrentHttpSockets = 64;
inline constexpr int kMaxConcurrentSseClients = 16;
inline constexpr qint64 kHttpHeaderDeadlineMs = 10 * 1000;     // 10s absolutos para cabeceras (anti-Slowloris)
inline constexpr qint64 kHttpBodyDeadlineMs = 120 * 1000;      // 120s absolutos para subida de vídeo/archivo

// Comparación en tiempo constante (sin fuga temprana por longitud de contenido y con barrera volatile)
inline bool constantTimeEquals(const QString &a, const QString &b)
{
    const QByteArray ba = a.toUtf8();
    const QByteArray bb = b.toUtf8();
    if (ba.isEmpty() || bb.isEmpty()) {
        return false;
    }
    const qsizetype maxLen = qMax(ba.size(), bb.size());
    volatile unsigned char diff = (ba.size() == bb.size()) ? 0 : 1;
    for (qsizetype i = 0; i < maxLen; ++i) {
        const unsigned char ca = (i < ba.size()) ? static_cast<unsigned char>(ba[i]) : 0;
        const unsigned char cb = (i < bb.size()) ? static_cast<unsigned char>(bb[i]) : 0;
        diff = static_cast<unsigned char>(diff | static_cast<unsigned char>(ca ^ cb));
    }
    return diff == 0;
}

inline bool isLoopbackAddress(const QHostAddress &addr)
{
    if (addr.isNull()) return false;
    if (addr.isLoopback()) return true;
    bool ok = false;
    const quint32 ipv4 = addr.toIPv4Address(&ok);
    if (ok && ((ipv4 >> 24) == 127)) return true;
    const QString s = addr.toString();
    return s == QStringLiteral("127.0.0.1") ||
           s == QStringLiteral("::1") ||
           s == QStringLiteral("::ffff:127.0.0.1");
}

// Normaliza direcciones IP para rate-limiting:
// - Convierte IPv4-mapped IPv6 (::ffff:192.168.1.5) a IPv4 canónico.
// - Agrupa direcciones IPv6 por prefijo /64 para impedir evasión rotando direcciones temporales SLAAC.
inline QString normalizePeerRateLimitKey(const QString &rawIp)
{
    QHostAddress addr(rawIp.trimmed());
    if (addr.isNull()) {
        return rawIp.trimmed().toLower();
    }
    bool okV4 = false;
    const quint32 v4 = addr.toIPv4Address(&okV4);
    if (okV4) {
        return QHostAddress(v4).toString();
    }
    if (addr.protocol() == QAbstractSocket::IPv6Protocol) {
        const Q_IPV6ADDR raw = addr.toIPv6Address();
        Q_IPV6ADDR masked{};
        for (int i = 0; i < 8; ++i) masked[i] = raw[i];
        return QHostAddress(masked).toString() + QStringLiteral("/64");
    }
    return addr.toString().toLower();
}

// Devuelve TODAS las direcciones IPv4 locales activas no-loopback ni link-local (cacheado 3s anti-stutter en subidas grandes)
inline QSet<QString> localIpv4Addresses()
{
    static QMutex cacheMtx;
    static QElapsedTimer cacheClock;
    static bool cacheInit = false;
    static QSet<QString> cachedIps;

    QMutexLocker locker(&cacheMtx);
    if (cacheInit && cacheClock.elapsed() < 3000) {
        return cachedIps;
    }

    QSet<QString> ips;
    for (const QNetworkInterface &iface : QNetworkInterface::allInterfaces()) {
        if (!(iface.flags() & QNetworkInterface::IsUp) ||
            !(iface.flags() & QNetworkInterface::IsRunning) ||
            (iface.flags() & QNetworkInterface::IsLoopBack)) {
            continue;
        }
        for (const QNetworkAddressEntry &entry : iface.addressEntries()) {
            const QHostAddress ip = entry.ip();
            if (ip.protocol() == QAbstractSocket::IPv4Protocol) {
                const QString s = ip.toString();
                if (!s.startsWith(QStringLiteral("169.254."))) {
                    ips.insert(s.toLower());
                }
            }
        }
    }
    cachedIps = ips;
    if (!cacheInit) {
        cacheClock.start();
        cacheInit = true;
    } else {
        cacheClock.restart();
    }
    return cachedIps;
}

// Prioriza la interfaz física Wi-Fi / Ethernet RFC1918 sobre adaptadores virtuales (WSL, Hyper-V, Docker, VirtualBox, VPN)
inline QString preferredLanIpv4()
{
    int bestScore = -10000;
    QString bestIp = QStringLiteral("127.0.0.1");

    for (const QNetworkInterface &iface : QNetworkInterface::allInterfaces()) {
        if (!(iface.flags() & QNetworkInterface::IsUp) ||
            !(iface.flags() & QNetworkInterface::IsRunning) ||
            (iface.flags() & QNetworkInterface::IsLoopBack)) {
            continue;
        }
        const QString nameLow = (iface.humanReadableName() + QLatin1Char(' ') + iface.name()).toLower();
        const bool looksVirtual =
            nameLow.contains(QStringLiteral("vethernet")) ||
            nameLow.contains(QStringLiteral("wsl")) ||
            nameLow.contains(QStringLiteral("hyper-v")) ||
            nameLow.contains(QStringLiteral("docker")) ||
            nameLow.contains(QStringLiteral("virtualbox")) ||
            nameLow.contains(QStringLiteral("vbox")) ||
            nameLow.contains(QStringLiteral("vmware")) ||
            nameLow.contains(QStringLiteral("vmnet")) ||
            nameLow.contains(QStringLiteral("tailscale")) ||
            nameLow.contains(QStringLiteral("zerotier")) ||
            nameLow.contains(QStringLiteral("hamachi")) ||
            nameLow.contains(QStringLiteral("loopback")) ||
            nameLow.contains(QStringLiteral("bluetooth"));

        for (const QNetworkAddressEntry &entry : iface.addressEntries()) {
            const QHostAddress ip = entry.ip();
            if (ip.protocol() != QAbstractSocket::IPv4Protocol) continue;
            const QString s = ip.toString();
            if (s.startsWith(QStringLiteral("169.254."))) continue;

            int score = 0;
            if (iface.type() == QNetworkInterface::Wifi) score += 60;
            else if (iface.type() == QNetworkInterface::Ethernet) score += 50;
            if (!looksVirtual) score += 100;
            else score -= 120;

            if (s.startsWith(QStringLiteral("192.168."))) score += 35;
            else if (s.startsWith(QStringLiteral("10."))) score += 25;
            else if (s.startsWith(QStringLiteral("172."))) score += 10;

            if (score > bestScore) {
                bestScore = score;
                bestIp = s;
            }
        }
    }
    return bestIp;
}

inline QString extractHostnameFromHostHeader(const QString &hostHeader)
{
    QString h = hostHeader.trimmed().toLower();
    if (h.isEmpty()) return QString();
    if (h.startsWith(QLatin1Char('['))) {
        const int closeIdx = h.indexOf(QLatin1Char(']'));
        if (closeIdx < 0) return QString();
        return h.mid(1, closeIdx - 1);
    }
    const int colonIdx = h.lastIndexOf(QLatin1Char(':'));
    if (colonIdx > 0) {
        return h.left(colonIdx);
    }
    return h;
}

// Protección anti-DNS-Rebinding: valida que la cabecera HTTP Host apunte exclusivamente a loopback o IP LAN real
inline bool isAllowedHostHeader(const QString &hostHeader, bool allowLan)
{
    const QString host = extractHostnameFromHostHeader(hostHeader);
    if (host.isEmpty()) return false;
    if (host == QStringLiteral("127.0.0.1") ||
        host == QStringLiteral("localhost") ||
        host == QStringLiteral("::1")) {
        return true;
    }
    if (allowLan) {
        return localIpv4Addresses().contains(host);
    }
    return false;
}

// Protección anti-CSRF multi-NIC: valida Origin contra loopback y TODAS las IPs IPv4 locales cuando allowLan está activo
inline bool isAllowedOriginHeader(const QString &originHeader, bool allowLan)
{
    const QString trimmed = originHeader.trimmed();
    if (trimmed.isEmpty()) return true;
    const QUrl u(trimmed);
    if (!u.isValid()) return false;
    const QString scheme = u.scheme().toLower();
    if (scheme != QStringLiteral("http") && scheme != QStringLiteral("https")) {
        return false;
    }
    const QString host = u.host().toLower();
    if (host == QStringLiteral("127.0.0.1") ||
        host == QStringLiteral("localhost") ||
        host == QStringLiteral("::1")) {
        return true;
    }
    if (allowLan) {
        return localIpv4Addresses().contains(host);
    }
    return false;
}

// Valida URLs externas (ej. GitHub Releases) antes de abrirlas con QDesktopServices::openUrl / ShellExecuteW
inline bool isSafeExternalGithubUrl(const QString &url)
{
    const QUrl u(url.trimmed(), QUrl::StrictMode);
    if (!u.isValid() || u.scheme().compare(QStringLiteral("https"), Qt::CaseInsensitive) != 0) {
        return false;
    }
    const QString host = u.host().toLower();
    return host == QStringLiteral("github.com") ||
           host == QStringLiteral("objects.githubusercontent.com") ||
           host == QStringLiteral("release-assets.githubusercontent.com");
}

// Valida firmas binarias (magic bytes) para impedir suplantación de extensión en subidas de medios/recursos
inline bool validateUploadedFileMagic(const QString &extLower, const QByteArray &data)
{
    if (data.isEmpty()) return false;
    if (extLower == QStringLiteral("png")) {
        return data.size() >= 8 && data.startsWith(QByteArray("\x89PNG\r\n\x1a\n", 8));
    }
    if (extLower == QStringLiteral("jpg") || extLower == QStringLiteral("jpeg")) {
        return data.size() >= 3 &&
               static_cast<unsigned char>(data[0]) == 0xFF &&
               static_cast<unsigned char>(data[1]) == 0xD8 &&
               static_cast<unsigned char>(data[2]) == 0xFF;
    }
    if (extLower == QStringLiteral("gif")) {
        return data.startsWith("GIF87a") || data.startsWith("GIF89a");
    }
    if (extLower == QStringLiteral("webp")) {
        return data.size() >= 12 && data.startsWith("RIFF") && data.mid(8, 4) == "WEBP";
    }
    if (extLower == QStringLiteral("mp4") || extLower == QStringLiteral("mov")) {
        return data.size() >= 12 && data.mid(4, 4) == "ftyp";
    }
    if (extLower == QStringLiteral("webm")) {
        return data.size() >= 4 &&
               static_cast<unsigned char>(data[0]) == 0x1A &&
               static_cast<unsigned char>(data[1]) == 0x45 &&
               static_cast<unsigned char>(data[2]) == 0xDF &&
               static_cast<unsigned char>(data[3]) == 0xA3;
    }
    if (extLower == QStringLiteral("woff2")) {
        return data.startsWith("wOF2");
    }
    if (extLower == QStringLiteral("woff")) {
        return data.startsWith("wOFF");
    }
    if (extLower == QStringLiteral("ttf") || extLower == QStringLiteral("otf")) {
        return data.size() >= 4 &&
               (data.startsWith(QByteArray("\x00\x01\x00\x00", 4)) ||
                data.startsWith("OTTO") ||
                data.startsWith("true"));
    }
    if (extLower == QStringLiteral("svg")) {
        const QByteArray head = data.left(4096).toLower();
        const QByteArray fullLow = data.toLower();
        if (!head.contains("<svg")) return false;
        // Bloquear vectores XSS / XXE / DoS clásicos en SVG
        if (fullLow.contains("<script") ||
            fullLow.contains("<foreignobject") ||
            fullLow.contains("<!entity") ||
            fullLow.contains("javascript:") ||
            fullLow.contains("onload=") ||
            fullLow.contains("onerror=") ||
            fullLow.contains("onclick=")) {
            return false;
        }
        return true;
    }
    if (extLower == QStringLiteral("json")) {
        const QByteArray t = data.trimmed();
        return t.startsWith('{') || t.startsWith('[');
    }
    if (extLower == QStringLiteral("xml")) {
        const QByteArray t = data.trimmed();
        return t.startsWith('<');
    }
    return false;
}

// Almacén de cookies de sesión HttpOnly (256 bits) revocables inmediatamente al regenerar el PIN
class SessionTokenStore {
public:
    static constexpr int kMaxSessions = 64;
    static constexpr qint64 kSessionTtlMs = 12LL * 60 * 60 * 1000; // 12 horas

    SessionTokenStore() { clock_.start(); }

    QString issueToken()
    {
        QMutexLocker locker(&mtx_);
        const qint64 now = clock_.elapsed();
        pruneLocked(now);
        if (tokens_.size() >= kMaxSessions) {
            // Expulsar la sesión más antigua
            auto oldest = tokens_.begin();
            for (auto it = tokens_.begin(); it != tokens_.end(); ++it) {
                if (it.value() < oldest.value()) oldest = it;
            }
            if (oldest != tokens_.end()) tokens_.erase(oldest);
        }
        QByteArray raw(32, Qt::Uninitialized);
        for (int i = 0; i < 32; i += 4) {
            const quint32 r = QRandomGenerator::system()->generate();
            raw[i] = static_cast<char>(r & 0xFF);
            raw[i + 1] = static_cast<char>((r >> 8) & 0xFF);
            raw[i + 2] = static_cast<char>((r >> 16) & 0xFF);
            raw[i + 3] = static_cast<char>((r >> 24) & 0xFF);
        }
        const QString tok = QString::fromLatin1(raw.toHex());
        tokens_.insert(tok, now + kSessionTtlMs);
        return tok;
    }

    bool validate(const QString &token)
    {
        if (token.size() != 64) return false;
        QMutexLocker locker(&mtx_);
        const qint64 now = clock_.elapsed();
        const auto it = tokens_.find(token);
        if (it == tokens_.end()) return false;
        if (it.value() <= now) {
            tokens_.erase(it);
            return false;
        }
        it.value() = now + kSessionTtlMs; // sliding renewal
        return true;
    }

    void revoke(const QString &token)
    {
        QMutexLocker locker(&mtx_);
        tokens_.remove(token);
    }

    void revokeAll()
    {
        QMutexLocker locker(&mtx_);
        tokens_.clear();
    }

    static QString extractCookieValue(const QString &cookieHeader, const QString &cookieName)
    {
        const QStringList parts = cookieHeader.split(QLatin1Char(';'), Qt::SkipEmptyParts);
        const QString prefix = cookieName + QLatin1Char('=');
        for (const QString &rawPart : parts) {
            const QString p = rawPart.trimmed();
            if (p.startsWith(prefix)) {
                return p.mid(prefix.size()).trimmed();
            }
        }
        return QString();
    }

private:
    void pruneLocked(qint64 now)
    {
        for (auto it = tokens_.begin(); it != tokens_.end(); ) {
            if (it.value() <= now) it = tokens_.erase(it);
            else ++it;
        }
    }

    QMutex mtx_;
    QElapsedTimer clock_;
    QHash<QString, qint64> tokens_;
};

// Protección contra fuerza bruta del PIN en redes Wi-Fi abiertas:
// - Reloj monotónico (inmune a saltos NTP)
// - Normalización IPv6 /64
// - Fail-closed ante saturación del mapa (>= 1024 IPs)
// - Presupuesto global anti-ataque distribuido (máx. 32 fallos / 60s)
class PinRateLimiter {
public:
    static constexpr int kMaxFailures = 8;
    static constexpr int kMaxGlobalFailures = 32;
    static constexpr int kMaxTrackedKeys = 1024;
    static constexpr qint64 kBlockDurationMs = 60 * 1000;
    static constexpr qint64 kPruneIntervalMs = 5 * 1000;

    PinRateLimiter() { clock_.start(); }

    bool isBlocked(const QString &peerIp)
    {
        QMutexLocker locker(&mtx_);
        const qint64 now = clock_.elapsed();

        if (globalBlockedUntilMs_ > now) {
            return true;
        }
        if (globalBlockedUntilMs_ > 0 && globalBlockedUntilMs_ <= now) {
            globalBlockedUntilMs_ = 0;
            globalFailures_ = 0;
        }

        const QString key = normalizePeerRateLimitKey(peerIp);
        const auto it = records_.find(key);
        if (it == records_.end()) {
            // Fail-closed: si la tabla está saturada, bloquear IPs no rastreadas hasta que expire la ventana
            if (records_.size() >= kMaxTrackedKeys) {
                pruneExpiredLocked(now);
                if (records_.size() >= kMaxTrackedKeys) {
                    return true;
                }
            }
            return false;
        }
        if (it->blockedUntilMs > now) {
            return true;
        }
        if (it->blockedUntilMs > 0) {
            records_.erase(it);
        }
        return false;
    }

    void recordFailure(const QString &peerIp)
    {
        QMutexLocker locker(&mtx_);
        const qint64 now = clock_.elapsed();

        // Presupuesto global anti-rotación de IPs
        if (now - globalWindowStartMs_ > kBlockDurationMs) {
            globalWindowStartMs_ = now;
            globalFailures_ = 0;
        }
        globalFailures_++;
        if (globalFailures_ >= kMaxGlobalFailures) {
            globalBlockedUntilMs_ = now + kBlockDurationMs;
        }

        if (records_.size() > 64 && (now - lastPruneMs_ >= kPruneIntervalMs)) {
            pruneExpiredLocked(now);
        }

        const QString key = normalizePeerRateLimitKey(peerIp);
        if (records_.size() >= kMaxTrackedKeys && !records_.contains(key)) {
            // Saturación bajo ataque: activar bloqueo global fail-closed
            globalBlockedUntilMs_ = now + kBlockDurationMs;
            return;
        }

        Record &r = records_[key];
        if (r.lastFailureMs > 0 && (now - r.lastFailureMs) > kBlockDurationMs) {
            r.failures = 0;
        }
        r.failures++;
        r.lastFailureMs = now;
        if (r.failures >= kMaxFailures) {
            r.blockedUntilMs = now + kBlockDurationMs;
        }
    }

    void recordSuccess(const QString &peerIp)
    {
        QMutexLocker locker(&mtx_);
        records_.remove(normalizePeerRateLimitKey(peerIp));
    }

private:
    void pruneExpiredLocked(qint64 now)
    {
        lastPruneMs_ = now;
        for (auto it = records_.begin(); it != records_.end(); ) {
            const bool blockExpired = (it->blockedUntilMs > 0 && it->blockedUntilMs <= now);
            const bool stale = (it->blockedUntilMs == 0 && (now - it->lastFailureMs) > kBlockDurationMs);
            if (blockExpired || stale) it = records_.erase(it);
            else ++it;
        }
    }

    struct Record {
        int failures = 0;
        qint64 lastFailureMs = 0;
        qint64 blockedUntilMs = 0;
    };

    QMutex mtx_;
    QElapsedTimer clock_;
    QHash<QString, Record> records_;
    qint64 lastPruneMs_ = 0;
    int globalFailures_ = 0;
    qint64 globalWindowStartMs_ = 0;
    qint64 globalBlockedUntilMs_ = 0;
};

} // namespace jvera::core
