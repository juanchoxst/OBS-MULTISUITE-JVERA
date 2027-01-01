#include <jvera/core/atomic-json.hpp>
#include <jvera/core/config-migration.hpp>
#include <jvera/core/http-security.hpp>
#include <jvera/core/qr-code.hpp>
#include <jvera/core/secret-store.hpp>
#include <jvera/core/suite-backup.hpp>

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonObject>
#include <QTemporaryDir>
#include <iostream>

namespace {

int g_passed = 0;
int g_failed = 0;

void check(bool cond, const char *name)
{
    if (cond) {
        g_passed++;
        std::cout << "  [PASS] " << name << "\n";
    } else {
        g_failed++;
        std::cerr << "  [FAIL] " << name << "\n";
    }
}

} // namespace

int main(int argc, char **argv)
{
    QCoreApplication app(argc, argv);
    std::cout << "=== JVERA OBS MultiSuite — Native C++ Core Security Tests ===\n";

    // 1. constantTimeEquals
    check(jvera::core::constantTimeEquals(QStringLiteral("123456"), QStringLiteral("123456")),
          "constantTimeEquals: identical PIN matches");
    check(!jvera::core::constantTimeEquals(QStringLiteral("123456"), QStringLiteral("123457")),
          "constantTimeEquals: different PIN fails");
    check(!jvera::core::constantTimeEquals(QStringLiteral("1234"), QStringLiteral("123456")),
          "constantTimeEquals: length mismatch fails");
    check(!jvera::core::constantTimeEquals(QString(), QString()),
          "constantTimeEquals: empty strings rejected");

    // 2. Host & Origin validation (anti-DNS-Rebinding & anti-CSRF)
    check(jvera::core::isAllowedHostHeader(QStringLiteral("127.0.0.1:4480"), false),
          "isAllowedHostHeader: allows 127.0.0.1:4480");
    check(jvera::core::isAllowedHostHeader(QStringLiteral("localhost:4490"), false),
          "isAllowedHostHeader: allows localhost:4490");
    check(!jvera::core::isAllowedHostHeader(QStringLiteral("evil-rebind.example:4480"), true),
          "isAllowedHostHeader: blocks DNS rebinding domain");
    check(!jvera::core::isAllowedHostHeader(QString(), true),
          "isAllowedHostHeader: blocks empty Host header");
    check(!jvera::core::isAllowedOriginHeader(QStringLiteral("http://evil.com"), true),
          "isAllowedOriginHeader: blocks cross-site Origin");
    check(jvera::core::isAllowedOriginHeader(QStringLiteral("http://127.0.0.1:4480"), false),
          "isAllowedOriginHeader: allows loopback Origin");

    // 3. Safe GitHub external URL validation
    check(jvera::core::isSafeExternalGithubUrl(QStringLiteral("https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases")),
          "isSafeExternalGithubUrl: allows GitHub HTTPS");
    check(!jvera::core::isSafeExternalGithubUrl(QStringLiteral("file://///attacker/share/evil.exe")),
          "isSafeExternalGithubUrl: blocks UNC file:// URL");
    check(!jvera::core::isSafeExternalGithubUrl(QStringLiteral("http://github.com/foo")),
          "isSafeExternalGithubUrl: blocks plaintext HTTP");
    check(!jvera::core::isSafeExternalGithubUrl(QStringLiteral("https://evil.github.com.attacker.net/x.exe")),
          "isSafeExternalGithubUrl: blocks spoofed host");

    // 4. Magic bytes upload validation
    check(jvera::core::validateUploadedFileMagic(QStringLiteral("png"), QByteArray("\x89PNG\r\n\x1a\n\x00\x00", 10)),
          "validateUploadedFileMagic: accepts valid PNG");
    check(!jvera::core::validateUploadedFileMagic(QStringLiteral("png"), QByteArray("<script>alert(1)</script>")),
          "validateUploadedFileMagic: rejects HTML spoofed as PNG");
    check(!jvera::core::validateUploadedFileMagic(QStringLiteral("svg"), QByteArray("<svg onload=alert(1)></svg>")),
          "validateUploadedFileMagic: rejects SVG with XSS event handler");
    check(jvera::core::validateUploadedFileMagic(QStringLiteral("svg"), QByteArray("<svg viewBox='0 0 10 10'><circle r='4'/></svg>")),
          "validateUploadedFileMagic: accepts clean SVG");

    // 5. PinRateLimiter (IPv6 /64 normalization + global budget + fail-closed)
    {
        jvera::core::PinRateLimiter rl;
        for (int i = 0; i < 8; ++i) {
            rl.recordFailure(QStringLiteral("2001:db8:abcd:1234::%1").arg(i + 1));
        }
        check(rl.isBlocked(QStringLiteral("2001:db8:abcd:1234::9999")),
              "PinRateLimiter: IPv6 /64 prefix blocks address rotation");
        for (int i = 0; i < 35; ++i) {
            rl.recordFailure(QStringLiteral("10.0.0.%1").arg(i + 1));
        }
        check(rl.isBlocked(QStringLiteral("192.168.55.99")),
              "PinRateLimiter: global failure budget fails closed");
    }

    // 6. SessionTokenStore issue / validate / revokeAll
    {
        jvera::core::SessionTokenStore store;
        const QString tok = store.issueToken();
        check(tok.size() == 64 && store.validate(tok), "SessionTokenStore: issues and validates 256-bit token");
        const auto other = store.issueToken();
        store.revoke(other);
        check(!store.validate(other) && store.validate(tok), "SessionTokenStore: logout only closes one session");
        store.revokeAll();
        check(!store.validate(tok), "SessionTokenStore: revokeAll invalidates active token");
    }

    // 7. obsPluginConfigRoot (Roaming on Windows + Portable Mode override)
    {
        QTemporaryDir portableTmp;
        const QString modDir = portableTmp.path() + QStringLiteral("/plugin_config/iglesia-multi-rtmp");
        QDir().mkpath(modDir);
        const QString resolved = jvera::core::obsPluginConfigRoot(modDir);
        check(resolved == QDir::cleanPath(portableTmp.path() + QStringLiteral("/plugin_config")),
              "obsPluginConfigRoot: resolves parent directory in Portable Mode");
#ifdef _WIN32
        const QString defaultRoot = jvera::core::obsPluginConfigRoot();
        check(!defaultRoot.contains(QStringLiteral("AppData/Local"), Qt::CaseInsensitive),
              "obsPluginConfigRoot: never points to AppData/Local on Windows");
#endif
    }

    // 8. atomicWriteJson + readJsonWithBackupFallback + pre-upgrade snapshot redaction
    {
        QTemporaryDir tmp;
        const QString p = tmp.path() + QStringLiteral("/cfg.json");
        QJsonObject good{{QStringLiteral("version"), 1},
                         {QStringLiteral("pin"), QStringLiteral("654321")},
                         {QStringLiteral("targets"), QJsonArray{QJsonObject{{QStringLiteral("streamKey"), QStringLiteral("live_secret_123")}}}}};
        check(jvera::core::atomicWriteJson(p, good, true), "atomicWriteJson: writes initial JSON");
        QJsonObject good2 = good;
        good2[QStringLiteral("version")] = 2;
        check(jvera::core::atomicWriteJson(p, good2, true), "atomicWriteJson: updates primary and writes atomic .bak");

        // Corrupt primary file -> should recover from .bak
        {
            QFile f(p);
            check(f.open(QIODevice::WriteOnly | QIODevice::Truncate), "test fixture: corrupt primary file opened");
            f.write("{corrupt");
            f.close();
        }
        QJsonObject recovered;
        bool fromBak = false;
        check(jvera::core::readJsonWithBackupFallback(p, recovered, &fromBak) && fromBak && recovered.value(QStringLiteral("version")).toInt() == 1,
              "readJsonWithBackupFallback: recovers valid JSON from .bak on ParseError");

        // Snapshot redacts plaintext secrets
        check(jvera::core::createPreUpgradeSnapshot(p, QStringLiteral("2.0.0"), good),
              "createPreUpgradeSnapshot: creates snapshot");
        const QDir snapDir(tmp.path() + QStringLiteral("/snapshots"));
        const auto snaps = snapDir.entryInfoList(QDir::Files);
        bool redacted = false;
        if (!snaps.isEmpty()) {
            QFile sf(snaps.first().absoluteFilePath());
            if (sf.open(QIODevice::ReadOnly)) {
                const QByteArray raw = sf.readAll();
                redacted = !raw.contains("live_secret_123") && !raw.contains("654321");
            }
        }
        check(redacted, "createPreUpgradeSnapshot: redacts legacy plaintext RTMP keys and PINs");
    }

    // 9. DPAPI local secret store & AES-256-GCM encrypted suite backup roundtrip
#ifdef _WIN32
    {
        bool encOk = false, decOk = false;
        const QString enc = jvera::core::protectSecretForLocalDisk(QStringLiteral("rtmp_super_secret"), &encOk);
        const QString dec = jvera::core::unprotectSecretFromDisk(enc, &decOk);
        check(encOk && decOk && enc.startsWith(QStringLiteral("dpapi:")) && dec == QStringLiteral("rtmp_super_secret"),
              "secret-store: Windows DPAPI roundtrip succeeds");

        bool badDecOk = true;
        const QString bad = jvera::core::unprotectSecretFromDisk(QStringLiteral("dpapi:AAAAinvalid"), &badDecOk);
        check(!badDecOk && bad.isEmpty(), "secret-store: corrupted dpapi blob sets outOk=false");

        // Full suite backup encrypted AES-256-GCM + PIN stripping + allowLan forced false
        QTemporaryDir srcRoot;
        const QString modDir = srcRoot.path() + QStringLiteral("/iglesia-multi-rtmp");
        QDir().mkpath(modDir);
        QDir().mkpath(srcRoot.path() + QStringLiteral("/jvera-overlays"));
        jvera::core::atomicWriteJson(
            modDir + QStringLiteral("/iglesia-multi-rtmp.json"),
            QJsonObject{{QStringLiteral("targets"), QJsonArray{QJsonObject{
                {QStringLiteral("id"), QStringLiteral("t1")},
                {QStringLiteral("streamKey"), enc},
                {QStringLiteral("password"), QString()}
            }}}}, false);
        jvera::core::atomicWriteJson(
            srcRoot.path() + QStringLiteral("/jvera-overlays/server-config.json"),
            QJsonObject{{QStringLiteral("port"), 4480}, {QStringLiteral("allowLan"), true}, {QStringLiteral("pin"), QStringLiteral("998877")}},
            false);

        const QString bkpPath = srcRoot.path() + QStringLiteral("/suite.jverabackup");
        QString err;
        check(!jvera::core::exportFullSuiteBackup(bkpPath, true, err, QStringLiteral("short"), modDir),
              "suite-backup: rejects short passphrase (<8 chars) when including keys");
        check(jvera::core::exportFullSuiteBackup(bkpPath, true, err, QStringLiteral("StrongPass#2026"), modDir),
              "suite-backup: exports AES-256-GCM encrypted backup");
        check(jvera::core::isEncryptedSuiteBackupFile(bkpPath),
              "suite-backup: detects encrypted backup format");

        // Verify plaintext stream key & PIN do NOT appear on disk
        QFile bf(bkpPath);
        check(bf.open(QIODevice::ReadOnly), "test fixture: encrypted backup readable");
        const QByteArray bkpBytes = bf.readAll();
        bf.close();
        check(!bkpBytes.contains("rtmp_super_secret") && !bkpBytes.contains("998877"),
              "suite-backup: encrypted file contains zero plaintext secrets or PINs");

        QTemporaryDir dstRoot;
        const QString dstModDir = dstRoot.path() + QStringLiteral("/iglesia-multi-rtmp");
        QDir().mkpath(dstModDir);
        int restoredCnt = 0;
        check(!jvera::core::importFullSuiteBackup(bkpPath, restoredCnt, err, QStringLiteral("WrongPass#9999"), dstModDir),
              "suite-backup: rejects wrong passphrase on restore");
        check(jvera::core::importFullSuiteBackup(bkpPath, restoredCnt, err, QStringLiteral("StrongPass#2026"), dstModDir) && restoredCnt == 2,
              "suite-backup: decrypts and restores modules with valid passphrase");

        QJsonObject restoredSrv;
        jvera::core::readJsonObjectFromFile(dstRoot.path() + QStringLiteral("/jvera-overlays/server-config.json"), restoredSrv);
        check(!restoredSrv.contains(QStringLiteral("pin")) && restoredSrv.value(QStringLiteral("allowLan")).toBool(true) == false,
              "suite-backup: imported server-config strips PIN and forces allowLan=false");
    }
#endif

    // 10. Native C++ ISO/IEC 18004 QR encoder for OBS Docks (Multi-RTMP & Overlays)
    {
        const auto qr = jvera::core::encodeQrMatrix(QStringLiteral("http://192.168.1.50:4500"));
        check(qr.size == 25, "qr-code: encodes LAN URL into Version 2 (25x25) matrix");
        // Verify top-left, top-right, bottom-left finder corners + dark center core
        const bool findersOk = qr.at(0, 0) && qr.at(3, 3) && !qr.at(1, 1) &&
                               qr.at(0, qr.size - 1) && qr.at(3, qr.size - 4) &&
                               qr.at(qr.size - 1, 0) && qr.at(qr.size - 4, 3);
        check(findersOk, "qr-code: renders valid ISO finder patterns in 3 corners");
        const auto emptyQr = jvera::core::encodeQrMatrix(QStringLiteral("   "));
        check(emptyQr.size == 0, "qr-code: rejects blank input safely");
    }

    std::cout << "\nNative C++ Tests Summary: " << g_passed << " passed, " << g_failed << " failed.\n";
    return g_failed == 0 ? 0 : 1;
}
