#include "overlay-server.hpp"
#include "plugin-macros.hpp"

#include <jvera/core/atomic-json.hpp>
#include <jvera/core/config-migration.hpp>
#include <jvera/core/obs-scene-helper.hpp>
#include <jvera/core/shared-brand.hpp>
#include <obs-frontend-api.h>
#include <obs-module.h>
#include <util/bmem.h>

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QFontDatabase>
#include <QHostAddress>
#include <QJsonArray>
#include <QJsonDocument>
#include <QNetworkInterface>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QPointer>
#include <QRandomGenerator>
#include <QRegularExpression>
#include <QSaveFile>
#include <QUrl>
#include <QUrlQuery>
#include <utility>

namespace jvera::overlays {

namespace {

constexpr qint64 kMaxRequestBytes = 24 * 1024 * 1024; // 24 MB max (logos, QR, fuentes, Biblias XML/JSON)
constexpr qint64 kIdleSocketTimeoutMs = 90000;        // 90 s para evitar sockets colgados

bool atomicWriteJson(const QString &filePath, const QJsonObject &obj, bool keepBackup)
{
    return jvera::core::atomicWriteJson(filePath, obj, keepBackup);
}

bool atomicRestoreRawBytes(const QString &filePath, const QByteArray &data)
{
    QSaveFile out(filePath);
    if (!out.open(QIODevice::WriteOnly | QIODevice::Truncate))
        return false;
    if (out.write(data) != data.size()) {
        out.cancelWriting();
        return false;
    }
    return out.commit();
}

bool readJsonObjectFromFile(const QString &filePath, QJsonObject &out)
{
    return jvera::core::readJsonObjectFromFile(filePath, out);
}

} // namespace

OverlayServer::OverlayServer(QObject *parent) : QObject(parent)
{
    netManager_ = new QNetworkAccessManager(this);
    resolveDirectories();
    loadServerConfig();
    loadBiblesIndex();
    loadStateFromDisk();
    loadLiveMessagesFromDisk();

    connect(&server_, &QTcpServer::newConnection, this, &OverlayServer::onNewConnection);

    keepAliveTimer_.setInterval(15000);
    connect(&keepAliveTimer_, &QTimer::timeout, this, &OverlayServer::sendSseKeepAlive);

    // Inicializar metadata base de actualizaciones y comprobar suavemente tras 6s
    updateInfo_ = QJsonObject{
        {QStringLiteral("currentVersion"), QString::fromUtf8(JVERA_OVERLAYS_VERSION)},
        {QStringLiteral("latestVersion"), QString::fromUtf8(JVERA_OVERLAYS_VERSION)},
        {QStringLiteral("hasUpdate"), false},
        {QStringLiteral("checking"), false},
        {QStringLiteral("releasePageUrl"), QStringLiteral("https://github.com/%1/releases").arg(QString::fromUtf8(JVERA_GITHUB_REPO))},
        {QStringLiteral("installerDownloadUrl"), QString()},
        {QStringLiteral("installerFileName"), QString()},
        {QStringLiteral("releaseTitle"), QString()},
        {QStringLiteral("releaseNotes"), QString()},
        {QStringLiteral("publishedDate"), QString()},
        {QStringLiteral("skippedVersion"), skippedUpdateVersion_},
        {QStringLiteral("autoCheck"), autoCheckUpdates_}
    };
    if (autoCheckUpdates_ && serverEnabled_) {
        QTimer::singleShot(6000, this, [this]() {
            if (serverEnabled_) checkForUpdates(false);
        });
    }
}

OverlayServer::~OverlayServer()
{
    destroying_ = true;
    stop();
}

QString OverlayServer::generateSixDigitPin()
{
    const quint32 num = QRandomGenerator::system()->bounded(100000u, 1000000u);
    return QString::number(num);
}

void OverlayServer::resolveDirectories()
{
    char *rawWeb = obs_module_file("web");
    if (rawWeb) {
        webRootDir_ = QDir::cleanPath(QString::fromUtf8(rawWeb));
        bfree(rawWeb);
    }

    char *rawCfg = obs_module_config_path("overlays-state.json");
    if (rawCfg) {
        stateFilePath_ = QDir::cleanPath(QString::fromUtf8(rawCfg));
        bfree(rawCfg);
        configDir_ = QFileInfo(stateFilePath_).absolutePath();
    } else {
        configDir_ = QDir::homePath() + QStringLiteral("/jvera-overlays");
        stateFilePath_ = configDir_ + QStringLiteral("/overlays-state.json");
    }

    serverConfigPath_ = configDir_ + QStringLiteral("/server-config.json");
    assetsDir_ = configDir_ + QStringLiteral("/assets");
    biblesDir_ = configDir_ + QStringLiteral("/bibles");
    biblesIndexPath_ = biblesDir_ + QStringLiteral("/bibles-index.json");
    liveMessagesPath_ = configDir_ + QStringLiteral("/live-messages.json");
    QDir().mkpath(configDir_);
    QDir().mkpath(assetsDir_);
    QDir().mkpath(biblesDir_);

    logInfo("Web root: " + webRootDir_.toStdString());
    logInfo("Config dir: " + configDir_.toStdString());
}

void OverlayServer::loadServerConfig()
{
    QJsonObject cfg;
    if (readJsonObjectFromFile(serverConfigPath_, cfg)) {
        preferredPort_ = static_cast<quint16>(qBound(1024, cfg.value(QStringLiteral("port")).toInt(4480), 65000));
        serverEnabled_ = cfg.value(QStringLiteral("serverEnabled")).toBool(true);
        allowLan_ = cfg.value(QStringLiteral("allowLan")).toBool(false);
        accessPin_ = cfg.value(QStringLiteral("pin")).toString().trimmed();
        autoCheckUpdates_ = cfg.value(QStringLiteral("autoCheckUpdates")).toBool(true);
        skippedUpdateVersion_ = cfg.value(QStringLiteral("skippedUpdateVersion")).toString().trimmed();
    }
    if (accessPin_.size() < 4) {
        accessPin_ = generateSixDigitPin();
        saveServerConfig();
    }
}

void OverlayServer::saveServerConfig() const
{
    QJsonObject cfg;
    jvera::core::stampConfigMetadata(cfg, 1, QString::fromUtf8(JVERA_OVERLAYS_VERSION));
    cfg[QStringLiteral("port")] = static_cast<int>(preferredPort_);
    cfg[QStringLiteral("serverEnabled")] = serverEnabled_;
    cfg[QStringLiteral("allowLan")] = allowLan_;
    cfg[QStringLiteral("pin")] = accessPin_;
    cfg[QStringLiteral("autoCheckUpdates")] = autoCheckUpdates_;
    cfg[QStringLiteral("skippedUpdateVersion")] = skippedUpdateVersion_;
    atomicWriteJson(serverConfigPath_, cfg, false);
}

void OverlayServer::setServerEnabled(bool enabled)
{
    if (serverEnabled_ == enabled && server_.isListening() == enabled)
        return;
    serverEnabled_ = enabled;
    saveServerConfig();
    if (enabled) {
        start();
    } else {
        stop();
        logInfo("Servidor JVERA Overlays detenido por el usuario (modo ahorro de RAM/puerto).");
    }
}

void OverlayServer::setAutoCheckUpdates(bool enabled)
{
    autoCheckUpdates_ = enabled;
    updateInfo_[QStringLiteral("autoCheck")] = autoCheckUpdates_;
    saveServerConfig();
    emit updateInfoChanged(false);
}

void OverlayServer::skipUpdateVersion(const QString &ver)
{
    skippedUpdateVersion_ = ver.trimmed();
    updateInfo_[QStringLiteral("skippedVersion")] = skippedUpdateVersion_;
    saveServerConfig();
    emit updateInfoChanged(false);
    broadcastStateSse();
}

bool OverlayServer::isNewerVersion(const QString &remoteVer, const QString &localVer)
{
    auto parseVer = [](const QString &raw) -> QList<int> {
        QString s = raw.trimmed();
        if (s.startsWith(QLatin1Char('v'), Qt::CaseInsensitive)) s.remove(0, 1);
        static const QRegularExpression rx(QStringLiteral(R"(^(\d+)(?:\.(\d+))?(?:\.(\d+))?)"));
        const auto m = rx.match(s);
        if (!m.hasMatch()) return {};
        return { m.captured(1).toInt(),
                 m.captured(2).isEmpty() ? 0 : m.captured(2).toInt(),
                 m.captured(3).isEmpty() ? 0 : m.captured(3).toInt() };
    };
    const auto r = parseVer(remoteVer);
    const auto l = parseVer(localVer);
    if (r.size() != 3 || l.size() != 3) return false;
    for (int i = 0; i < 3; ++i) {
        if (r[i] != l[i]) return r[i] > l[i];
    }
    return false;
}

void OverlayServer::checkForUpdates(bool manualRequest)
{
    if (checkingUpdates_ || !netManager_)
        return;

    const QString repo = QString::fromUtf8(JVERA_GITHUB_REPO).trimmed();
    if (repo.isEmpty() || !repo.contains(QLatin1Char('/')))
        return;

    checkingUpdates_ = true;
    updateInfo_[QStringLiteral("checking")] = true;
    updateInfo_[QStringLiteral("error")] = QString();

    const QUrl apiUrl(QStringLiteral("https://api.github.com/repos/%1/releases/latest").arg(repo));
    QNetworkRequest req(apiUrl);
    req.setRawHeader("Accept", "application/vnd.github+json");
    req.setRawHeader("User-Agent", ("JVERA-OBS-MultiSuite/" + QByteArray(JVERA_OVERLAYS_VERSION)));
    req.setTransferTimeout(10000);

    QNetworkReply *reply = netManager_->get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply, manualRequest, repo]() {
        checkingUpdates_ = false;
        updateInfo_[QStringLiteral("checking")] = false;

        const auto netErr = reply->error();
        const QByteArray body = reply->readAll();
        reply->deleteLater();

        if (netErr != QNetworkReply::NoError) {
            updateInfo_[QStringLiteral("error")] = QStringLiteral("No se pudo comprobar actualizaciones (sin internet o GitHub no respondio).");
            emit updateInfoChanged(manualRequest);
            return;
        }

        QJsonParseError jErr{};
        const QJsonDocument doc = QJsonDocument::fromJson(body, &jErr);
        if (jErr.error != QJsonParseError::NoError || !doc.isObject()) {
            updateInfo_[QStringLiteral("error")] = QStringLiteral("Respuesta inesperada de GitHub Releases.");
            emit updateInfoChanged(manualRequest);
            return;
        }

        const QJsonObject obj = doc.object();
        QString tag = obj.value(QStringLiteral("tag_name")).toString().trimmed();
        if (tag.startsWith(QLatin1Char('v'), Qt::CaseInsensitive)) tag.remove(0, 1);

        const QString curVer = QString::fromUtf8(JVERA_OVERLAYS_VERSION);
        const QString latestVer = tag.isEmpty() ? curVer : tag;
        const QString releasePage = obj.value(QStringLiteral("html_url")).toString(
            QStringLiteral("https://github.com/%1/releases").arg(repo));

        QString exeUrl;
        QString exeName;
        for (const auto &aVal : obj.value(QStringLiteral("assets")).toArray()) {
            const QJsonObject aObj = aVal.toObject();
            const QString nm = aObj.value(QStringLiteral("name")).toString();
            if (nm.endsWith(QStringLiteral(".exe"), Qt::CaseInsensitive)) {
                exeName = nm;
                exeUrl = aObj.value(QStringLiteral("browser_download_url")).toString();
                break;
            }
        }
        if (exeUrl.isEmpty()) exeUrl = releasePage;

        const QString pubIso = obj.value(QStringLiteral("published_at")).toString();
        const bool hasUpd = isNewerVersion(latestVer, curVer);

        updateInfo_[QStringLiteral("currentVersion")] = curVer;
        updateInfo_[QStringLiteral("latestVersion")] = latestVer;
        updateInfo_[QStringLiteral("hasUpdate")] = hasUpd;
        updateInfo_[QStringLiteral("releaseTitle")] = obj.value(QStringLiteral("name")).toString(QStringLiteral("JVERA OBS MultiSuite v") + latestVer);
        updateInfo_[QStringLiteral("releaseNotes")] = obj.value(QStringLiteral("body")).toString().trimmed();
        updateInfo_[QStringLiteral("releasePageUrl")] = releasePage;
        updateInfo_[QStringLiteral("installerDownloadUrl")] = exeUrl;
        updateInfo_[QStringLiteral("installerFileName")] = exeName;
        updateInfo_[QStringLiteral("publishedDate")] = pubIso.size() >= 10 ? pubIso.left(10) : QString();
        updateInfo_[QStringLiteral("skippedVersion")] = skippedUpdateVersion_;
        updateInfo_[QStringLiteral("autoCheck")] = autoCheckUpdates_;
        updateInfo_[QStringLiteral("error")] = QString();

        if (hasUpd) {
            logInfo("Nueva version disponible: v" + latestVer.toStdString() + " (actual: v" + curVer.toStdString() + ")");
        }
        emit updateInfoChanged(manualRequest);
        broadcastStateSse();
    });
}

void OverlayServer::broadcastAuthRevokedToRemoteSse(const QString &reason)
{
    const QJsonObject payload{
        {QStringLiteral("reason"), reason.isEmpty() ? QStringLiteral("Sesión revocada.") : reason},
        {QStringLiteral("ts"), QDateTime::currentMSecsSinceEpoch()}
    };
    const QByteArray msg = "event: auth_revoked\ndata: " + QJsonDocument(payload).toJson(QJsonDocument::Compact) + "\n\n";
    const auto clientsCopy = sseClients_;
    for (QTcpSocket *s : clientsCopy) {
        if (s && !isPeerLoopback(s)) {
            if (s->state() == QAbstractSocket::ConnectedState) {
                s->write(msg);
                s->flush();
            }
            s->disconnectFromHost();
        }
    }
}

void OverlayServer::restartServer(bool deferRestart)
{
    if (!serverEnabled_) {
        emit serverStatusChanged();
        return;
    }
    if (deferRestart) {
        QTimer::singleShot(120, this, [this]() {
            if (!destroying_ && serverEnabled_) {
                start();
            }
        });
    } else {
        start();
    }
}

void OverlayServer::revokeAllRemoteSessions(const QString &reason, bool deferRestart)
{
    sessionStore_.revokeAll();
    broadcastAuthRevokedToRemoteSse(reason);
    restartServer(deferRestart);
    emit serverStatusChanged();
}

void OverlayServer::setLanAccess(bool enabled, bool deferRestart)
{
    if (allowLan_ == enabled && server_.isListening())
        return;
    allowLan_ = enabled;
    saveServerConfig();
    sessionStore_.revokeAll();
    broadcastAuthRevokedToRemoteSse(
        enabled ? QStringLiteral("Servidor Wi-Fi reiniciado. Ingresa el PIN actual.")
                : QStringLiteral("Servidor Wi-Fi desactivado desde el PC de OBS."));
    if (serverEnabled_) {
        restartServer(deferRestart);
    } else {
        emit serverStatusChanged();
    }
}

QString OverlayServer::regeneratePin(bool deferRestart)
{
    accessPin_ = generateSixDigitPin();
    saveServerConfig();
    revokeAllRemoteSessions(QStringLiteral("El PIN Wi-Fi fue cambiado. Inicia sesión con el nuevo PIN."), deferRestart);
    return accessPin_;
}

bool OverlayServer::setCustomPin(const QString &pin, bool deferRestart)
{
    const QString clean = pin.trimmed();
    static const QRegularExpression pinRx(QStringLiteral("^\\d{4,8}$"));
    if (!pinRx.match(clean).hasMatch()) {
        return false;
    }
    accessPin_ = clean;
    saveServerConfig();
    revokeAllRemoteSessions(QStringLiteral("El PIN Wi-Fi fue actualizado. Inicia sesión con el nuevo PIN."), deferRestart);
    return true;
}

QJsonObject OverlayServer::buildServerInfoPayload(bool includeSecrets) const
{
    QJsonObject info;
    info[QStringLiteral("version")] = QString::fromUtf8(JVERA_OVERLAYS_VERSION);
    info[QStringLiteral("port")] = static_cast<int>(port() ? port() : preferredPort_);
    info[QStringLiteral("serverRunning")] = isRunning();
    info[QStringLiteral("allowLan")] = allowLan_;
    info[QStringLiteral("isLocalHost")] = includeSecrets;
    info[QStringLiteral("stageUrl")] = stageUrl();
    info[QStringLiteral("deckLocalUrl")] = deckLocalUrl();
    info[QStringLiteral("studioLocalUrl")] = studioLocalUrl();
    info[QStringLiteral("studioLanUrl")] = studioLanUrl();
    const QString mainLanIp = lanIpAddress();
    info[QStringLiteral("lanIp")] = mainLanIp;
    QJsonArray lanIpsArr;
    if (!mainLanIp.isEmpty() && mainLanIp != QStringLiteral("127.0.0.1")) {
        lanIpsArr.append(mainLanIp);
    }
    for (const QString &ip : jvera::core::localIpv4Addresses()) {
        if (ip.isEmpty() || ip == mainLanIp || ip == QStringLiteral("127.0.0.1")) continue;
        const quint32 n = QHostAddress(ip).toIPv4Address();
        const bool isPrivate = ((n >> 24) == 10) || ((n >> 20) == 0xac1) || ((n >> 16) == 0xc0a8);
        if (isPrivate) lanIpsArr.append(ip);
    }
    info[QStringLiteral("lanIps")] = lanIpsArr;
    if (includeSecrets) {
        info[QStringLiteral("pin")] = accessPin_;
        info[QStringLiteral("studioLanAuthUrl")] = studioLanAuthenticatedUrl();
        info[QStringLiteral("deckLanAuthUrl")] = deckLanAuthenticatedUrl();
    }
    int remoteClients = 0;
    for (QTcpSocket *s : sseClients_) {
        if (s && !isPeerLoopback(s)) remoteClients++;
    }
    info[QStringLiteral("clients")] = sseClients_.size();
    info[QStringLiteral("remoteClients")] = remoteClients;
    info[QStringLiteral("obsLayer")] = buildObsLayerStatusJson();
    info[QStringLiteral("offline")] = true;
    info[QStringLiteral("author")] = QStringLiteral("Juan Vera — Juda Services");
    info[QStringLiteral("websiteUrl")] = QStringLiteral("https://judaservices.com");
    info[QStringLiteral("githubUrl")] = QStringLiteral("https://github.com/") + QString::fromUtf8(JVERA_GITHUB_REPO);
    info[QStringLiteral("updateInfo")] = updateInfo_;
    return info;
}

QJsonObject OverlayServer::buildDefaultState() const
{
    QJsonObject brand;
    brand[QStringLiteral("churchName")] = QStringLiteral("Mi Iglesia");
    brand[QStringLiteral("primary")] = QStringLiteral("#2563EB");
    brand[QStringLiteral("accent")] = QStringLiteral("#F59E0B");
    brand[QStringLiteral("bg")] = QStringLiteral("#0F172A");
    brand[QStringLiteral("text")] = QStringLiteral("#FFFFFF");
    brand[QStringLiteral("textMuted")] = QStringLiteral("#CBD5E1");
    brand[QStringLiteral("font")] = QStringLiteral("Inter");
    brand[QStringLiteral("logoUrl")] = QString();

    QJsonObject settings;
    settings[QStringLiteral("exclusiveByService")] = true;     // Reemplaza automaticamente otro LT/Versiculo activo
    settings[QStringLiteral("exclusiveCrossService")] = true;  // Evita colision entre Lower Third y Versiculo en la misma zona
    settings[QStringLiteral("safeEditMode")] = true;           // No filtra teclas en vivo mientras editas un item EN AIRE
    settings[QStringLiteral("bibleInstantAir")] = true;        // Doble clic / Enter / Sig proyecta versiculos directo en vivo

    QJsonArray items;

    // 1. Lower Third (SMPTE 90% Title Safe: x>=5%, y<=80%, fuente >=36/24px)
    {
        QJsonObject item;
        item[QStringLiteral("id")] = QStringLiteral("ov-lt-1");
        item[QStringLiteral("service")] = QStringLiteral("lower_third");
        item[QStringLiteral("name")] = QStringLiteral("Predicador — Pastor Principal");
        item[QStringLiteral("templateId")] = QStringLiteral("lt-01");
        item[QStringLiteral("visible")] = false;
        item[QStringLiteral("content")] = QJsonObject{
            {QStringLiteral("title"), QStringLiteral("Pr. Juan Vera")},
            {QStringLiteral("subtitle"), QStringLiteral("Serie: Viviendo en Gracia • Culto Dominical")},
            {QStringLiteral("kicker"), QStringLiteral("MENSAJE DE HOY")},
            {QStringLiteral("imageUrl"), QString()}
        };
        item[QStringLiteral("transform")] = QJsonObject{
            {QStringLiteral("x"), 5.5},
            {QStringLiteral("y"), 76.0},
            {QStringLiteral("scale"), 100.0},
            {QStringLiteral("opacity"), 100.0},
            {QStringLiteral("maxWidth"), 820},
            {QStringLiteral("rotation"), 0.0}
        };
        item[QStringLiteral("style")] = QJsonObject{
            {QStringLiteral("primary"), QStringLiteral("#2563EB")},
            {QStringLiteral("accent"), QStringLiteral("#F59E0B")},
            {QStringLiteral("bg"), QStringLiteral("#0F172A")},
            {QStringLiteral("bgOpacity"), 92},
            {QStringLiteral("text"), QStringLiteral("#F8FAFC")},
            {QStringLiteral("textMuted"), QStringLiteral("#CBD5E1")},
            {QStringLiteral("borderColor"), QStringLiteral("#3B82F6")},
            {QStringLiteral("borderWidth"), 1},
            {QStringLiteral("radius"), 14},
            {QStringLiteral("surface"), QStringLiteral("satin-grad")},
            {QStringLiteral("shadow"), 65},
            {QStringLiteral("padding"), 20},
            {QStringLiteral("align"), QStringLiteral("left")},
            {QStringLiteral("fontFamily"), QStringLiteral("Inter")},
            {QStringLiteral("titleSize"), 38},
            {QStringLiteral("subtitleSize"), 23},
            {QStringLiteral("fontWeight"), 800},
            {QStringLiteral("letterSpacing"), 0.0},
            {QStringLiteral("lineHeight"), 1.2},
            {QStringLiteral("uppercase"), false},
            {QStringLiteral("textShadow"), true},
            {QStringLiteral("customCss"), QString()}
        };
        item[QStringLiteral("animation")] = QJsonObject{
            {QStringLiteral("in"), QStringLiteral("slide-left")},
            {QStringLiteral("out"), QStringLiteral("slide-left")},
            {QStringLiteral("durationMs"), 520},
            {QStringLiteral("autoHideSec"), 0}
        };
        items.append(item);
    }

    // 2. Versiculo Biblico (legible en movil + Title Safe)
    {
        QJsonObject item;
        item[QStringLiteral("id")] = QStringLiteral("ov-sc-1");
        item[QStringLiteral("service")] = QStringLiteral("scripture");
        item[QStringLiteral("name")] = QStringLiteral("Versículo — Salmos 23:1");
        item[QStringLiteral("templateId")] = QStringLiteral("sc-01");
        item[QStringLiteral("visible")] = false;
        item[QStringLiteral("content")] = QJsonObject{
            {QStringLiteral("reference"), QStringLiteral("Salmos 23:1")},
            {QStringLiteral("version"), QStringLiteral("RV1909")},
            {QStringLiteral("verse"), QStringLiteral("JEHOVÁ es mi pastor; nada me faltará. En lugares de delicados pastos me hará yacer.")}
        };
        item[QStringLiteral("transform")] = QJsonObject{
            {QStringLiteral("x"), 11.2},
            {QStringLiteral("y"), 69.0},
            {QStringLiteral("scale"), 100.0},
            {QStringLiteral("opacity"), 100.0},
            {QStringLiteral("maxWidth"), 1490},
            {QStringLiteral("rotation"), 0.0}
        };
        item[QStringLiteral("style")] = QJsonObject{
            {QStringLiteral("primary"), QStringLiteral("#D97706")},
            {QStringLiteral("accent"), QStringLiteral("#FCD34D")},
            {QStringLiteral("bg"), QStringLiteral("#0B1120")},
            {QStringLiteral("bgOpacity"), 93},
            {QStringLiteral("text"), QStringLiteral("#F8FAFC")},
            {QStringLiteral("textMuted"), QStringLiteral("#FDE68A")},
            {QStringLiteral("borderColor"), QStringLiteral("#D97706")},
            {QStringLiteral("borderWidth"), 1},
            {QStringLiteral("radius"), 16},
            {QStringLiteral("surface"), QStringLiteral("satin-grad")},
            {QStringLiteral("shadow"), 70},
            {QStringLiteral("padding"), 26},
            {QStringLiteral("align"), QStringLiteral("center")},
            {QStringLiteral("fontFamily"), QStringLiteral("Playfair Display")},
            {QStringLiteral("titleSize"), 36},
            {QStringLiteral("subtitleSize"), 24},
            {QStringLiteral("fontWeight"), 600},
            {QStringLiteral("letterSpacing"), 0.2},
            {QStringLiteral("lineHeight"), 1.4},
            {QStringLiteral("uppercase"), false},
            {QStringLiteral("textShadow"), true},
            {QStringLiteral("customCss"), QString()}
        };
        item[QStringLiteral("animation")] = QJsonObject{
            {QStringLiteral("in"), QStringLiteral("slide-up")},
            {QStringLiteral("out"), QStringLiteral("fade")},
            {QStringLiteral("durationMs"), 520},
            {QStringLiteral("autoHideSec"), 0}
        };
        items.append(item);
    }

    // 3. Cuenta regresiva pre-culto
    {
        QJsonObject item;
        item[QStringLiteral("id")] = QStringLiteral("ov-cd-1");
        item[QStringLiteral("service")] = QStringLiteral("countdown");
        item[QStringLiteral("name")] = QStringLiteral("Cuenta Regresiva — Pre-Culto (5 min)");
        item[QStringLiteral("templateId")] = QStringLiteral("cd-02");
        item[QStringLiteral("visible")] = false;
        item[QStringLiteral("content")] = QJsonObject{
            {QStringLiteral("heading"), QStringLiteral("COMENZAMOS EN BREVE")},
            {QStringLiteral("subheading"), QStringLiteral("Prepara tu corazón • Comparte esta transmisión")},
            {QStringLiteral("finishText"), QStringLiteral("¡BIENVENIDOS! YA COMENZAMOS")},
            {QStringLiteral("durationSec"), 300},
            {QStringLiteral("running"), false},
            {QStringLiteral("targetEpochMs"), 0},
            {QStringLiteral("pausedRemainingSec"), 300}
        };
        item[QStringLiteral("transform")] = QJsonObject{
            {QStringLiteral("x"), 25.0},
            {QStringLiteral("y"), 31.0},
            {QStringLiteral("scale"), 100.0},
            {QStringLiteral("opacity"), 100.0},
            {QStringLiteral("maxWidth"), 960},
            {QStringLiteral("rotation"), 0.0}
        };
        item[QStringLiteral("style")] = QJsonObject{
            {QStringLiteral("primary"), QStringLiteral("#2563EB")},
            {QStringLiteral("accent"), QStringLiteral("#38BDF8")},
            {QStringLiteral("bg"), QStringLiteral("#0B1120")},
            {QStringLiteral("bgOpacity"), 92},
            {QStringLiteral("text"), QStringLiteral("#F8FAFC")},
            {QStringLiteral("textMuted"), QStringLiteral("#CBD5E1")},
            {QStringLiteral("borderColor"), QStringLiteral("#38BDF8")},
            {QStringLiteral("borderWidth"), 1},
            {QStringLiteral("radius"), 20},
            {QStringLiteral("surface"), QStringLiteral("satin-grad")},
            {QStringLiteral("shadow"), 75},
            {QStringLiteral("padding"), 30},
            {QStringLiteral("align"), QStringLiteral("center")},
            {QStringLiteral("fontFamily"), QStringLiteral("Montserrat")},
            {QStringLiteral("titleSize"), 92},
            {QStringLiteral("subtitleSize"), 24},
            {QStringLiteral("fontWeight"), 800},
            {QStringLiteral("letterSpacing"), 2.0},
            {QStringLiteral("lineHeight"), 1.1},
            {QStringLiteral("uppercase"), true},
            {QStringLiteral("textShadow"), true},
            {QStringLiteral("customCss"), QString()}
        };
        item[QStringLiteral("animation")] = QJsonObject{
            {QStringLiteral("in"), QStringLiteral("zoom-soft")},
            {QStringLiteral("out"), QStringLiteral("fade")},
            {QStringLiteral("durationMs"), 560},
            {QStringLiteral("autoHideSec"), 0}
        };
        items.append(item);
    }

    // 4. Cintillo / Ticker dentro de Title Safe Area (y=88%, x=5%, width=1728px)
    {
        QJsonObject item;
        item[QStringLiteral("id")] = QStringLiteral("ov-tk-1");
        item[QStringLiteral("service")] = QStringLiteral("ticker");
        item[QStringLiteral("name")] = QStringLiteral("Anuncios de la Semana");
        item[QStringLiteral("templateId")] = QStringLiteral("tk-02");
        item[QStringLiteral("visible")] = false;
        item[QStringLiteral("content")] = QJsonObject{
            {QStringLiteral("badge"), QStringLiteral("ANUNCIOS")},
            {QStringLiteral("messages"), QStringLiteral("Culto de Oración: Miércoles 19:30h\nReunión de Jóvenes: Sábado 18:00h\nEscuela Dominical para niños todos los domingos 11:00h\nSíguenos en nuestras redes sociales")},
            {QStringLiteral("separator"), QStringLiteral("✦")},
            {QStringLiteral("speedSec"), 28},
            {QStringLiteral("tickerMode"), QStringLiteral("scroll")}
        };
        item[QStringLiteral("transform")] = QJsonObject{
            {QStringLiteral("x"), 5.0},
            {QStringLiteral("y"), 88.0},
            {QStringLiteral("scale"), 100.0},
            {QStringLiteral("opacity"), 100.0},
            {QStringLiteral("maxWidth"), 1728},
            {QStringLiteral("rotation"), 0.0}
        };
        item[QStringLiteral("style")] = QJsonObject{
            {QStringLiteral("primary"), QStringLiteral("#1D4ED8")},
            {QStringLiteral("accent"), QStringLiteral("#F59E0B")},
            {QStringLiteral("bg"), QStringLiteral("#0F172A")},
            {QStringLiteral("bgOpacity"), 94},
            {QStringLiteral("text"), QStringLiteral("#F8FAFC")},
            {QStringLiteral("textMuted"), QStringLiteral("#E2E8F0")},
            {QStringLiteral("borderColor"), QStringLiteral("#3B82F6")},
            {QStringLiteral("borderWidth"), 1},
            {QStringLiteral("radius"), 999},
            {QStringLiteral("surface"), QStringLiteral("satin-grad")},
            {QStringLiteral("shadow"), 60},
            {QStringLiteral("padding"), 12},
            {QStringLiteral("align"), QStringLiteral("left")},
            {QStringLiteral("fontFamily"), QStringLiteral("Inter")},
            {QStringLiteral("titleSize"), 24},
            {QStringLiteral("subtitleSize"), 20},
            {QStringLiteral("fontWeight"), 700},
            {QStringLiteral("letterSpacing"), 0.3},
            {QStringLiteral("lineHeight"), 1.2},
            {QStringLiteral("uppercase"), false},
            {QStringLiteral("textShadow"), false},
            {QStringLiteral("customCss"), QString()}
        };
        item[QStringLiteral("animation")] = QJsonObject{
            {QStringLiteral("in"), QStringLiteral("slide-up")},
            {QStringLiteral("out"), QStringLiteral("slide-down")},
            {QStringLiteral("durationMs"), 460},
            {QStringLiteral("autoHideSec"), 0}
        };
        items.append(item);
    }

    // 5. Mosca EN VIVO + Reloj (Title Safe: x=5%, y=5%)
    {
        QJsonObject item;
        item[QStringLiteral("id")] = QStringLiteral("ov-bg-1");
        item[QStringLiteral("service")] = QStringLiteral("bug");
        item[QStringLiteral("name")] = QStringLiteral("Mosca EN VIVO + Reloj");
        item[QStringLiteral("templateId")] = QStringLiteral("bg-01");
        item[QStringLiteral("visible")] = false;
        item[QStringLiteral("content")] = QJsonObject{
            {QStringLiteral("label"), QStringLiteral("EN VIVO")},
            {QStringLiteral("sublabel"), QStringLiteral("CULTO DOMINICAL")},
            {QStringLiteral("showClock"), true},
            {QStringLiteral("showPulse"), true},
            {QStringLiteral("logoUrl"), QString()}
        };
        item[QStringLiteral("transform")] = QJsonObject{
            {QStringLiteral("x"), 5.0},
            {QStringLiteral("y"), 5.0},
            {QStringLiteral("scale"), 100.0},
            {QStringLiteral("opacity"), 100.0},
            {QStringLiteral("maxWidth"), 480},
            {QStringLiteral("rotation"), 0.0}
        };
        item[QStringLiteral("style")] = QJsonObject{
            {QStringLiteral("primary"), QStringLiteral("#DC2626")},
            {QStringLiteral("accent"), QStringLiteral("#F87171")},
            {QStringLiteral("bg"), QStringLiteral("#0F172A")},
            {QStringLiteral("bgOpacity"), 92},
            {QStringLiteral("text"), QStringLiteral("#F8FAFC")},
            {QStringLiteral("textMuted"), QStringLiteral("#CBD5E1")},
            {QStringLiteral("borderColor"), QStringLiteral("#EF4444")},
            {QStringLiteral("borderWidth"), 1},
            {QStringLiteral("radius"), 999},
            {QStringLiteral("surface"), QStringLiteral("satin-grad")},
            {QStringLiteral("shadow"), 55},
            {QStringLiteral("padding"), 11},
            {QStringLiteral("align"), QStringLiteral("left")},
            {QStringLiteral("fontFamily"), QStringLiteral("Montserrat")},
            {QStringLiteral("titleSize"), 20},
            {QStringLiteral("subtitleSize"), 18},
            {QStringLiteral("fontWeight"), 800},
            {QStringLiteral("letterSpacing"), 1.0},
            {QStringLiteral("lineHeight"), 1.1},
            {QStringLiteral("uppercase"), true},
            {QStringLiteral("textShadow"), false},
            {QStringLiteral("customCss"), QString()}
        };
        item[QStringLiteral("animation")] = QJsonObject{
            {QStringLiteral("in"), QStringLiteral("fade")},
            {QStringLiteral("out"), QStringLiteral("fade")},
            {QStringLiteral("durationMs"), 400},
            {QStringLiteral("autoHideSec"), 0}
        };
        items.append(item);
    }

    // 6. Tarjeta Ofrendas / QR / Redes (Title Safe)
    {
        QJsonObject item;
        item[QStringLiteral("id")] = QStringLiteral("ov-gv-1");
        item[QStringLiteral("service")] = QStringLiteral("giving");
        item[QStringLiteral("name")] = QStringLiteral("Ofrendas y Redes — QR");
        item[QStringLiteral("templateId")] = QStringLiteral("gv-01");
        item[QStringLiteral("visible")] = false;
        item[QStringLiteral("content")] = QJsonObject{
            {QStringLiteral("kicker"), QStringLiteral("DIEZMOS Y OFRENDAS")},
            {QStringLiteral("title"), QStringLiteral("Siembra con alegría")},
            {QStringLiteral("details"), QStringLiteral("Bizum: 00000 • ES00 0000 0000 0000\nEscanea el QR con tu celular")},
            {QStringLiteral("handle"), QStringLiteral("@tuiglesia • www.tuiglesia.org")},
            {QStringLiteral("qrImageUrl"), QString()}
        };
        item[QStringLiteral("transform")] = QJsonObject{
            {QStringLiteral("x"), 60.0},
            {QStringLiteral("y"), 66.0},
            {QStringLiteral("scale"), 100.0},
            {QStringLiteral("opacity"), 100.0},
            {QStringLiteral("maxWidth"), 670},
            {QStringLiteral("rotation"), 0.0}
        };
        item[QStringLiteral("style")] = QJsonObject{
            {QStringLiteral("primary"), QStringLiteral("#059669")},
            {QStringLiteral("accent"), QStringLiteral("#34D399")},
            {QStringLiteral("bg"), QStringLiteral("#0B1320")},
            {QStringLiteral("bgOpacity"), 94},
            {QStringLiteral("text"), QStringLiteral("#F8FAFC")},
            {QStringLiteral("textMuted"), QStringLiteral("#A7F3D0")},
            {QStringLiteral("borderColor"), QStringLiteral("#10B981")},
            {QStringLiteral("borderWidth"), 1},
            {QStringLiteral("radius"), 18},
            {QStringLiteral("surface"), QStringLiteral("satin-grad")},
            {QStringLiteral("shadow"), 70},
            {QStringLiteral("padding"), 22},
            {QStringLiteral("align"), QStringLiteral("left")},
            {QStringLiteral("fontFamily"), QStringLiteral("Outfit")},
            {QStringLiteral("titleSize"), 28},
            {QStringLiteral("subtitleSize"), 20},
            {QStringLiteral("fontWeight"), 700},
            {QStringLiteral("letterSpacing"), 0.2},
            {QStringLiteral("lineHeight"), 1.35},
            {QStringLiteral("uppercase"), false},
            {QStringLiteral("textShadow"), false},
            {QStringLiteral("customCss"), QString()}
        };
        item[QStringLiteral("animation")] = QJsonObject{
            {QStringLiteral("in"), QStringLiteral("slide-right")},
            {QStringLiteral("out"), QStringLiteral("slide-right")},
            {QStringLiteral("durationMs"), 500},
            {QStringLiteral("autoHideSec"), 0}
        };
        items.append(item);
    }

    QJsonObject root;
    root[QStringLiteral("schemaVersion")] = 3;
    root[QStringLiteral("revision")] = 1;
    root[QStringLiteral("brand")] = brand;
    root[QStringLiteral("settings")] = settings;
    root[QStringLiteral("items")] = items;
    root[QStringLiteral("userTemplates")] = QJsonArray();
    root[QStringLiteral("customThemes")] = QJsonArray();
    root[QStringLiteral("bibleQueue")] = QJsonArray();
    root[QStringLiteral("speakerPresets")] = QJsonArray{
        QJsonObject{
            {QStringLiteral("id"), QStringLiteral("spk-1")},
            {QStringLiteral("kicker"), QStringLiteral("MENSAJE DE HOY")},
            {QStringLiteral("title"), QStringLiteral("Pr. Juan Vera")},
            {QStringLiteral("subtitle"), QStringLiteral("Pastor Principal • Culto Dominical")},
            {QStringLiteral("imageUrl"), QString()}
        }
    };
    return root;
}

void OverlayServer::loadBiblesIndex()
{
    QJsonObject loaded;
    if (readJsonObjectFromFile(biblesIndexPath_, loaded) && loaded.contains(QStringLiteral("items"))) {
        biblesIndex_ = loaded;
    } else {
        biblesIndex_ = QJsonObject{
            {QStringLiteral("defaultBibleId"), QStringLiteral("rvr1909")},
            {QStringLiteral("items"), QJsonArray()}
        };
        saveBiblesIndex();
    }
}

bool OverlayServer::saveBiblesIndex() const
{
    return atomicWriteJson(biblesIndexPath_, biblesIndex_, true);
}

void OverlayServer::loadStateFromDisk()
{
    const QString curVer = QString::fromUtf8(JVERA_OVERLAYS_VERSION);
    QJsonObject loaded;
    if (readJsonObjectFromFile(stateFilePath_, loaded) && loaded.contains(QStringLiteral("items"))) {
        jvera::core::createPreUpgradeSnapshot(stateFilePath_, curVer, loaded);
        state_ = loaded;
        if (!state_.contains(QStringLiteral("settings"))) {
            state_[QStringLiteral("settings")] = QJsonObject{
                {QStringLiteral("exclusiveByService"), true},
                {QStringLiteral("exclusiveCrossService"), true},
                {QStringLiteral("safeEditMode"), true},
                {QStringLiteral("bibleInstantAir"), true}
            };
        }
        if (!state_.contains(QStringLiteral("userTemplates"))) {
            state_[QStringLiteral("userTemplates")] = QJsonArray();
        }
        if (!state_.contains(QStringLiteral("bibleQueue"))) {
            state_[QStringLiteral("bibleQueue")] = QJsonArray();
        }
        if (!state_.contains(QStringLiteral("speakerPresets"))) {
            state_[QStringLiteral("speakerPresets")] = QJsonArray();
        }
        jvera::core::stampConfigMetadata(state_, 3, curVer);
        return;
    }

    // Recuperacion automatica desde .bak en caso de corte de luz
    const QString bakPath = stateFilePath_ + QStringLiteral(".bak");
    if (readJsonObjectFromFile(bakPath, loaded) && loaded.contains(QStringLiteral("items"))) {
        logWarn("overlays-state.json danado; recuperado automaticamente desde .bak.");
        state_ = loaded;
        if (!state_.contains(QStringLiteral("userTemplates"))) {
            state_[QStringLiteral("userTemplates")] = QJsonArray();
        }
        jvera::core::stampConfigMetadata(state_, 3, curVer);
        saveStateToDisk();
        return;
    }

    state_ = buildDefaultState();
    const QJsonObject shared = jvera::core::loadSharedBrand(configDir_);
    if (!shared.isEmpty()) {
        QJsonObject b = state_.value(QStringLiteral("brand")).toObject();
        for (const char *k : {"churchName", "primary", "accent", "bg", "text", "textMuted", "font"}) {
            const QString key = QString::fromUtf8(k);
            if (!shared.value(key).toString().trimmed().isEmpty()) {
                b[key] = shared.value(key).toString().trimmed();
            }
        }
        state_[QStringLiteral("brand")] = b;
    }
    jvera::core::stampConfigMetadata(state_, 3, curVer);
    saveStateToDisk();
}

bool OverlayServer::saveStateToDisk() const
{
    QJsonObject copy = state_;
    jvera::core::stampConfigMetadata(copy, 3, QString::fromUtf8(JVERA_OVERLAYS_VERSION));
    if (!atomicWriteJson(stateFilePath_, copy, true)) {
        logError("No se pudo guardar atomicamente overlays-state.json");
        return false;
    }
    // Sincronizar marca compartida con JVERA Letras & Proyeccion (offline)
    QJsonObject b = copy.value(QStringLiteral("brand")).toObject();
    if (!b.isEmpty()) {
        const QString logoUrl = b.value(QStringLiteral("logoUrl")).toString().trimmed();
        if (logoUrl.startsWith(QStringLiteral("/assets/"))) {
            const QString fname = QFileInfo(logoUrl.mid(8)).fileName();
            const QString diskPath = assetsDir_ + QLatin1Char('/') + fname;
            if (QFile::exists(diskPath)) {
                b[QStringLiteral("logoDiskPath")] = diskPath;
            }
        }
        jvera::core::saveSharedBrand(b, configDir_);
    }
    return true;
}

void OverlayServer::broadcastObsSse()
{
    if (sseClients_.isEmpty())
        return;
    const QByteArray msg = "event: obs\ndata: " + QJsonDocument(buildObsStatusPayload()).toJson(QJsonDocument::Compact) + "\n\n";
    constexpr qint64 kMaxSsePendingBytes = 2 * 1024 * 1024;
    const auto clientsCopy = sseClients_;
    for (QTcpSocket *s : clientsCopy) {
        if (s->state() != QAbstractSocket::ConnectedState || s->bytesToWrite() > kMaxSsePendingBytes) {
            s->disconnectFromHost();
            continue;
        }
        s->write(msg);
        s->flush();
    }
}

void OverlayServer::onObsFrontendStateChanged()
{
    obsStreaming_ = obs_frontend_streaming_active();
    broadcastObsSse();
    emit obsSceneChanged();
}

QJsonObject OverlayServer::buildObsLayerStatusJson() const
{
    const auto st = jvera::core::inspectBrowserLayerInObs("JVERA Overlays (Capa en Vivo)", QStringLiteral("/stage"));
    return jvera::core::obsLayerStatusToJson(st);
}

QJsonObject OverlayServer::attachOverlaySourceToObs(bool allScenes)
{
    if (!isRunning()) {
        return QJsonObject{
            {QStringLiteral("ok"), false},
            {QStringLiteral("error"), QStringLiteral("El servidor local de Overlays está detenido. Enciéndelo primero.")}
        };
    }
    const auto res = jvera::core::attachBrowserLayerToObs(
        "JVERA Overlays (Capa en Vivo)", stageUrl(), allScenes, QStringLiteral("auto"));

    if (res.ok) {
        broadcastObsSse();
        emit obsSceneChanged();
        emit serverStatusChanged();
        QTimer::singleShot(650, this, [this]() {
            if (!destroying_) triggerVisualTestPulse();
        });
    }

    return QJsonObject{
        {QStringLiteral("ok"), res.ok},
        {QStringLiteral("error"), res.error},
        {QStringLiteral("width"), res.width},
        {QStringLiteral("height"), res.height},
        {QStringLiteral("fps"), res.fps},
        {QStringLiteral("addedCount"), res.addedCount},
        {QStringLiteral("updatedScenes"), res.updatedScenes},
        {QStringLiteral("resolutionLabel"), res.resolutionLabel},
        {QStringLiteral("obsLayer"), buildObsLayerStatusJson()}
    };
}

void OverlayServer::triggerVisualTestPulse()
{
    if (sseClients_.isEmpty())
        return;
    const QJsonObject payload{
        {QStringLiteral("module"), QStringLiteral("overlays")},
        {QStringLiteral("message"), QStringLiteral("JVERA OVERLAYS CONECTADO EN OBS")},
        {QStringLiteral("ts"), QDateTime::currentMSecsSinceEpoch()}
    };
    const QByteArray msg = "event: test_pulse\ndata: " + QJsonDocument(payload).toJson(QJsonDocument::Compact) + "\n\n";
    constexpr qint64 kMaxSsePendingBytes = 2 * 1024 * 1024;
    const auto clientsCopy = sseClients_;
    for (QTcpSocket *s : clientsCopy) {
        if (s->state() != QAbstractSocket::ConnectedState || s->bytesToWrite() > kMaxSsePendingBytes) {
            s->disconnectFromHost();
            continue;
        }
        s->write(msg);
        s->flush();
    }
}

QJsonObject OverlayServer::buildObsStatusPayload() const
{
    QJsonObject out;
    out[QStringLiteral("streaming")] = obs_frontend_streaming_active();
    out[QStringLiteral("recording")] = obs_frontend_recording_active();
    out[QStringLiteral("replayBuffer")] = obs_frontend_replay_buffer_active();

    QString curScene;
    if (obs_source_t *sc = obs_frontend_get_current_scene()) {
        const char *nm = obs_source_get_name(sc);
        if (nm) curScene = QString::fromUtf8(nm);
        obs_source_release(sc);
    }
    out[QStringLiteral("currentScene")] = curScene;

    QJsonArray scenesArr;
    struct obs_frontend_source_list scenes = {};
    obs_frontend_get_scenes(&scenes);
    for (size_t i = 0; i < scenes.sources.num; ++i) {
        const char *nm = obs_source_get_name(scenes.sources.array[i]);
        if (nm) scenesArr.append(QString::fromUtf8(nm));
    }
    obs_frontend_source_list_free(&scenes);
    out[QStringLiteral("scenes")] = scenesArr;

    QJsonArray audioArr;
    struct AudioEnumCtx {
        QJsonArray *arr;
    } ctx{&audioArr};

    obs_enum_sources(
        [](void *param, obs_source_t *src) -> bool {
            if (!src) return true;
            const uint32_t flags = obs_source_get_output_flags(src);
            if (!(flags & OBS_SOURCE_AUDIO)) return true;
            if (!obs_source_active(src) && obs_source_get_type(src) != OBS_SOURCE_TYPE_INPUT) return true;
            const char *nm = obs_source_get_name(src);
            if (!nm || nm[0] == '\0') return true;
            auto *c = static_cast<AudioEnumCtx *>(param);
            QJsonObject a;
            a[QStringLiteral("name")] = QString::fromUtf8(nm);
            a[QStringLiteral("muted")] = obs_source_muted(src);
            a[QStringLiteral("volume")] = static_cast<double>(obs_source_get_volume(src));
            a[QStringLiteral("active")] = obs_source_active(src);
            c->arr->append(a);
            return true;
        },
        &ctx);

    out[QStringLiteral("audioSources")] = audioArr;
    out[QStringLiteral("obsLayer")] = buildObsLayerStatusJson();
    out[QStringLiteral("serverNowMs")] = QDateTime::currentMSecsSinceEpoch();
    return out;
}

bool OverlayServer::switchObsScene(const QString &sceneName)
{
    if (sceneName.trimmed().isEmpty()) return false;
    obs_source_t *src = obs_get_source_by_name(sceneName.toUtf8().constData());
    if (!src) return false;
    if (!obs_source_is_scene(src)) {
        obs_source_release(src);
        return false;
    }
    obs_frontend_set_current_scene(src);
    obs_source_release(src);
    broadcastObsSse();
    return true;
}

bool OverlayServer::setObsAudioMute(const QString &sourceName, bool toggle, bool muted)
{
    if (sourceName.trimmed().isEmpty()) return false;
    obs_source_t *src = obs_get_source_by_name(sourceName.toUtf8().constData());
    if (!src) return false;
    const bool targetMuted = toggle ? !obs_source_muted(src) : muted;
    obs_source_set_muted(src, targetMuted);
    obs_source_release(src);
    broadcastObsSse();
    return true;
}

bool OverlayServer::setObsAudioVolume(const QString &sourceName, double mul)
{
    if (sourceName.trimmed().isEmpty()) return false;
    obs_source_t *src = obs_get_source_by_name(sourceName.toUtf8().constData());
    if (!src) return false;
    obs_source_set_volume(src, static_cast<float>(qBound(0.0, mul, 1.5)));
    obs_source_release(src);
    broadcastObsSse();
    return true;
}

bool OverlayServer::triggerObsAction(const QString &action)
{
    const QString a = action.trimmed().toLower();
    if (a == QStringLiteral("stream_start")) {
        if (!obs_frontend_streaming_active()) obs_frontend_streaming_start();
    } else if (a == QStringLiteral("stream_stop")) {
        if (obs_frontend_streaming_active()) obs_frontend_streaming_stop();
    } else if (a == QStringLiteral("record_start")) {
        if (!obs_frontend_recording_active()) obs_frontend_recording_start();
    } else if (a == QStringLiteral("record_stop")) {
        if (obs_frontend_recording_active()) obs_frontend_recording_stop();
    } else if (a == QStringLiteral("record_toggle")) {
        if (obs_frontend_recording_active()) obs_frontend_recording_stop();
        else obs_frontend_recording_start();
    } else if (a == QStringLiteral("replay_save")) {
        if (obs_frontend_replay_buffer_active()) {
            obs_frontend_replay_buffer_save();
        } else {
            obs_frontend_replay_buffer_start();
        }
    } else {
        return false;
    }
    broadcastObsSse();
    return true;
}

void OverlayServer::loadLiveMessagesFromDisk()
{
    QJsonObject loaded;
    if (jvera::core::readJsonWithBackupFallback(liveMessagesPath_, loaded) &&
        loaded.value(QStringLiteral("messages")).isArray()) {
        liveMessages_ = loaded;
        return;
    }
    liveMessages_ = QJsonObject{
        {QStringLiteral("messages"), QJsonArray{
            QJsonObject{
                {QStringLiteral("id"), QStringLiteral("msg-welcome")},
                {QStringLiteral("author"), QStringLiteral("Familia González")},
                {QStringLiteral("platform"), QStringLiteral("YouTube")},
                {QStringLiteral("category"), QStringLiteral("Saludo")},
                {QStringLiteral("text"), QStringLiteral("¡Bendiciones desde Madrid! Conectados en familia para el culto.")}
            },
            QJsonObject{
                {QStringLiteral("id"), QStringLiteral("msg-prayer")},
                {QStringLiteral("author"), QStringLiteral("Hna. María López")},
                {QStringLiteral("platform"), QStringLiteral("Facebook")},
                {QStringLiteral("category"), QStringLiteral("Oración")},
                {QStringLiteral("text"), QStringLiteral("Pido oración por la salud y pronta recuperación de mi padre.")}
            }
        }}
    };
    saveLiveMessages();
}

void OverlayServer::saveLiveMessages() const
{
    atomicWriteJson(liveMessagesPath_, liveMessages_, true);
}

void OverlayServer::setLiveMessagesState(const QJsonObject &obj)
{
    if (!obj.value(QStringLiteral("messages")).isArray()) return;
    liveMessages_ = obj;
    saveLiveMessages();
    broadcastStateSse();
    if (!sseClients_.isEmpty()) {
        const QByteArray msgEvt = "event: messages\ndata: " + QJsonDocument(liveMessages_).toJson(QJsonDocument::Compact) + "\n\n";
        const auto clientsCopy = sseClients_;
        for (QTcpSocket *s : clientsCopy) {
            if (s && s->state() == QAbstractSocket::ConnectedState) {
                s->write(msgEvt);
                s->flush();
            }
        }
    }
}

bool OverlayServer::projectLiveMessage(const QJsonObject &msgObj)
{
    const QString author = msgObj.value(QStringLiteral("author")).toString(QStringLiteral("Audiencia")).trimmed();
    const QString platform = msgObj.value(QStringLiteral("platform")).toString(QStringLiteral("En Vivo")).trimmed();
    const QString category = msgObj.value(QStringLiteral("category")).toString(QStringLiteral("Saludo")).trimmed();
    const QString text = msgObj.value(QStringLiteral("text")).toString().trimmed();
    if (text.isEmpty()) return false;

    QJsonArray items = state_.value(QStringLiteral("items")).toArray();
    const QString kMsgSlotId = QStringLiteral("jv-live-message-slot");
    int msgIdx = -1;
    int templateLtIdx = -1;
    for (int i = 0; i < items.size(); ++i) {
        const QJsonObject obj = items[i].toObject();
        if (obj.value(QStringLiteral("id")).toString() == kMsgSlotId) {
            msgIdx = i;
            break;
        }
        if (templateLtIdx < 0 && obj.value(QStringLiteral("service")).toString() == QStringLiteral("lower_third")) {
            templateLtIdx = i;
        }
    }

    // Usar un slot dedicado para Mensajes/Oración y NUNCA sobrescribir el Lower Third del Predicador
    QJsonObject it;
    if (msgIdx >= 0) {
        it = items[msgIdx].toObject();
    } else if (templateLtIdx >= 0) {
        it = items[templateLtIdx].toObject();
        it[QStringLiteral("id")] = kMsgSlotId;
        it[QStringLiteral("locked")] = false;
    } else {
        return false;
    }

    QJsonObject content = it.value(QStringLiteral("content")).toObject();
    content[QStringLiteral("kicker")] = QStringLiteral("💬 %1 • %2").arg(category.toUpper(), platform);
    content[QStringLiteral("title")] = author;
    content[QStringLiteral("subtitle")] = text;
    it[QStringLiteral("content")] = content;
    it[QStringLiteral("name")] = QStringLiteral("💬 Mensaje — %1").arg(author);
    it[QStringLiteral("visible")] = true;
    if (msgIdx >= 0) items[msgIdx] = it;
    else items.append(it);

    applyExclusiveChannelRules(items, kMsgSlotId);
    QJsonObject nextState = state_;
    nextState[QStringLiteral("items")] = items;
    setState(nextState, true, true);
    return true;
}

bool OverlayServer::start()
{
    stop();

    const QHostAddress bindAddr = allowLan_ ? QHostAddress::AnyIPv4 : QHostAddress::LocalHost;
    for (quint16 p = preferredPort_; p < preferredPort_ + 20; ++p) {
        if (server_.listen(bindAddr, p)) {
            keepAliveTimer_.start();
            logInfo(std::string("Servidor local offline activo en ") +
                    (allowLan_ ? "LAN (con PIN)" : "127.0.0.1 (solo local)") +
                    " puerto " + std::to_string(p));
            emit serverStatusChanged();
            return true;
        }
    }

    logError("No se pudo abrir ningun puerto local para JVERA Overlays Studio.");
    emit serverStatusChanged();
    return false;
}

void OverlayServer::stop()
{
    keepAliveTimer_.stop();
    clearAllAutoHideTimers();

    // Copiar y vaciar contenedores ANTES de desconectar para impedir invalidación de iteradores (UB/crash)
    const auto sseCopy = std::exchange(sseClients_, {});
    for (QTcpSocket *s : sseCopy) {
        if (!s) continue;
        s->disconnect(this);
        s->abort();
        s->deleteLater();
    }

    const auto pending = readBuffers_.keys();
    readBuffers_.clear();
    socketActivityMs_.clear();
    socketCreatedMs_.clear();
    for (QTcpSocket *s : pending) {
        if (!s) continue;
        s->disconnect(this);
        s->abort();
        s->deleteLater();
    }

    if (server_.isListening()) {
        server_.close();
    }
    if (!destroying_) {
        emit clientCountChanged(0);
        emit serverStatusChanged();
    }
}

QString OverlayServer::lanIpAddress() const
{
    return jvera::core::preferredLanIpv4();
}

QString OverlayServer::stageUrl() const
{
    return QStringLiteral("http://127.0.0.1:%1/stage").arg(port() ? port() : preferredPort_);
}

QString OverlayServer::deckLocalUrl() const
{
    return QStringLiteral("http://127.0.0.1:%1/deck").arg(port() ? port() : preferredPort_);
}

QString OverlayServer::deckLanAuthenticatedUrl() const
{
    return QStringLiteral("http://%1:%2/deck?pin=%3")
        .arg(lanIpAddress())
        .arg(port() ? port() : preferredPort_)
        .arg(accessPin_);
}

QString OverlayServer::studioLocalUrl() const
{
    return QStringLiteral("http://127.0.0.1:%1/studio").arg(port() ? port() : preferredPort_);
}

QString OverlayServer::studioLanUrl() const
{
    return QStringLiteral("http://%1:%2/studio").arg(lanIpAddress()).arg(port() ? port() : preferredPort_);
}

QString OverlayServer::studioLanAuthenticatedUrl() const
{
    return QStringLiteral("http://%1:%2/studio?pin=%3")
        .arg(lanIpAddress())
        .arg(port() ? port() : preferredPort_)
        .arg(accessPin_);
}

QList<QuickOverlayItem> OverlayServer::quickItems() const
{
    QList<QuickOverlayItem> list;
    const QJsonArray items = state_.value(QStringLiteral("items")).toArray();
    for (const auto &val : items) {
        const QJsonObject obj = val.toObject();
        QuickOverlayItem q;
        q.id = obj.value(QStringLiteral("id")).toString();
        q.name = obj.value(QStringLiteral("name")).toString();
        q.service = obj.value(QStringLiteral("service")).toString();
        q.visible = obj.value(QStringLiteral("visible")).toBool(false);
        list.append(q);
    }
    return list;
}

void OverlayServer::applyExclusiveChannelRules(QJsonArray &items, const QString &justActivatedId)
{
    const QJsonObject settings = state_.value(QStringLiteral("settings")).toObject();
    const bool exclSame = settings.value(QStringLiteral("exclusiveByService")).toBool(true);
    const bool exclCross = settings.value(QStringLiteral("exclusiveCrossService")).toBool(true);
    if (!exclSame && !exclCross)
        return;

    QString activatedService;
    for (const auto &v : items) {
        const QJsonObject obj = v.toObject();
        if (obj.value(QStringLiteral("id")).toString() == justActivatedId) {
            activatedService = obj.value(QStringLiteral("service")).toString();
            break;
        }
    }

    auto isLowerFocusLayer = [](const QString &svc) {
        return svc == QStringLiteral("lower_third") || svc == QStringLiteral("scripture");
    };

    const bool isExclusiveSame = (activatedService == QStringLiteral("lower_third") ||
                                  activatedService == QStringLiteral("scripture") ||
                                  activatedService == QStringLiteral("ticker") ||
                                  activatedService == QStringLiteral("countdown"));

    for (int i = 0; i < items.size(); ++i) {
        QJsonObject obj = items[i].toObject();
        const QString id = obj.value(QStringLiteral("id")).toString();
        const QString svc = obj.value(QStringLiteral("service")).toString();
        if (id == justActivatedId || !obj.value(QStringLiteral("visible")).toBool(false))
            continue;
        const bool sameConflict = exclSame && isExclusiveSame && (svc == activatedService);
        const bool crossConflict = exclCross && isLowerFocusLayer(activatedService) && isLowerFocusLayer(svc);
        if (sameConflict || crossConflict) {
            obj[QStringLiteral("visible")] = false;
            items[i] = obj;
        }
    }
}

void OverlayServer::clearAllAutoHideTimers()
{
    for (QTimer *t : std::as_const(autoHideTimers_)) {
        t->stop();
        t->deleteLater();
    }
    autoHideTimers_.clear();
    autoHideContentHashes_.clear();
    autoHideDurations_.clear();

    for (QTimer *t : std::as_const(countdownFinishTimers_)) {
        t->stop();
        t->deleteLater();
    }
    countdownFinishTimers_.clear();
}

qint64 OverlayServer::computeCountdownRemainingMs(const QJsonObject &c, qint64 nowMs)
{
    const QString mode = c.value(QStringLiteral("countdownMode")).toString(QStringLiteral("duration"));
    if (mode == QStringLiteral("targetTime")) {
        const QString hhmm = c.value(QStringLiteral("targetTimeHHMM")).toString().trimmed();
        const QStringList parts = hhmm.split(QLatin1Char(':'));
        if (parts.size() >= 2) {
            bool okH = false, okM = false;
            const int hh = parts[0].toInt(&okH);
            const int mm = parts[1].toInt(&okM);
            if (okH && okM && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
                const QDateTime nowDt = QDateTime::fromMSecsSinceEpoch(nowMs);
                QDateTime targetDt(nowDt.date(), QTime(hh, mm, 0));
                if (targetDt.toMSecsSinceEpoch() <= nowMs && (nowMs - targetDt.toMSecsSinceEpoch()) > 6LL * 3600 * 1000) {
                    targetDt = targetDt.addDays(1);
                }
                if (targetDt.toMSecsSinceEpoch() <= nowMs) {
                    return 0;
                }
                return targetDt.toMSecsSinceEpoch() - nowMs;
            }
        }
    }
    const qint64 durSec = qMax<qint64>(1, c.value(QStringLiteral("durationSec")).toInteger(300));
    if (c.value(QStringLiteral("running")).toBool(false)) {
        const qint64 targetMs = c.value(QStringLiteral("targetEpochMs")).toInteger(0);
        if (targetMs > 0) {
            return qMax<qint64>(0, targetMs - nowMs);
        }
    }
    if (c.contains(QStringLiteral("pausedRemainingSec"))) {
        return qMax<qint64>(0, c.value(QStringLiteral("pausedRemainingSec")).toInteger(durSec)) * 1000;
    }
    return durSec * 1000;
}

void OverlayServer::syncAutoHideTimers()
{
    // Temporizadores autoritativos en el servidor C++ (se reinician si cambia el versiculo/contenido o autoHideSec)
    const QJsonArray items = state_.value(QStringLiteral("items")).toArray();
    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
    QSet<QString> activeTimedIds;
    QSet<QString> activeCountdownFinishIds;

    for (const auto &v : items) {
        const QJsonObject obj = v.toObject();
        const QString id = obj.value(QStringLiteral("id")).toString();
        const QString svc = obj.value(QStringLiteral("service")).toString();
        const bool visible = obj.value(QStringLiteral("visible")).toBool(false);
        const int autoSec = obj.value(QStringLiteral("animation")).toObject().value(QStringLiteral("autoHideSec")).toInt(0);
        const QJsonObject contentObj = obj.value(QStringLiteral("content")).toObject();

        if (visible && autoSec > 0) {
            activeTimedIds.insert(id);
            const QByteArray contentSig = QJsonDocument(contentObj).toJson(QJsonDocument::Compact);
            const bool needRestart = !autoHideTimers_.contains(id) ||
                                     autoHideContentHashes_.value(id) != contentSig ||
                                     autoHideDurations_.value(id) != autoSec;
            if (needRestart) {
                if (QTimer *old = autoHideTimers_.take(id)) {
                    old->stop();
                    old->deleteLater();
                }
                auto *timer = new QTimer(this);
                timer->setSingleShot(true);
                timer->setInterval(autoSec * 1000);
                connect(timer, &QTimer::timeout, this, [this, id]() {
                    setItemVisibility(id, false);
                });
                autoHideTimers_.insert(id, timer);
                autoHideContentHashes_.insert(id, contentSig);
                autoHideDurations_.insert(id, autoSec);
                timer->start();
            }
        }

        // Auto-ocultar cuenta regresiva X segundos despues de llegar a 00:00
        if (visible && svc == QStringLiteral("countdown")) {
            const int hideAfter = contentObj.value(QStringLiteral("autoHideAfterFinishSec")).toInt(0);
            const QString mode = contentObj.value(QStringLiteral("countdownMode")).toString(QStringLiteral("duration"));
            const bool activeClock = (mode == QStringLiteral("targetTime")) || contentObj.value(QStringLiteral("running")).toBool(false);
            if (hideAfter > 0 && activeClock) {
                const qint64 remMs = computeCountdownRemainingMs(contentObj, nowMs);
                const qint64 waitMs = qBound<qint64>(500, remMs + static_cast<qint64>(hideAfter) * 1000, 12LL * 3600 * 1000);
                activeCountdownFinishIds.insert(id);
                // No reiniciar el timer si ya está corriendo esperando los últimos segundos tras llegar a 00:00
                const bool alreadyCountingZero = (remMs == 0 && countdownFinishTimers_.contains(id));
                if (!alreadyCountingZero) {
                    if (QTimer *old = countdownFinishTimers_.take(id)) {
                        old->stop();
                        old->deleteLater();
                    }
                    auto *t = new QTimer(this);
                    t->setSingleShot(true);
                    t->setInterval(static_cast<int>(waitMs));
                    connect(t, &QTimer::timeout, this, [this, id]() {
                        setItemVisibility(id, false);
                    });
                    countdownFinishTimers_.insert(id, t);
                    t->start();
                }
            }
        }
    }

    const auto existingKeys = autoHideTimers_.keys();
    for (const QString &id : existingKeys) {
        if (!activeTimedIds.contains(id)) {
            QTimer *t = autoHideTimers_.take(id);
            t->stop();
            t->deleteLater();
            autoHideContentHashes_.remove(id);
            autoHideDurations_.remove(id);
        }
    }

    const auto cdKeys = countdownFinishTimers_.keys();
    for (const QString &id : cdKeys) {
        if (!activeCountdownFinishIds.contains(id)) {
            QTimer *t = countdownFinishTimers_.take(id);
            t->stop();
            t->deleteLater();
        }
    }
}

bool OverlayServer::controlCountdown(const QString &itemId, const QString &action)
{
    QJsonObject copy = state_;
    QJsonArray items = copy.value(QStringLiteral("items")).toArray();
    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();

    for (int i = 0; i < items.size(); ++i) {
        QJsonObject obj = items[i].toObject();
        if (obj.value(QStringLiteral("id")).toString() != itemId ||
            obj.value(QStringLiteral("service")).toString() != QStringLiteral("countdown")) {
            continue;
        }
        QJsonObject c = obj.value(QStringLiteral("content")).toObject();
        const qint64 durSec = qMax<qint64>(1, c.value(QStringLiteral("durationSec")).toInteger(300));
        const qint64 remSec = (computeCountdownRemainingMs(c, nowMs) + 999) / 1000;

        if (action == QStringLiteral("start")) {
            const qint64 startFrom = remSec > 0 ? remSec : durSec;
            c[QStringLiteral("countdownMode")] = QStringLiteral("duration");
            c[QStringLiteral("running")] = true;
            c[QStringLiteral("targetEpochMs")] = nowMs + startFrom * 1000;
            c[QStringLiteral("pausedRemainingSec")] = startFrom;
        } else if (action == QStringLiteral("pause")) {
            c[QStringLiteral("running")] = false;
            c[QStringLiteral("targetEpochMs")] = 0;
            c[QStringLiteral("pausedRemainingSec")] = remSec;
        } else if (action == QStringLiteral("reset")) {
            c[QStringLiteral("running")] = false;
            c[QStringLiteral("targetEpochMs")] = 0;
            c[QStringLiteral("pausedRemainingSec")] = durSec;
        } else if (action == QStringLiteral("plus60") || action == QStringLiteral("minus60")) {
            const qint64 nextSec = qMax<qint64>(0, remSec + (action == QStringLiteral("plus60") ? 60 : -60));
            c[QStringLiteral("pausedRemainingSec")] = nextSec;
            if (c.value(QStringLiteral("running")).toBool(false)) {
                c[QStringLiteral("targetEpochMs")] = nowMs + nextSec * 1000;
            }
        } else {
            return false;
        }

        obj[QStringLiteral("content")] = c;
        items[i] = obj;
        copy[QStringLiteral("items")] = items;
        setState(copy, true, true);
        return true;
    }
    return false;
}

void OverlayServer::onObsStreamingStateChanged(bool streaming)
{
    obsStreaming_ = streaming;
    QJsonObject copy = state_;
    QJsonArray items = copy.value(QStringLiteral("items")).toArray();
    bool changed = false;

    for (int i = 0; i < items.size(); ++i) {
        QJsonObject obj = items[i].toObject();
        if (obj.value(QStringLiteral("service")).toString() == QStringLiteral("bug")) {
            const QJsonObject c = obj.value(QStringLiteral("content")).toObject();
            if (c.value(QStringLiteral("autoShowWithObsStream")).toBool(false)) {
                if (obj.value(QStringLiteral("visible")).toBool(false) != streaming) {
                    obj[QStringLiteral("visible")] = streaming;
                    items[i] = obj;
                    changed = true;
                }
            }
        }
    }

    if (changed) {
        copy[QStringLiteral("items")] = items;
        setState(copy, true, true);
    } else {
        broadcastStateSse();
        emit stateUpdated();
    }
}

QJsonObject OverlayServer::buildStatePayload() const
{
    QJsonObject payload = state_;
    payload[QStringLiteral("assets")] = listLocalAssets();
    payload[QStringLiteral("biblesInfo")] = buildBiblesPayload();
    payload[QStringLiteral("updateInfo")] = updateInfo_;
    payload[QStringLiteral("serverNowMs")] = QDateTime::currentMSecsSinceEpoch();
    payload[QStringLiteral("obsStreaming")] = obsStreaming_;
    return payload;
}

bool OverlayServer::setState(const QJsonObject &newState, bool persist, bool broadcast)
{
    const int revision = state_.value(QStringLiteral("revision")).toInt();
    // Detectar si algun item paso de oculto a visible para aplicar exclusividad de canal
    QSet<QString> previouslyVisible;
    for (const auto &v : state_.value(QStringLiteral("items")).toArray()) {
        const QJsonObject o = v.toObject();
        if (o.value(QStringLiteral("visible")).toBool(false)) {
            previouslyVisible.insert(o.value(QStringLiteral("id")).toString());
        }
    }

    state_ = newState;
    QJsonArray items = state_.value(QStringLiteral("items")).toArray();
    QStringList newlyVisibleIds;
    for (const auto &v : items) {
        const QJsonObject o = v.toObject();
        const QString id = o.value(QStringLiteral("id")).toString();
        if (o.value(QStringLiteral("visible")).toBool(false) && !previouslyVisible.contains(id)) {
            newlyVisibleIds.append(id);
        }
    }
    for (const QString &id : newlyVisibleIds) {
        applyExclusiveChannelRules(items, id);
    }
    state_[QStringLiteral("items")] = items;
    state_[QStringLiteral("revision")] = revision + 1;
    state_[QStringLiteral("updatedAtMs")] = QDateTime::currentMSecsSinceEpoch();

    syncAutoHideTimers();

    const bool saved = !persist || saveStateToDisk();
    if (broadcast) {
        broadcastStateSse();
    }
    emit stateUpdated();
    return saved;
}

void OverlayServer::setItemVisibility(const QString &itemId, bool visible)
{
    QJsonObject copy = state_;
    QJsonArray items = copy.value(QStringLiteral("items")).toArray();
    bool changed = false;

    for (int i = 0; i < items.size(); ++i) {
        QJsonObject obj = items[i].toObject();
        if (obj.value(QStringLiteral("id")).toString() == itemId) {
            if (obj.value(QStringLiteral("visible")).toBool(false) != visible) {
                obj[QStringLiteral("visible")] = visible;
                items[i] = obj;
                changed = true;
            }
            break;
        }
    }

    if (changed) {
        if (visible) {
            applyExclusiveChannelRules(items, itemId);
        }
        copy[QStringLiteral("items")] = items;
        setState(copy, true, true);
    }
}

void OverlayServer::toggleItemVisibility(const QString &itemId)
{
    const QJsonArray items = state_.value(QStringLiteral("items")).toArray();
    for (const auto &v : items) {
        const QJsonObject obj = v.toObject();
        if (obj.value(QStringLiteral("id")).toString() == itemId) {
            setItemVisibility(itemId, !obj.value(QStringLiteral("visible")).toBool(false));
            return;
        }
    }
}

void OverlayServer::toggleSlotIndex(int zeroBasedIndex)
{
    const QJsonArray items = state_.value(QStringLiteral("items")).toArray();
    if (zeroBasedIndex < 0 || zeroBasedIndex >= items.size())
        return;
    const QString id = items[zeroBasedIndex].toObject().value(QStringLiteral("id")).toString();
    if (!id.isEmpty()) {
        toggleItemVisibility(id);
    }
}

bool OverlayServer::hideAllItems()
{
    clearAllAutoHideTimers();
    QJsonObject copy = state_;
    QJsonArray items = copy.value(QStringLiteral("items")).toArray();
    for (int i = 0; i < items.size(); ++i) {
        QJsonObject obj = items[i].toObject();
        obj[QStringLiteral("visible")] = false;
        items[i] = obj;
    }
    copy[QStringLiteral("items")] = items;
    return setState(copy, true, true);
}

bool OverlayServer::isPeerLoopback(const QTcpSocket *socket) const
{
    if (!socket)
        return false;
    const QHostAddress addr = socket->peerAddress();
    return addr.isLoopback() || addr == QHostAddress::LocalHost || addr == QHostAddress::LocalHostIPv6 ||
           addr.toString() == QStringLiteral("::ffff:127.0.0.1");
}

QString OverlayServer::extractQueryParam(const QString &query, const QString &key) const
{
    const QUrlQuery q(query);
    return q.queryItemValue(key, QUrl::FullyDecoded).trimmed();
}

bool OverlayServer::isRequestAuthorized(const QTcpSocket *socket, const HttpRequest &req, bool *wasRateLimited)
{
    if (wasRateLimited) *wasRateLimited = false;
    if (isPeerLoopback(socket)) {
        return true;
    }
    if (!allowLan_) {
        return false;
    }
    const QString cookieTok = jvera::core::SessionTokenStore::extractCookieValue(
        req.headers.value(QStringLiteral("cookie")), QStringLiteral("jvera_ov_sess"));
    if (!cookieTok.isEmpty() && sessionStore_.validate(cookieTok)) {
        return true;
    }
    const QString peerIp = socket->peerAddress().toString();
    if (pinLimiter_.isBlocked(peerIp)) {
        if (wasRateLimited) *wasRateLimited = true;
        return false;
    }
    const QString headerPin = req.headers.value(QStringLiteral("x-jvera-pin")).trimmed();
    const QString queryPin = extractQueryParam(req.query, QStringLiteral("pin"));
    const QString candidate = headerPin.isEmpty() ? queryPin : headerPin;
    if (jvera::core::constantTimeEquals(candidate, accessPin_)) {
        pinLimiter_.recordSuccess(peerIp);
        return true;
    }
    if (!candidate.isEmpty()) {
        pinLimiter_.recordFailure(peerIp);
    }
    return false;
}

bool OverlayServer::isCrossSiteBrowserMutation(const HttpRequest &req) const
{
    const QString fetchSite = req.headers.value(QStringLiteral("sec-fetch-site")).trimmed().toLower();
    if (fetchSite == QStringLiteral("cross-site")) {
        return true;
    }
    const QString origin = req.headers.value(QStringLiteral("origin")).trimmed();
    if (!origin.isEmpty() && !jvera::core::isAllowedOriginHeader(origin, allowLan_)) {
        return true;
    }
    return false;
}

void OverlayServer::onNewConnection()
{
    while (QTcpSocket *socket = server_.nextPendingConnection()) {
        if (readBuffers_.size() >= jvera::core::kMaxConcurrentHttpSockets) {
            socket->abort();
            socket->deleteLater();
            continue;
        }
        const qint64 now = QDateTime::currentMSecsSinceEpoch();
        readBuffers_.insert(socket, QByteArray());
        socketActivityMs_.insert(socket, now);
        socketCreatedMs_.insert(socket, now);
        connect(socket, &QTcpSocket::readyRead, this, &OverlayServer::onSocketReadyRead);
        connect(socket, &QTcpSocket::disconnected, this, &OverlayServer::onSocketDisconnected);
    }
}

void OverlayServer::onSocketDisconnected()
{
    auto *socket = qobject_cast<QTcpSocket *>(sender());
    if (!socket)
        return;

    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    socketCreatedMs_.remove(socket);
    if (sseClients_.removeOne(socket)) {
        emit clientCountChanged(sseClients_.size());
    }
    socket->deleteLater();
}

void OverlayServer::onSocketReadyRead()
{
    auto *socket = qobject_cast<QTcpSocket *>(sender());
    if (!socket || !readBuffers_.contains(socket))
        return;

    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
    socketActivityMs_.insert(socket, nowMs);
    QByteArray &buf = readBuffers_[socket];
    const qint64 maxTotal = kMaxRequestBytes + jvera::core::kMaxHttpHeaderBytes;
    const qint64 remainingAllowance = (maxTotal + 1) - buf.size();
    if (remainingAllowance > 0) {
        buf.append(socket->read(remainingAllowance));
    }

    if (buf.size() > maxTotal) {
        sendResponse(socket, 413, "Payload Too Large", "text/plain", "Archivo demasiado grande (max 24 MB).");
        return;
    }

    const int headerEnd = buf.indexOf("\r\n\r\n");
    if (headerEnd < 0) {
        if (buf.size() > jvera::core::kMaxHttpHeaderBytes) {
            sendResponse(socket, 431, "Request Header Fields Too Large", "text/plain", "Cabeceras HTTP demasiado grandes (máx. 16 KB).");
        } else if (nowMs - socketCreatedMs_.value(socket, nowMs) > jvera::core::kHttpHeaderDeadlineMs) {
            sendResponse(socket, 408, "Request Timeout", "text/plain", "Tiempo de espera agotado en cabeceras HTTP.");
        }
        return;
    }
    if (headerEnd > jvera::core::kMaxHttpHeaderBytes) {
        sendResponse(socket, 431, "Request Header Fields Too Large", "text/plain", "Cabeceras HTTP demasiado grandes.");
        return;
    }

    const QByteArray headerPart = buf.left(headerEnd);
    const QList<QByteArray> lines = headerPart.split('\n');
    if (lines.isEmpty())
        return;

    const QList<QByteArray> reqLine = lines.first().trimmed().split(' ');
    if (reqLine.size() < 2) {
        sendResponse(socket, 400, "Bad Request", "text/plain", "Bad Request");
        return;
    }

    HttpRequest req;
    req.method = QString::fromLatin1(reqLine[0]).toUpper();
    const QString rawTarget = QString::fromUtf8(reqLine[1]);
    if (rawTarget.contains(QStringLiteral("%00"), Qt::CaseInsensitive) || rawTarget.contains(QChar(0))) {
        sendResponse(socket, 400, "Bad Request", "text/plain", "Ruta invalida.");
        return;
    }
    const int qIdx = rawTarget.indexOf(QLatin1Char('?'));
    if (qIdx >= 0) {
        req.path = QUrl::fromPercentEncoding(rawTarget.left(qIdx).toUtf8());
        req.query = rawTarget.mid(qIdx + 1);
    } else {
        req.path = QUrl::fromPercentEncoding(rawTarget.toUtf8());
    }
    if (req.path.contains(QChar(0))) {
        sendResponse(socket, 400, "Bad Request", "text/plain", "Ruta invalida.");
        return;
    }

    qint64 contentLength = 0;
    bool sawContentLength = false;
    for (int i = 1; i < lines.size(); ++i) {
        const QByteArray line = lines[i].trimmed();
        const int colon = line.indexOf(':');
        if (colon > 0) {
            const QString k = QString::fromLatin1(line.left(colon)).trimmed().toLower();
            const QString v = QString::fromUtf8(line.mid(colon + 1)).trimmed();
            if (k == QStringLiteral("transfer-encoding")) {
                sendResponse(socket, 501, "Not Implemented", "text/plain", "Transfer-Encoding no soportado.");
                return;
            }
            if (k == QStringLiteral("content-length")) {
                if (sawContentLength) {
                    sendResponse(socket, 400, "Bad Request", "text/plain", "Cabecera Content-Length duplicada.");
                    return;
                }
                sawContentLength = true;
                bool ok = false;
                contentLength = v.toLongLong(&ok);
                if (!ok || contentLength < 0 || contentLength > kMaxRequestBytes) {
                    sendResponse(socket, 400, "Bad Request", "text/plain", "Content-Length invalido.");
                    return;
                }
            }
            req.headers.insert(k, v);
        }
    }

    // Protección anti-DNS-Rebinding en TODA petición (GET y POST)
    if (!jvera::core::isAllowedHostHeader(req.headers.value(QStringLiteral("host")), allowLan_)) {
        sendResponse(socket, 403, "Forbidden", "text/plain", "Cabecera Host no permitida (proteccion anti-DNS-Rebinding).");
        return;
    }

    // Pre-validación de autenticación ANTES de acumular cuerpos multi-MB en RAM (anti-OOM DoS)
    if (contentLength > 64 * 1024 && req.path != QStringLiteral("/api/auth/login")) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            sendJson(socket, rateLimited ? 429 : 401, QJsonDocument(QJsonObject{
                {QStringLiteral("error"), rateLimited ? QStringLiteral("Demasiados intentos de PIN. Espera 60 segundos.") : QStringLiteral("PIN requerido.")},
                {QStringLiteral("authRequired"), true}
            }));
            return;
        }
    }

    const qint64 bodyStart = headerEnd + 4;
    if (buf.size() < bodyStart + contentLength) {
        if (nowMs - socketCreatedMs_.value(socket, nowMs) > jvera::core::kHttpBodyDeadlineMs) {
            sendResponse(socket, 408, "Request Timeout", "text/plain", "Tiempo de espera agotado recibiendo cuerpo.");
        }
        return;
    }

    req.body = buf.mid(static_cast<int>(bodyStart), static_cast<int>(contentLength));
    buf.remove(0, static_cast<int>(bodyStart + contentLength));

    handleHttpRequest(socket, req);
}

void OverlayServer::handleHttpRequest(QTcpSocket *socket, const HttpRequest &req)
{
    if (req.method == QStringLiteral("OPTIONS")) {
        sendResponse(socket, 204, "No Content", "text/plain", QByteArray());
        return;
    }

    // Rutas publicas (HTML/CSS/JS estaticos del Studio — la API exige PIN en LAN)
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/")) {
        sendResponse(socket, 302, "Found", "text/plain", "Redirecting...", {{"Location", "/studio"}});
        return;
    }
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/studio")) {
        serveFile(socket, webRootDir_ + QStringLiteral("/studio.html"), webRootDir_);
        return;
    }
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/deck")) {
        serveFile(socket, webRootDir_ + QStringLiteral("/deck.html"), webRootDir_);
        return;
    }
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/stage")) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            sendResponse(socket, rateLimited ? 429 : 401, rateLimited ? "Too Many Requests" : "Unauthorized", "text/plain",
                         rateLimited ? "Demasiados intentos de PIN. Espera 60 segundos." : "PIN requerido.");
            return;
        }
        serveFile(socket, webRootDir_ + QStringLiteral("/stage.html"), webRootDir_);
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/auth/login")) {
        if (isCrossSiteBrowserMutation(req)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solicitud cross-site bloqueada.")}}));
            return;
        }
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        HttpRequest checkReq = req;
        const QString bodyPin = obj.value(QStringLiteral("pin")).toString().trimmed();
        if (!bodyPin.isEmpty()) {
            checkReq.headers.insert(QStringLiteral("x-jvera-pin"), bodyPin);
        }
        bool rateLimited = false;
        const bool ok = isRequestAuthorized(socket, checkReq, &rateLimited);
        if (!ok) {
            sendJson(socket, rateLimited ? 429 : 401, QJsonDocument(QJsonObject{
                {QStringLiteral("authorized"), false},
                {QStringLiteral("rateLimited"), rateLimited},
                {QStringLiteral("error"), rateLimited ? QStringLiteral("Demasiados intentos de PIN. Espera 60 segundos.") : QStringLiteral("PIN incorrecto.")}
            }));
            return;
        }
        const QString token = sessionStore_.issueToken();
        const QByteArray payload = QJsonDocument(QJsonObject{
            {QStringLiteral("authorized"), true},
            {QStringLiteral("local"), isPeerLoopback(socket)}
        }).toJson(QJsonDocument::Compact);
        sendResponse(socket, 200, "OK", "application/json; charset=utf-8", payload, {
            {"Set-Cookie", "jvera_ov_sess=" + token.toLatin1() + "; Path=/; HttpOnly; SameSite=Strict"}
        });
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/auth/logout")) {
        if (isCrossSiteBrowserMutation(req)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solicitud cross-site bloqueada.")}}));
            return;
        }
        const QString cookieTok = jvera::core::SessionTokenStore::extractCookieValue(
            req.headers.value(QStringLiteral("cookie")), QStringLiteral("jvera_ov_sess"));
        if (!cookieTok.isEmpty()) {
            sessionStore_.revoke(cookieTok);
        }
        const QByteArray payload = QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("loggedOut"), true}}).toJson(QJsonDocument::Compact);
        sendResponse(socket, 200, "OK", "application/json; charset=utf-8", payload, {
            {"Set-Cookie", "jvera_ov_sess=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"}
        });
        return;
    }

    // Verificacion de PIN para pantalla de acceso en tablet Wi-Fi
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/auth-check")) {
        bool rateLimited = false;
        const bool ok = isRequestAuthorized(socket, req, &rateLimited);
        const QByteArray payload = QJsonDocument(QJsonObject{
            {QStringLiteral("authorized"), ok},
            {QStringLiteral("rateLimited"), rateLimited},
            {QStringLiteral("local"), isPeerLoopback(socket)}
        }).toJson(QJsonDocument::Compact);
        QList<QPair<QByteArray, QByteArray>> hdrs;
        if (!ok && !isPeerLoopback(socket)) {
            hdrs.append(QPair<QByteArray, QByteArray>("Set-Cookie", "jvera_ov_sess=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"));
        }
        sendResponse(socket, ok ? 200 : (rateLimited ? 429 : 401),
                     ok ? "OK" : (rateLimited ? "Too Many Requests" : "Unauthorized"),
                     "application/json; charset=utf-8", payload, hdrs);
        return;
    }

    // Proteger /events y toda la /api/* con PIN en conexiones LAN + anti-CSRF en mutaciones
    if (req.path == QStringLiteral("/events") || req.path.startsWith(QStringLiteral("/api/"))) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            const QByteArray payload = QJsonDocument(QJsonObject{
                {QStringLiteral("error"), rateLimited ? QStringLiteral("Demasiados intentos de PIN. Espera 60 segundos.") : QStringLiteral("PIN de acceso requerido para control por Wi-Fi.")},
                {QStringLiteral("authRequired"), true}
            }).toJson(QJsonDocument::Compact);
            QList<QPair<QByteArray, QByteArray>> hdrs;
            if (!isPeerLoopback(socket)) {
                hdrs.append(QPair<QByteArray, QByteArray>("Set-Cookie", "jvera_ov_sess=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"));
            }
            sendResponse(socket, rateLimited ? 429 : 401,
                         rateLimited ? "Too Many Requests" : "Unauthorized",
                         "application/json; charset=utf-8", payload, hdrs);
            return;
        }
        const bool isMutatingEndpoint =
            req.method == QStringLiteral("POST") ||
            req.method == QStringLiteral("DELETE") ||
            req.path == QStringLiteral("/api/clear") ||
            req.path.startsWith(QStringLiteral("/api/trigger/")) ||
            req.path.startsWith(QStringLiteral("/api/slot/")) ||
            req.path.startsWith(QStringLiteral("/api/countdown/"));
        if (isMutatingEndpoint && isCrossSiteBrowserMutation(req)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{
                {QStringLiteral("error"), QStringLiteral("Solicitud cross-site bloqueada por seguridad CSRF.")}
            }));
            return;
        }
    }

    // SSE stream en tiempo real
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/events")) {
        handleSseUpgrade(socket);
        return;
    }

    // API REST de Estado
    if (req.path == QStringLiteral("/api/state")) {
        if (req.method == QStringLiteral("GET")) {
            sendJson(socket, 200, QJsonDocument(buildStatePayload()));
            return;
        }
        if (req.method == QStringLiteral("POST")) {
            QJsonParseError err{};
            const QJsonDocument doc = QJsonDocument::fromJson(req.body, &err);
            if (err.error != QJsonParseError::NoError || !doc.isObject()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("JSON invalido")}}));
                return;
            }
            QJsonObject nextState = doc.object();
            if (!nextState.value(QStringLiteral("items")).isArray()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("El estado debe incluir un arreglo 'items' valido.")}}));
                return;
            }
            nextState.remove(QStringLiteral("assets"));
            nextState.remove(QStringLiteral("biblesInfo"));
            nextState.remove(QStringLiteral("updateInfo"));
            nextState.remove(QStringLiteral("serverNowMs"));
            nextState.remove(QStringLiteral("obsStreaming"));
            if (nextState.value(QStringLiteral("revision")).toInt(-1) != state_.value(QStringLiteral("revision")).toInt()) {
                sendJson(socket, 409, QJsonDocument(buildStatePayload()));
                return;
            }
            const bool saved = setState(nextState, true, true);
            sendJson(socket, 200, QJsonDocument(QJsonObject{
                {QStringLiteral("ok"), true},
                {QStringLiteral("saved"), saved},
                {QStringLiteral("items"), state_.value(QStringLiteral("items"))},
                {QStringLiteral("revision"), state_.value(QStringLiteral("revision"))},
                {QStringLiteral("serverNowMs"), QDateTime::currentMSecsSinceEpoch()}
            }));
            return;
        }
    }

    // API REST de Control OBS en Vivo para JVERA Control Deck Wi-Fi (/deck) y conexión 1-clic
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/obs/status")) {
        sendJson(socket, 200, QJsonDocument(buildObsStatusPayload()));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/attach")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const bool allScenes = (obj.value(QStringLiteral("scope")).toString() == QStringLiteral("all"));
        sendJson(socket, 200, QJsonDocument(attachOverlaySourceToObs(allScenes)));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/test-pulse")) {
        triggerVisualTestPulse();
        sendJson(socket, 200, QJsonDocument(QJsonObject{
            {QStringLiteral("ok"), true},
            {QStringLiteral("clients"), sseClients_.size()},
            {QStringLiteral("obsLayer"), buildObsLayerStatusJson()}
        }));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/scene")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const bool ok = switchObsScene(obj.value(QStringLiteral("name")).toString());
        sendJson(socket, ok ? 200 : 404, QJsonDocument(QJsonObject{{QStringLiteral("ok"), ok}, {QStringLiteral("obs"), buildObsStatusPayload()}}));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/audio/mute")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const bool hasMuted = obj.contains(QStringLiteral("muted"));
        const bool ok = setObsAudioMute(obj.value(QStringLiteral("name")).toString(), !hasMuted, obj.value(QStringLiteral("muted")).toBool(false));
        sendJson(socket, ok ? 200 : 404, QJsonDocument(QJsonObject{{QStringLiteral("ok"), ok}, {QStringLiteral("obs"), buildObsStatusPayload()}}));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/audio/volume")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const bool ok = setObsAudioVolume(obj.value(QStringLiteral("name")).toString(), obj.value(QStringLiteral("volume")).toDouble(1.0));
        sendJson(socket, ok ? 200 : 404, QJsonDocument(QJsonObject{{QStringLiteral("ok"), ok}, {QStringLiteral("obs"), buildObsStatusPayload()}}));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/action")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const QString action = obj.value(QStringLiteral("action")).toString().trimmed().toLower();
        if (!isPeerLoopback(socket) &&
            (action == QStringLiteral("stream_start") || action == QStringLiteral("stream_stop"))) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{
                {QStringLiteral("ok"), false},
                {QStringLiteral("error"), QStringLiteral("Por seguridad, iniciar o detener la transmisión OBS solo está permitido desde la PC local (127.0.0.1).")}
            }));
            return;
        }
        const bool ok = triggerObsAction(action);
        sendJson(socket, ok ? 200 : 400, QJsonDocument(QJsonObject{{QStringLiteral("ok"), ok}, {QStringLiteral("obs"), buildObsStatusPayload()}}));
        return;
    }

    // API REST de Mensajes / Saludos / Peticiones de Oración en Pantalla
    if (req.path == QStringLiteral("/api/messages")) {
        if (req.method == QStringLiteral("GET")) {
            sendJson(socket, 200, QJsonDocument(liveMessages_));
            return;
        }
        if (req.method == QStringLiteral("POST")) {
            const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
            if (obj.value(QStringLiteral("messages")).isArray()) {
                setLiveMessagesState(obj);
                sendJson(socket, 200, QJsonDocument(liveMessages_));
                return;
            }
            sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Formato de mensajes inválido.")}}));
            return;
        }
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/messages/project")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const bool ok = projectLiveMessage(obj);
        sendJson(socket, ok ? 200 : 400, QJsonDocument(QJsonObject{
            {QStringLiteral("ok"), ok},
            {QStringLiteral("error"), ok ? QString() : QStringLiteral("Crea primero al menos un Tercios Inferiores (Lower Third) en la escaleta para proyectar mensajes.")}
        }));
        return;
    }

    // API Autoritativa de Cuenta Regresiva (sincronizada con el reloj del servidor C++, solo POST anti-CSRF)
    if (req.method == QStringLiteral("POST") &&
        req.path.startsWith(QStringLiteral("/api/countdown/"))) {
        const QStringList parts = req.path.mid(15).split(QLatin1Char('/'), Qt::SkipEmptyParts);
        if (parts.size() >= 2) {
            const bool ok = controlCountdown(parts[0], parts[1].toLower());
            sendJson(socket, ok ? 200 : 404, QJsonDocument(QJsonObject{
                {QStringLiteral("ok"), ok},
                {QStringLiteral("serverNowMs"), QDateTime::currentMSecsSinceEpoch()}
            }));
            return;
        }
    }

    // API REST Dedicada de Biblias (Instalar local, Catalogo abierto 1-clic, Renombrar, Por defecto, Eliminar)
    if (req.path == QStringLiteral("/api/bibles")) {
        if (req.method == QStringLiteral("GET")) {
            sendJson(socket, 200, QJsonDocument(buildBiblesPayload()));
            return;
        }
        if (req.method == QStringLiteral("POST")) {
            QJsonParseError err{};
            const QJsonDocument doc = QJsonDocument::fromJson(req.body, &err);
            if (err.error != QJsonParseError::NoError || !doc.isObject()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("JSON de Biblia invalido")}}));
                return;
            }
            const QJsonObject obj = doc.object();
            const QJsonArray books = obj.value(QStringLiteral("books")).toArray();
            if (books.isEmpty()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("La Biblia no contiene libros validos.")}}));
                return;
            }
            const QString version = obj.value(QStringLiteral("version")).toString().trimmed().left(24);
            const QString title = obj.value(QStringLiteral("title")).toString().trimmed().left(80);
            const QString language = obj.value(QStringLiteral("language")).toString(QStringLiteral("es")).trimmed().left(16);
            const QString license = obj.value(QStringLiteral("license")).toString(QStringLiteral("Instalada localmente")).trimmed().left(160);
            QString slug = sanitizeSlug(obj.value(QStringLiteral("id")).toString().isEmpty() ? version : obj.value(QStringLiteral("id")).toString());
            if (slug == QStringLiteral("rvr1909")) {
                slug = QStringLiteral("rvr1909_custom");
            }
            const QString fileName = slug + QStringLiteral(".json");
            const QString filePath = biblesDir_ + QLatin1Char('/') + fileName;

            int realBookCount = 0;
            int realChapterCount = 0;
            int verseCount = 0;
            for (const auto &bv : books) {
                const QJsonArray chs = bv.toObject().value(QStringLiteral("c")).toArray();
                bool bookHasReal = false;
                for (const auto &cv : chs) {
                    const QJsonArray vs = cv.toArray();
                    bool chapHasReal = false;
                    for (const auto &vv : vs) {
                        if (!vv.toString().trimmed().isEmpty()) {
                            verseCount++;
                            chapHasReal = true;
                            bookHasReal = true;
                        }
                    }
                    if (chapHasReal) realChapterCount++;
                }
                if (bookHasReal) realBookCount++;
            }
            if (verseCount <= 0 || realBookCount <= 0) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("La Biblia no contiene versiculos validos.")}}));
                return;
            }

            QJsonArray idxItems = biblesIndex_.value(QStringLiteral("items")).toArray();
            const bool allowOverwrite = obj.value(QStringLiteral("allowOverwrite")).toBool(false);
            bool alreadyExists = QFile::exists(filePath);
            for (int i = 0; i < idxItems.size(); ++i) {
                if (idxItems[i].toObject().value(QStringLiteral("id")).toString() == slug) {
                    alreadyExists = true;
                    break;
                }
            }
            if (alreadyExists && !allowOverwrite) {
                sendJson(socket, 409, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Ya existe una Biblia con esa sigla. Confirma el reemplazo explícitamente o cambia la abreviatura.")}}));
                return;
            }

            // Respaldar contenido e indice previo para poder revertir si falla la escritura del indice
            QByteArray prevFileBytes;
            bool hadPrevFile = false;
            if (QFile::exists(filePath)) {
                QFile prevF(filePath);
                if (prevF.open(QIODevice::ReadOnly)) {
                    prevFileBytes = prevF.readAll();
                    hadPrevFile = true;
                }
            }
            const QJsonObject prevIndex = biblesIndex_;

            QJsonObject bibleDoc;
            bibleDoc[QStringLiteral("version")] = version.isEmpty() ? slug.toUpper() : version;
            bibleDoc[QStringLiteral("title")] = title.isEmpty() ? bibleDoc[QStringLiteral("version")].toString() : title;
            bibleDoc[QStringLiteral("language")] = language;
            bibleDoc[QStringLiteral("license")] = license;
            bibleDoc[QStringLiteral("books")] = books;

            if (!atomicWriteJson(filePath, bibleDoc, false)) {
                sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo guardar la Biblia en disco. Las Biblias existentes permanecen intactas.")}}));
                return;
            }

            QJsonObject meta;
            meta[QStringLiteral("id")] = slug;
            meta[QStringLiteral("version")] = bibleDoc[QStringLiteral("version")];
            meta[QStringLiteral("title")] = bibleDoc[QStringLiteral("title")];
            meta[QStringLiteral("language")] = language;
            meta[QStringLiteral("license")] = license;
            meta[QStringLiteral("fileName")] = fileName;
            meta[QStringLiteral("bookCount")] = realBookCount;
            meta[QStringLiteral("chapterCount")] = realChapterCount;
            meta[QStringLiteral("verseCount")] = verseCount;
            meta[QStringLiteral("installedAtMs")] = QDateTime::currentMSecsSinceEpoch();

            bool replaced = false;
            for (int i = 0; i < idxItems.size(); ++i) {
                if (idxItems[i].toObject().value(QStringLiteral("id")).toString() == slug) {
                    idxItems[i] = meta;
                    replaced = true;
                    break;
                }
            }
            if (!replaced) {
                idxItems.append(meta);
            }
            biblesIndex_[QStringLiteral("items")] = idxItems;
            if (obj.value(QStringLiteral("setDefault")).toBool(false)) {
                biblesIndex_[QStringLiteral("defaultBibleId")] = slug;
            }
            if (!saveBiblesIndex()) {
                biblesIndex_ = prevIndex;
                if (hadPrevFile) {
                    atomicRestoreRawBytes(filePath, prevFileBytes);
                } else {
                    QFile::remove(filePath);
                }
                sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo actualizar el índice de Biblias en disco. Se restauró el estado anterior sin cambios.")}}));
                return;
            }
            broadcastStateSse();

            QJsonObject resp;
            resp[QStringLiteral("ok")] = true;
            resp[QStringLiteral("id")] = slug;
            resp[QStringLiteral("url")] = QStringLiteral("/bibles/") + fileName;
            resp[QStringLiteral("biblesInfo")] = buildBiblesPayload();
            sendJson(socket, 200, QJsonDocument(resp));
            return;
        }
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/bibles/meta")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const QString id = sanitizeSlug(obj.value(QStringLiteral("id")).toString());
        const QJsonObject prevIndex = biblesIndex_;
        QString modifiedFilePath;
        QByteArray prevDocBytes;
        bool hadModifiedDoc = false;

        if (obj.value(QStringLiteral("setDefault")).toBool(false) && !id.isEmpty()) {
            biblesIndex_[QStringLiteral("defaultBibleId")] = id;
        }
        const QString newVersion = obj.value(QStringLiteral("version")).toString().trimmed().left(24);
        const QString newTitle = obj.value(QStringLiteral("title")).toString().trimmed().left(80);
        if (!newVersion.isEmpty() || !newTitle.isEmpty()) {
            QJsonArray idxItems = biblesIndex_.value(QStringLiteral("items")).toArray();
            for (int i = 0; i < idxItems.size(); ++i) {
                QJsonObject m = idxItems[i].toObject();
                if (m.value(QStringLiteral("id")).toString() == id) {
                    if (!newVersion.isEmpty()) m[QStringLiteral("version")] = newVersion;
                    if (!newTitle.isEmpty()) m[QStringLiteral("title")] = newTitle;
                    idxItems[i] = m;
                    // Actualizar tambien metadata dentro del JSON guardado con respaldo previo
                    const QString fpath = biblesDir_ + QLatin1Char('/') + sanitizeFilename(m.value(QStringLiteral("fileName")).toString());
                    QFile prevDocF(fpath);
                    if (prevDocF.open(QIODevice::ReadOnly)) {
                        prevDocBytes = prevDocF.readAll();
                        prevDocF.close();
                    }
                    QJsonObject bdoc;
                    if (readJsonObjectFromFile(fpath, bdoc)) {
                        bdoc[QStringLiteral("version")] = m[QStringLiteral("version")];
                        bdoc[QStringLiteral("title")] = m[QStringLiteral("title")];
                        if (!atomicWriteJson(fpath, bdoc, false)) {
                            biblesIndex_ = prevIndex;
                            sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo actualizar el archivo de la Biblia en disco. Se conservó el estado anterior.")}}));
                            return;
                        }
                        modifiedFilePath = fpath;
                        hadModifiedDoc = !prevDocBytes.isEmpty();
                    }
                    break;
                }
            }
            biblesIndex_[QStringLiteral("items")] = idxItems;
        }
        if (!saveBiblesIndex()) {
            biblesIndex_ = prevIndex;
            if (hadModifiedDoc && !modifiedFilePath.isEmpty()) {
                atomicRestoreRawBytes(modifiedFilePath, prevDocBytes);
            }
            sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo guardar el índice de Biblias en disco. Se restauró el estado anterior.")}}));
            return;
        }
        broadcastStateSse();
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("biblesInfo"), buildBiblesPayload()}}));
        return;
    }

    if (req.method == QStringLiteral("DELETE") && req.path.startsWith(QStringLiteral("/api/bibles/"))) {
        const QString id = sanitizeSlug(req.path.mid(12));
        if (id == QStringLiteral("rvr1909")) {
            sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("La Biblia base RV1909 no puede eliminarse.")}}));
            return;
        }
        const QJsonObject prevIndex = biblesIndex_;
        QJsonArray idxItems = biblesIndex_.value(QStringLiteral("items")).toArray();
        QJsonArray nextItems;
        QString fileToDelete;
        for (const auto &v : idxItems) {
            const QJsonObject m = v.toObject();
            if (m.value(QStringLiteral("id")).toString() == id) {
                const QString fn = sanitizeFilename(m.value(QStringLiteral("fileName")).toString());
                if (!fn.isEmpty()) fileToDelete = biblesDir_ + QLatin1Char('/') + fn;
            } else {
                nextItems.append(m);
            }
        }
        biblesIndex_[QStringLiteral("items")] = nextItems;
        if (biblesIndex_.value(QStringLiteral("defaultBibleId")).toString() == id) {
            biblesIndex_[QStringLiteral("defaultBibleId")] = QStringLiteral("rvr1909");
        }
        if (!saveBiblesIndex()) {
            biblesIndex_ = prevIndex;
            sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo actualizar el índice de Biblias al desinstalar. Se conservó el estado anterior.")}}));
            return;
        }
        if (!fileToDelete.isEmpty()) {
            QFile::remove(fileToDelete);
        }
        broadcastStateSse();
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("biblesInfo"), buildBiblesPayload()}}));
        return;
    }

    // Descarga segura desde catalogo oficial de Biblias libres (sin SSRF: solo slugs fijos verificados)
    if (req.method == QStringLiteral("GET") && req.path.startsWith(QStringLiteral("/api/bibles/catalog-download/"))) {
        const QString slug = sanitizeSlug(req.path.mid(29));
        handleBibleCatalogDownload(socket, slug);
        return;
    }

    // API idempotente de visibilidad (corrige doble-toggle)
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/visibility")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const QString id = obj.value(QStringLiteral("id")).toString();
        const bool visible = obj.value(QStringLiteral("visible")).toBool(false);
        if (!id.isEmpty()) {
            setItemVisibility(id, visible);
        }
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}}));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/toggle")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        if (obj.value(QStringLiteral("clearAll")).toBool(false)) {
            hideAllItems();
        } else {
            toggleItemVisibility(obj.value(QStringLiteral("id")).toString());
        }
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}}));
        return;
    }

    // Endpoints simples para Stream Deck / Bitfocus Companion (solo POST para prevenir CSRF por GET)
    if (req.method == QStringLiteral("POST") &&
        req.path == QStringLiteral("/api/clear")) {
        const bool saved = hideAllItems();
        sendJson(socket, 200, QJsonDocument(QJsonObject{
            {QStringLiteral("ok"), true}, {QStringLiteral("saved"), saved},
            {QStringLiteral("state"), buildStatePayload()}
        }));
        return;
    }

    if (req.method == QStringLiteral("POST") &&
        req.path.startsWith(QStringLiteral("/api/trigger/"))) {
        const QStringList parts = req.path.mid(13).split(QLatin1Char('/'), Qt::SkipEmptyParts);
        if (parts.size() >= 1) {
            const QString id = parts[0];
            const QString action = parts.size() >= 2 ? parts[1].toLower() : QStringLiteral("toggle");
            if (action == QStringLiteral("on")) setItemVisibility(id, true);
            else if (action == QStringLiteral("off")) setItemVisibility(id, false);
            else toggleItemVisibility(id);
            sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("id"), id}, {QStringLiteral("action"), action}}));
            return;
        }
    }

    if (req.method == QStringLiteral("POST") &&
        req.path.startsWith(QStringLiteral("/api/slot/"))) {
        const QStringList parts = req.path.mid(10).split(QLatin1Char('/'), Qt::SkipEmptyParts);
        if (!parts.isEmpty()) {
            const int slotNum = parts[0].toInt();
            if (slotNum >= 1 && slotNum <= 99) {
                toggleSlotIndex(slotNum - 1);
                sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("slot"), slotNum}}));
                return;
            }
        }
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/fonts")) {
        QJsonObject out;
        out[QStringLiteral("systemFonts")] = listInstalledFonts();
        out[QStringLiteral("customAssets")] = listLocalAssets();
        sendJson(socket, 200, QJsonDocument(out));
        return;
    }

    if (req.path == QStringLiteral("/api/assets")) {
        if (req.method == QStringLiteral("GET")) {
            sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("assets"), listLocalAssets()}}));
            return;
        }
        if (req.method == QStringLiteral("POST")) {
            const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
            const QString origName = obj.value(QStringLiteral("name")).toString();
            const QString b64 = obj.value(QStringLiteral("dataBase64")).toString();
            if (origName.isEmpty() || b64.isEmpty()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Faltan nombre o contenido")}}));
                return;
            }

            const QString safeName = sanitizeFilename(origName);
            const QString ext = QFileInfo(safeName).suffix().toLower();
            const QStringList allowedExts = {
                QStringLiteral("png"), QStringLiteral("jpg"), QStringLiteral("jpeg"),
                QStringLiteral("webp"), QStringLiteral("svg"), QStringLiteral("gif"),
                QStringLiteral("ttf"), QStringLiteral("otf"), QStringLiteral("woff"), QStringLiteral("woff2"),
                QStringLiteral("json"), QStringLiteral("xml")
            };
            if (!allowedExts.contains(ext)) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Tipo de archivo no permitido.")}}));
                return;
            }

            const QString finalPath = assetsDir_ + QLatin1Char('/') + safeName;
            const QByteArray rawBytes = QByteArray::fromBase64(b64.toUtf8());
            constexpr qint64 kMaxAssetBytes = 8 * 1024 * 1024;
            constexpr qint64 kMaxBibleAssetBytes = 16 * 1024 * 1024;
            const bool isBibleExt = (ext == QStringLiteral("json") || ext == QStringLiteral("xml"));
            const qint64 maxAllowed = isBibleExt ? kMaxBibleAssetBytes : kMaxAssetBytes;
            if (rawBytes.isEmpty() || rawBytes.size() > maxAllowed) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Archivo vacío o excede el límite permitido (8 MB imágenes/fuentes, 16 MB Biblias).")}}));
                return;
            }
            if (!jvera::core::validateUploadedFileMagic(ext, rawBytes)) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("El contenido del archivo no coincide con su extensión o contiene código inseguro.")}}));
                return;
            }

            QSaveFile f(finalPath);
            if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate) ||
                f.write(rawBytes) != rawBytes.size() || !f.commit()) {
                sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo escribir el archivo local")}}));
                return;
            }

            QJsonObject resp;
            resp[QStringLiteral("ok")] = true;
            resp[QStringLiteral("name")] = safeName;
            resp[QStringLiteral("url")] = QStringLiteral("/assets/") + safeName;
            resp[QStringLiteral("assets")] = listLocalAssets();
            broadcastStateSse();
            sendJson(socket, 200, QJsonDocument(resp));
            return;
        }
    }

    if (req.method == QStringLiteral("DELETE") && req.path.startsWith(QStringLiteral("/api/assets/"))) {
        const QString safeName = sanitizeFilename(req.path.mid(12));
        if (safeName.isEmpty()) {
            sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Nombre de archivo inválido.")}}));
            return;
        }
        const QString canonRoot = QFileInfo(assetsDir_).canonicalFilePath();
        const QString canonFile = QFileInfo(assetsDir_ + QLatin1Char('/') + safeName).canonicalFilePath();
        if (!canonRoot.isEmpty() && !canonFile.isEmpty() &&
            canonFile.startsWith(canonRoot + QLatin1Char('/'), Qt::CaseInsensitive)) {
            QFile::remove(canonFile);
        }
        broadcastStateSse();
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("assets"), listLocalAssets()}}));
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/update-info")) {
        sendJson(socket, 200, QJsonDocument(updateInfo_));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/update-check")) {
        checkForUpdates(true);
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("checking"), true}}));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/update-skip")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        skipUpdateVersion(obj.value(QStringLiteral("version")).toString());
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("updateInfo"), updateInfo_}}));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo se puede activar o desactivar Wi-Fi desde el PC de OBS.")}}));
            return;
        }
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const bool enabled = obj.value(QStringLiteral("enabled")).toBool(false);
        setLanAccess(enabled, /*deferRestart=*/true);
        QJsonObject info = buildServerInfoPayload(true);
        info[QStringLiteral("restarting")] = true;
        sendJson(socket, 200, QJsonDocument(info));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan/renew-pin")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo se puede renovar el PIN desde el PC de OBS.")}}));
            return;
        }
        regeneratePin(/*deferRestart=*/true);
        QJsonObject info = buildServerInfoPayload(true);
        info[QStringLiteral("restarting")] = true;
        sendJson(socket, 200, QJsonDocument(info));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan/pin")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo se puede cambiar el PIN desde el PC de OBS.")}}));
            return;
        }
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const QString newPin = obj.value(QStringLiteral("pin")).toString().trimmed();
        if (!setCustomPin(newPin, /*deferRestart=*/true)) {
            sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("El PIN debe tener entre 4 y 8 dígitos numéricos.")}}));
            return;
        }
        QJsonObject info = buildServerInfoPayload(true);
        info[QStringLiteral("restarting")] = true;
        sendJson(socket, 200, QJsonDocument(info));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan/logout-all")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo se pueden cerrar sesiones remotas desde el PC de OBS.")}}));
            return;
        }
        revokeAllRemoteSessions(QStringLiteral("Sesiones remotas cerradas desde el PC de OBS."), /*deferRestart=*/true);
        QJsonObject info = buildServerInfoPayload(true);
        info[QStringLiteral("restarting")] = true;
        sendJson(socket, 200, QJsonDocument(info));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan/restart")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo se puede reiniciar el servidor desde el PC de OBS.")}}));
            return;
        }
        revokeAllRemoteSessions(QStringLiteral("El servidor Wi-Fi se reinició desde el PC de OBS."), /*deferRestart=*/true);
        QJsonObject info = buildServerInfoPayload(true);
        info[QStringLiteral("restarting")] = true;
        sendJson(socket, 200, QJsonDocument(info));
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/info")) {
        sendJson(socket, 200, QJsonDocument(buildServerInfoPayload(isPeerLoopback(socket))));
        return;
    }

    // Archivos de Biblias instaladas localmente (/bibles/..., protegidos por PIN en LAN)
    if (req.method == QStringLiteral("GET") && req.path.startsWith(QStringLiteral("/bibles/"))) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            sendResponse(socket, rateLimited ? 429 : 401, rateLimited ? "Too Many Requests" : "Unauthorized", "text/plain", "PIN requerido.");
            return;
        }
        const QString rel = sanitizeFilename(req.path.mid(8));
        serveFile(socket, biblesDir_ + QLatin1Char('/') + rel, biblesDir_);
        return;
    }

    // Archivos subidos locales (/assets/..., protegidos por PIN en LAN + CSP sandbox)
    if (req.method == QStringLiteral("GET") && req.path.startsWith(QStringLiteral("/assets/"))) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            sendResponse(socket, rateLimited ? 429 : 401, rateLimited ? "Too Many Requests" : "Unauthorized", "text/plain", "PIN requerido.");
            return;
        }
        const QString rel = sanitizeFilename(req.path.mid(8));
        serveFile(socket, assetsDir_ + QLatin1Char('/') + rel, assetsDir_);
        return;
    }

    // Archivos estaticos web (/templates-catalog.js, /fonts/*.woff2, etc.)
    if (req.method == QStringLiteral("GET")) {
        QString rel = req.path;
        while (rel.startsWith(QLatin1Char('/')))
            rel.remove(0, 1);
        if (rel.contains(QStringLiteral("..")) || rel.contains(QLatin1Char('\\'))) {
            sendResponse(socket, 403, "Forbidden", "text/plain", "Forbidden");
            return;
        }
        if (rel.compare(QStringLiteral("stage.html"), Qt::CaseInsensitive) == 0 ||
            rel.compare(QStringLiteral("bible-rvr1909.json"), Qt::CaseInsensitive) == 0) {
            bool rateLimited = false;
            if (!isRequestAuthorized(socket, req, &rateLimited)) {
                sendResponse(socket, rateLimited ? 429 : 401, rateLimited ? "Too Many Requests" : "Unauthorized", "text/plain", "PIN requerido.");
                return;
            }
        }
        serveFile(socket, webRootDir_ + QLatin1Char('/') + rel, webRootDir_);
        return;
    }

    sendResponse(socket, 404, "Not Found", "text/plain", "Not Found");
}

void OverlayServer::handleSseUpgrade(QTcpSocket *socket)
{
    if (sseClients_.size() >= jvera::core::kMaxConcurrentSseClients) {
        sendResponse(socket, 503, "Service Unavailable", "text/plain", "Demasiadas pantallas SSE conectadas.");
        return;
    }
    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    socketCreatedMs_.remove(socket);
    disconnect(socket, &QTcpSocket::readyRead, this, &OverlayServer::onSocketReadyRead);
    sseClients_.append(socket);
    emit clientCountChanged(sseClients_.size());

    QByteArray hdr;
    hdr += "HTTP/1.1 200 OK\r\n";
    hdr += "Content-Type: text/event-stream; charset=utf-8\r\n";
    hdr += "Cache-Control: no-cache, no-transform\r\n";
    hdr += "Connection: keep-alive\r\n\r\n";
    socket->write(hdr);

    const QByteArray data = QJsonDocument(buildStatePayload()).toJson(QJsonDocument::Compact);
    socket->write("event: state\ndata: " + data + "\n\n");
    const QByteArray obsData = QJsonDocument(buildObsStatusPayload()).toJson(QJsonDocument::Compact);
    socket->write("event: obs\ndata: " + obsData + "\n\n");
    socket->flush();
}

void OverlayServer::handleBibleCatalogDownload(QTcpSocket *socket, const QString &slug)
{
    QString targetUrl;
    for (const auto &val : openBibleCatalog()) {
        const QJsonObject item = val.toObject();
        if (item.value(QStringLiteral("id")).toString() == slug) {
            targetUrl = item.value(QStringLiteral("downloadUrl")).toString();
            break;
        }
    }
    if (targetUrl.isEmpty() || !netManager_) {
        sendJson(socket, 404, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Biblia no encontrada en el catalogo libre.")}}));
        return;
    }

    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    socketCreatedMs_.remove(socket);
    disconnect(socket, &QTcpSocket::readyRead, this, &OverlayServer::onSocketReadyRead);

    QNetworkRequest netReq{QUrl(targetUrl)};
    netReq.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);
    netReq.setHeader(QNetworkRequest::UserAgentHeader, QStringLiteral("JVERA-OBS-MultiSuite/") + QString::fromUtf8(JVERA_OVERLAYS_VERSION));
    netReq.setTransferTimeout(45000);

    QNetworkReply *reply = netManager_->get(netReq);
    QPointer<QTcpSocket> safeSock(socket);

    connect(socket, &QTcpSocket::disconnected, reply, [reply]() {
        if (reply && reply->isRunning()) {
            reply->abort();
        }
    });

    connect(reply, &QNetworkReply::downloadProgress, reply, [reply](qint64 bytesReceived, qint64 bytesTotal) {
        if (bytesReceived > kMaxRequestBytes || bytesTotal > kMaxRequestBytes) {
            reply->abort();
        }
    });

    connect(reply, &QNetworkReply::finished, this, [this, safeSock, reply]() {
        reply->deleteLater();
        if (!safeSock)
            return;
        if (reply->error() != QNetworkReply::NoError) {
            sendJson(safeSock, 502, QJsonDocument(QJsonObject{
                {QStringLiteral("error"), QStringLiteral("Error al descargar Biblia (verifica conexion a internet o tamano max. 24 MB): ") + reply->errorString()}
            }));
            return;
        }
        const QByteArray data = reply->readAll();
        if (data.isEmpty() || data.size() > kMaxRequestBytes) {
            sendJson(safeSock, 502, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Respuesta vacia o demasiado grande del servidor remoto.")}}));
            return;
        }
        sendResponse(safeSock, 200, "OK", "application/xml; charset=utf-8", data);
    });
}

void OverlayServer::broadcastStateSse()
{
    if (sseClients_.isEmpty())
        return;

    const QByteArray msg = "event: state\ndata: " + QJsonDocument(buildStatePayload()).toJson(QJsonDocument::Compact) + "\n\n";
    constexpr qint64 kMaxSsePendingBytes = 2 * 1024 * 1024;

    const auto clientsCopy = sseClients_;
    for (QTcpSocket *s : clientsCopy) {
        if (s->state() != QAbstractSocket::ConnectedState || s->bytesToWrite() > kMaxSsePendingBytes) {
            s->disconnectFromHost();
            continue;
        }
        s->write(msg);
        s->flush();
    }
}

void OverlayServer::sendSseKeepAlive()
{
    constexpr qint64 kMaxSsePendingBytes = 2 * 1024 * 1024;
    const auto clientsCopy = sseClients_;
    for (QTcpSocket *s : clientsCopy) {
        if (s->state() != QAbstractSocket::ConnectedState || s->bytesToWrite() > kMaxSsePendingBytes) {
            s->disconnectFromHost();
            continue;
        }
        s->write(": ping\n\n");
        s->flush();
    }

    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
    const auto sockets = socketActivityMs_.keys();
    for (QTcpSocket *s : sockets) {
        if (nowMs - socketActivityMs_.value(s, nowMs) > kIdleSocketTimeoutMs) {
            socketActivityMs_.remove(s);
            socketCreatedMs_.remove(s);
            readBuffers_.remove(s);
            s->disconnectFromHost();
        }
    }
}

void OverlayServer::sendResponse(QTcpSocket *socket,
                                 int statusCode,
                                 const QByteArray &statusText,
                                 const QByteArray &contentType,
                                 const QByteArray &body,
                                 const QList<QPair<QByteArray, QByteArray>> &extraHeaders)
{
    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    socketCreatedMs_.remove(socket);
    disconnect(socket, &QTcpSocket::readyRead, this, &OverlayServer::onSocketReadyRead);

    QByteArray out;
    out += "HTTP/1.1 " + QByteArray::number(statusCode) + " " + statusText + "\r\n";
    out += "Content-Type: " + contentType + "\r\n";
    out += "Content-Length: " + QByteArray::number(body.size()) + "\r\n";
    out += "X-Content-Type-Options: nosniff\r\n";
    out += "Cache-Control: no-cache\r\n";
    out += "Connection: close\r\n";
    for (const auto &h : extraHeaders) {
        out += h.first + ": " + h.second + "\r\n";
    }
    out += "\r\n";
    out += body;

    socket->write(out);
    socket->flush();
    socket->disconnectFromHost();
}

void OverlayServer::sendJson(QTcpSocket *socket, int statusCode, const QJsonDocument &doc)
{
    const QByteArray status = (statusCode == 200) ? "OK"
                            : (statusCode == 400) ? "Bad Request"
                            : (statusCode == 401) ? "Unauthorized"
                            : (statusCode == 403) ? "Forbidden"
                            : (statusCode == 404) ? "Not Found"
                            : (statusCode == 409) ? "Conflict"
                            : (statusCode == 413) ? "Payload Too Large"
                            : (statusCode == 429) ? "Too Many Requests"
                            : (statusCode == 502) ? "Bad Gateway"
                                                  : "Error";
    sendResponse(socket, statusCode, status, "application/json; charset=utf-8", doc.toJson(QJsonDocument::Compact));
}

void OverlayServer::serveFile(QTcpSocket *socket, const QString &filePath, const QString &allowedRootDir)
{
    const QString canonRoot = QFileInfo(allowedRootDir).canonicalFilePath();
    const QString canonFile = QFileInfo(filePath).canonicalFilePath();
    if (canonRoot.isEmpty() || canonFile.isEmpty() ||
        !canonFile.startsWith(canonRoot + QLatin1Char('/'), Qt::CaseInsensitive)) {
        sendResponse(socket, 404, "Not Found", "text/plain; charset=utf-8", "Archivo no encontrado.");
        return;
    }
    const QFileInfo fi(canonFile);
    if (!fi.isFile()) {
        sendResponse(socket, 404, "Not Found", "text/plain; charset=utf-8", "Archivo no encontrado.");
        return;
    }
    QFile f(canonFile);
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) {
        sendResponse(socket, 404, "Not Found", "text/plain; charset=utf-8", "Archivo no encontrado.");
        return;
    }
    const QByteArray content = f.readAll();
    f.close();
    const QByteArray mime = mimeTypeForPath(canonFile);
    QList<QPair<QByteArray, QByteArray>> headers;
    // Blindaje Anti-XSS: sandbox CSP estricto en archivos subidos por el usuario (/assets/*) y SVG
    if (allowedRootDir == assetsDir_ || mime == "image/svg+xml") {
        headers.emplaceBack(QByteArrayLiteral("Content-Security-Policy"),
                            QByteArrayLiteral("default-src 'none'; style-src 'unsafe-inline'; sandbox"));
    }
    sendResponse(socket, 200, "OK", mime, content, headers);
}

QJsonArray OverlayServer::listLocalAssets() const
{
    QJsonArray arr;
    QDir dir(assetsDir_);
    const auto entries = dir.entryInfoList(QDir::Files | QDir::NoDotAndDotDot, QDir::Name);
    for (const QFileInfo &fi : entries) {
        const QString ext = fi.suffix().toLower();
        QString kind = QStringLiteral("other");
        if (ext == QStringLiteral("png") || ext == QStringLiteral("jpg") ||
            ext == QStringLiteral("jpeg") || ext == QStringLiteral("webp") ||
            ext == QStringLiteral("svg") || ext == QStringLiteral("gif")) {
            kind = QStringLiteral("image");
        } else if (ext == QStringLiteral("ttf") || ext == QStringLiteral("otf") ||
                   ext == QStringLiteral("woff") || ext == QStringLiteral("woff2")) {
            kind = QStringLiteral("font");
        } else if (ext == QStringLiteral("json") || ext == QStringLiteral("xml")) {
            kind = QStringLiteral("bible");
        }
        QJsonObject obj;
        obj[QStringLiteral("name")] = fi.fileName();
        obj[QStringLiteral("family")] = fi.completeBaseName();
        obj[QStringLiteral("kind")] = kind;
        obj[QStringLiteral("url")] = QStringLiteral("/assets/") + fi.fileName();
        obj[QStringLiteral("sizeBytes")] = static_cast<qint64>(fi.size());
        arr.append(obj);
    }
    return arr;
}

QJsonArray OverlayServer::listInstalledFonts() const
{
    QJsonArray arr;
    const QStringList families = QFontDatabase::families();
    for (const QString &fam : families) {
        if (!fam.startsWith(QLatin1Char('@'))) {
            arr.append(fam);
        }
    }
    return arr;
}

QByteArray OverlayServer::mimeTypeForPath(const QString &path)
{
    const QString ext = QFileInfo(path).suffix().toLower();
    if (ext == QStringLiteral("html")) return "text/html; charset=utf-8";
    if (ext == QStringLiteral("css"))  return "text/css; charset=utf-8";
    if (ext == QStringLiteral("js"))   return "application/javascript; charset=utf-8";
    if (ext == QStringLiteral("json")) return "application/json; charset=utf-8";
    if (ext == QStringLiteral("xml"))  return "application/xml; charset=utf-8";
    if (ext == QStringLiteral("svg"))  return "image/svg+xml";
    if (ext == QStringLiteral("png"))  return "image/png";
    if (ext == QStringLiteral("jpg") || ext == QStringLiteral("jpeg")) return "image/jpeg";
    if (ext == QStringLiteral("webp")) return "image/webp";
    if (ext == QStringLiteral("gif"))  return "image/gif";
    if (ext == QStringLiteral("ttf"))  return "font/ttf";
    if (ext == QStringLiteral("otf"))  return "font/otf";
    if (ext == QStringLiteral("woff")) return "font/woff";
    if (ext == QStringLiteral("woff2")) return "font/woff2";
    return "application/octet-stream";
}

QJsonArray OverlayServer::openBibleCatalog()
{
    QJsonArray cat;
    cat.append(QJsonObject{
        {QStringLiteral("id"), QStringLiteral("vbl")},
        {QStringLiteral("version"), QStringLiteral("VBL")},
        {QStringLiteral("title"), QStringLiteral("Versión Biblia Libre (Español contemporáneo)")},
        {QStringLiteral("language"), QStringLiteral("es")},
        {QStringLiteral("license"), QStringLiteral("CC BY-SA 4.0 — Jonathan Gallagher / Free Bible Ministry")},
        {QStringLiteral("downloadUrl"), QStringLiteral("https://raw.githubusercontent.com/seven1m/open-bibles/master/spa-vbl.usfx.xml")}
    });
    cat.append(QJsonObject{
        {QStringLiteral("id"), QStringLiteral("bes")},
        {QStringLiteral("version"), QStringLiteral("BES")},
        {QStringLiteral("title"), QStringLiteral("La Biblia en Español Sencillo")},
        {QStringLiteral("language"), QStringLiteral("es")},
        {QStringLiteral("license"), QStringLiteral("CC BY 4.0 — eBible.org")},
        {QStringLiteral("downloadUrl"), QStringLiteral("https://raw.githubusercontent.com/seven1m/open-bibles/master/spa-bes.usfx.xml")}
    });
    cat.append(QJsonObject{
        {QStringLiteral("id"), QStringLiteral("pdt")},
        {QStringLiteral("version"), QStringLiteral("PDT")},
        {QStringLiteral("title"), QStringLiteral("Palabra de Dios para Ti (Español claro)")},
        {QStringLiteral("language"), QStringLiteral("es")},
        {QStringLiteral("license"), QStringLiteral("CC BY-SA 4.0 — eBible.org")},
        {QStringLiteral("downloadUrl"), QStringLiteral("https://raw.githubusercontent.com/seven1m/open-bibles/master/spa-pddpt.usfx.xml")}
    });
    cat.append(QJsonObject{
        {QStringLiteral("id"), QStringLiteral("kjv")},
        {QStringLiteral("version"), QStringLiteral("KJV")},
        {QStringLiteral("title"), QStringLiteral("King James Version (English)")},
        {QStringLiteral("language"), QStringLiteral("en")},
        {QStringLiteral("license"), QStringLiteral("Dominio Público")},
        {QStringLiteral("downloadUrl"), QStringLiteral("https://raw.githubusercontent.com/Beblia/Holy-Bible-XML-Format/master/EnglishKJBible.xml")}
    });
    cat.append(QJsonObject{
        {QStringLiteral("id"), QStringLiteral("web")},
        {QStringLiteral("version"), QStringLiteral("WEB")},
        {QStringLiteral("title"), QStringLiteral("World English Bible (Modern English)")},
        {QStringLiteral("language"), QStringLiteral("en")},
        {QStringLiteral("license"), QStringLiteral("Dominio Público — eBible.org")},
        {QStringLiteral("downloadUrl"), QStringLiteral("https://raw.githubusercontent.com/seven1m/open-bibles/master/eng-web.usfx.xml")}
    });
    return cat;
}

QJsonObject OverlayServer::buildBiblesPayload() const
{
    QJsonArray list;
    list.append(QJsonObject{
        {QStringLiteral("id"), QStringLiteral("rvr1909")},
        {QStringLiteral("builtIn"), true},
        {QStringLiteral("version"), QStringLiteral("RV1909")},
        {QStringLiteral("title"), QStringLiteral("Reina-Valera 1909 (Integrada 100% Offline)")},
        {QStringLiteral("language"), QStringLiteral("es")},
        {QStringLiteral("license"), QStringLiteral("CC0 1.0 Dominio Público")},
        {QStringLiteral("url"), QStringLiteral("./bible-rvr1909.json")},
        {QStringLiteral("bookCount"), 66},
        {QStringLiteral("verseCount"), 31084}
    });

    const QJsonArray saved = biblesIndex_.value(QStringLiteral("items")).toArray();
    for (const auto &v : saved) {
        QJsonObject m = v.toObject();
        const QString fn = sanitizeFilename(m.value(QStringLiteral("fileName")).toString());
        if (fn.isEmpty() || !QFile::exists(biblesDir_ + QLatin1Char('/') + fn))
            continue;
        m[QStringLiteral("builtIn")] = false;
        m[QStringLiteral("url")] = QStringLiteral("/bibles/") + fn;
        list.append(m);
    }

    QString defId = biblesIndex_.value(QStringLiteral("defaultBibleId")).toString(QStringLiteral("rvr1909"));
    bool defExists = false;
    for (const auto &v : list) {
        if (v.toObject().value(QStringLiteral("id")).toString() == defId) {
            defExists = true;
            break;
        }
    }
    if (!defExists) defId = QStringLiteral("rvr1909");

    QJsonObject out;
    out[QStringLiteral("defaultBibleId")] = defId;
    out[QStringLiteral("installed")] = list;
    out[QStringLiteral("catalog")] = openBibleCatalog();
    return out;
}

QString OverlayServer::sanitizeSlug(const QString &raw)
{
    QString s = raw.trimmed().toLower();
    static const QRegularExpression nonSlug(QStringLiteral(R"([^a-z0-9_\-])"));
    s.replace(nonSlug, QStringLiteral("_"));
    s.remove(QRegularExpression(QStringLiteral(R"(^_+|_+$)")));
    if (s.isEmpty()) {
        s = QStringLiteral("bible_") + QString::number(QDateTime::currentMSecsSinceEpoch());
    }
    return s.left(48);
}

QString OverlayServer::sanitizeFilename(const QString &name)
{
    QString clean = QFileInfo(name).fileName();
    static const QRegularExpression bad(QStringLiteral(R"([^a-zA-Z0-9._\-])"));
    clean.replace(bad, QStringLiteral("_"));
    if (clean.isEmpty() || clean == QStringLiteral(".") || clean == QStringLiteral("..")) {
        clean = QStringLiteral("asset_") + QString::number(QDateTime::currentMSecsSinceEpoch());
    }
    return clean;
}

} // namespace jvera::overlays
