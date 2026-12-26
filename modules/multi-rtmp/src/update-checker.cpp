#include "update-checker.hpp"
#include "plugin-macros.hpp"

#include <jvera/core/http-security.hpp>

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <QUrl>

namespace iglesia {

namespace {

struct SemVer {
    int major = 0;
    int minor = 0;
    int patch = 0;
    QString prerelease;
    bool valid = false;
};

SemVer parseSemVer(const QString &raw)
{
    SemVer v;
    QString clean = raw.trimmed();
    if (clean.startsWith(QLatin1Char('v'), Qt::CaseInsensitive)) {
        clean.remove(0, 1);
    }
    // Ignorar build metadata (+...) según SemVer 2.0
    const int plusIdx = clean.indexOf(QLatin1Char('+'));
    if (plusIdx >= 0) {
        clean = clean.left(plusIdx);
    }

    static const QRegularExpression rx(QStringLiteral(R"(^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$)"));
    const auto m = rx.match(clean);
    if (!m.hasMatch())
        return v;

    v.major = m.captured(1).toInt();
    v.minor = m.captured(2).isEmpty() ? 0 : m.captured(2).toInt();
    v.patch = m.captured(3).isEmpty() ? 0 : m.captured(3).toInt();
    v.prerelease = m.captured(4).trimmed();
    v.valid = true;
    return v;
}

int comparePrerelease(const QString &a, const QString &b)
{
    if (a == b) return 0;
    if (a.isEmpty()) return 1;  // release > prerelease
    if (b.isEmpty()) return -1;
    const QStringList pa = a.split(QLatin1Char('.'));
    const QStringList pb = b.split(QLatin1Char('.'));
    const int n = qMin(pa.size(), pb.size());
    for (int i = 0; i < n; ++i) {
        if (pa[i] == pb[i]) continue;
        bool na = false, nb = false;
        const int ia = pa[i].toInt(&na);
        const int ib = pb[i].toInt(&nb);
        if (na && nb) return (ia > ib) ? 1 : -1;
        if (na != nb) return na ? -1 : 1; // numérico < alfanumérico según SemVer 2.0
        return pa[i] > pb[i] ? 1 : -1;
    }
    return (pa.size() > pb.size()) ? 1 : -1;
}

} // namespace

UpdateChecker::UpdateChecker(QObject *parent) : QObject(parent)
{
    lastResult_.currentVersion = currentVersion();
    lastResult_.releasePageUrl = releasesPageUrl();
}

QString UpdateChecker::currentVersion() const
{
    return QString::fromUtf8(IGLESIA_PLUGIN_VERSION);
}

QString UpdateChecker::githubRepo() const
{
    return QString::fromUtf8(IGLESIA_GITHUB_REPO).trimmed();
}

QString UpdateChecker::releasesPageUrl() const
{
    const QString repo = githubRepo();
    if (repo.isEmpty() || repo.contains(QStringLiteral("TU-USUARIO"))) {
        return QStringLiteral("https://github.com/releases");
    }
    return QStringLiteral("https://github.com/%1/releases").arg(repo);
}

bool UpdateChecker::isNewerVersion(const QString &remoteVer, const QString &localVer)
{
    const SemVer r = parseSemVer(remoteVer);
    const SemVer l = parseSemVer(localVer);
    if (!r.valid || !l.valid)
        return false;

    if (r.major != l.major)
        return r.major > l.major;
    if (r.minor != l.minor)
        return r.minor > l.minor;
    if (r.patch != l.patch)
        return r.patch > l.patch;

    return comparePrerelease(r.prerelease, l.prerelease) > 0;
}

void UpdateChecker::checkForUpdates(bool manualRequest)
{
    if (checking_)
        return;

    const QString repo = githubRepo();
    if (repo.isEmpty() || !repo.contains(QLatin1Char('/')) || repo.contains(QStringLiteral("TU-USUARIO"))) {
        if (manualRequest) {
            emit checkFailed(
                QStringLiteral("Aún no se ha vinculado un repositorio de GitHub en esta compilación local. "
                               "Cuando compiles desde GitHub Actions, las actualizaciones se conectarán automáticamente a tu página de Releases."),
                true);
        }
        return;
    }

    checking_ = true;
    emit checkingStateChanged(true);

    const QUrl apiUrl(QStringLiteral("https://api.github.com/repos/%1/releases/latest").arg(repo));
    QNetworkRequest req(apiUrl);
    req.setRawHeader("Accept", "application/vnd.github+json");
    req.setRawHeader("User-Agent", ("JveraObsMultiSuite/" + currentVersion().toUtf8()));
    req.setMaximumRedirectsAllowed(3);
    req.setTransferTimeout(8000);

    QNetworkReply *reply = nam_.get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply, manualRequest]() {
        checking_ = false;
        emit checkingStateChanged(false);

        const auto netErr = reply->error();
        const int httpStatus = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        const QByteArray remaining = reply->rawHeader("X-RateLimit-Remaining");
        const QUrl finalUrl = reply->url();
        const QByteArray body = reply->readAll();
        reply->deleteLater();

        if (netErr != QNetworkReply::NoError) {
            QString msg = QStringLiteral("No se pudo comprobar si hay actualizaciones (sin conexión o GitHub no respondió).");
            if (httpStatus == 404) {
                msg = QStringLiteral("Todavía no hay ninguna versión publicada en GitHub Releases para este repositorio.");
            } else if (httpStatus == 429 || (httpStatus == 403 && remaining == "0")) {
                msg = QStringLiteral("Límite temporal de consultas de GitHub alcanzado. Intenta nuevamente en unos minutos.");
            }
            logWarn("Comprobación de actualizaciones: " + msg.toStdString());
            emit checkFailed(msg, manualRequest);
            return;
        }

        if (finalUrl.scheme().compare(QStringLiteral("https"), Qt::CaseInsensitive) != 0 ||
            finalUrl.host().compare(QStringLiteral("api.github.com"), Qt::CaseInsensitive) != 0) {
            emit checkFailed(QStringLiteral("Respuesta rechazada: redirección fuera de api.github.com."), manualRequest);
            return;
        }

        QJsonParseError jErr{};
        const QJsonDocument doc = QJsonDocument::fromJson(body, &jErr);
        if (jErr.error != QJsonParseError::NoError || !doc.isObject()) {
            emit checkFailed(QStringLiteral("Respuesta inesperada del servidor de actualizaciones."), manualRequest);
            return;
        }

        const QJsonObject obj = doc.object();
        QString tag = obj.value(QStringLiteral("tag_name")).toString().trimmed();
        if (tag.startsWith(QLatin1Char('v'), Qt::CaseInsensitive)) {
            tag.remove(0, 1);
        }

        UpdateInfo info;
        info.currentVersion = currentVersion();
        info.latestVersion = tag.isEmpty() ? currentVersion() : tag;
        info.releaseTitle = obj.value(QStringLiteral("name")).toString(QStringLiteral("JVERA OBS MultiSuite v") + info.latestVersion);
        info.releaseNotes = obj.value(QStringLiteral("body")).toString().trimmed();

        const QString rawPageUrl = obj.value(QStringLiteral("html_url")).toString();
        info.releasePageUrl = jvera::core::isSafeExternalGithubUrl(rawPageUrl) ? rawPageUrl : releasesPageUrl();

        const QString pubIso = obj.value(QStringLiteral("published_at")).toString();
        info.publishedDate = pubIso.size() >= 10 ? pubIso.left(10) : QString();

#ifdef Q_OS_WIN
        // Buscar automaticamente el instalador .exe de Windows x64 en los assets del release (solo URLs GitHub HTTPS)
        const QJsonArray assets = obj.value(QStringLiteral("assets")).toArray();
        for (const auto &aVal : assets) {
            const QJsonObject aObj = aVal.toObject();
            const QString aName = aObj.value(QStringLiteral("name")).toString();
            const QString aUrl = aObj.value(QStringLiteral("browser_download_url")).toString();
            if (aName.endsWith(QStringLiteral(".exe"), Qt::CaseInsensitive) &&
                jvera::core::isSafeExternalGithubUrl(aUrl)) {
                info.installerFileName = aName;
                info.installerDownloadUrl = aUrl;
                break;
            }
        }
#endif
        if (info.installerDownloadUrl.isEmpty()) {
            info.installerDownloadUrl = info.releasePageUrl;
        }

        info.hasUpdate = isNewerVersion(info.latestVersion, info.currentVersion);
        lastResult_ = info;

        if (info.hasUpdate) {
            logInfo("Nueva version disponible: v" + info.latestVersion.toStdString() +
                    " (actual: v" + info.currentVersion.toStdString() + ")");
            emit updateAvailable(info, manualRequest);
        } else {
            logInfo("Plugin actualizado (v" + info.currentVersion.toStdString() + ")");
            emit upToDate(info.currentVersion, manualRequest);
        }
    });
}

} // namespace iglesia
