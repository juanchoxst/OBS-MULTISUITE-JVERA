#include "update-checker.hpp"
#include "plugin-macros.hpp"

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
    bool isPrerelease = false;
    bool valid = false;
};

SemVer parseSemVer(const QString &raw)
{
    SemVer v;
    QString clean = raw.trimmed();
    if (clean.startsWith(QLatin1Char('v'), Qt::CaseInsensitive)) {
        clean.remove(0, 1);
    }

    static const QRegularExpression rx(QStringLiteral(R"(^(\d+)(?:\.(\d+))?(?:\.(\d+))?(.*)$)"));
    const auto m = rx.match(clean);
    if (!m.hasMatch())
        return v;

    v.major = m.captured(1).toInt();
    v.minor = m.captured(2).isEmpty() ? 0 : m.captured(2).toInt();
    v.patch = m.captured(3).isEmpty() ? 0 : m.captured(3).toInt();
    v.isPrerelease = !m.captured(4).trimmed().isEmpty();
    v.valid = true;
    return v;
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

    // 1.0.0 se considera mas reciente que 1.0.0-beta.1
    return (!r.isPrerelease && l.isPrerelease);
}

void UpdateChecker::checkForUpdates(bool manualRequest)
{
    if (checking_)
        return;

    const QString repo = githubRepo();
    if (repo.isEmpty() || !repo.contains(QLatin1Char('/')) || repo.contains(QStringLiteral("TU-USUARIO"))) {
        if (manualRequest) {
            emit checkFailed(
                QStringLiteral("Aun no se ha vinculado un repositorio de GitHub en esta compilacion local. "
                               "Cuando compiles desde GitHub Actions, las actualizaciones se conectaran automaticamente a tu pagina de Releases."),
                true);
        }
        return;
    }

    checking_ = true;
    emit checkingStateChanged(true);

    const QUrl apiUrl(QStringLiteral("https://api.github.com/repos/%1/releases/latest").arg(repo));
    QNetworkRequest req(apiUrl);
    req.setRawHeader("Accept", "application/vnd.github+json");
    req.setRawHeader("User-Agent", ("IglesiaObsSuite/" + currentVersion().toUtf8()));
    req.setTransferTimeout(8000);

    QNetworkReply *reply = nam_.get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply, manualRequest]() {
        checking_ = false;
        emit checkingStateChanged(false);

        const auto netErr = reply->error();
        const int httpStatus = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        const QByteArray body = reply->readAll();
        reply->deleteLater();

        if (netErr != QNetworkReply::NoError) {
            QString msg = QStringLiteral("No se pudo comprobar si hay actualizaciones (sin conexion o GitHub no respondio).");
            if (httpStatus == 404) {
                msg = QStringLiteral("Todavia no hay ninguna version publicada en GitHub Releases para este repositorio.");
            }
            logWarn("Comprobacion de actualizaciones: " + msg.toStdString());
            emit checkFailed(msg, manualRequest);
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
        info.releaseTitle = obj.value(QStringLiteral("name")).toString(QStringLiteral("Iglesia OBS Suite v") + info.latestVersion);
        info.releaseNotes = obj.value(QStringLiteral("body")).toString().trimmed();
        info.releasePageUrl = obj.value(QStringLiteral("html_url")).toString(releasesPageUrl());

        const QString pubIso = obj.value(QStringLiteral("published_at")).toString();
        info.publishedDate = pubIso.size() >= 10 ? pubIso.left(10) : QString();

        // Buscar automaticamente el instalador .exe de Windows x64 en los assets del release
        const QJsonArray assets = obj.value(QStringLiteral("assets")).toArray();
        for (const auto &aVal : assets) {
            const QJsonObject aObj = aVal.toObject();
            const QString aName = aObj.value(QStringLiteral("name")).toString();
            const QString aUrl = aObj.value(QStringLiteral("browser_download_url")).toString();
            if (aName.endsWith(QStringLiteral(".exe"), Qt::CaseInsensitive)) {
                info.installerFileName = aName;
                info.installerDownloadUrl = aUrl;
                break;
            }
        }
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
