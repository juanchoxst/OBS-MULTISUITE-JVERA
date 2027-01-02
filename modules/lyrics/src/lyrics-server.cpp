#include "lyrics-server.hpp"
#include "plugin-macros.hpp"

#include <jvera/core/atomic-json.hpp>
#include <jvera/core/config-migration.hpp>
#include <jvera/core/display-manager.hpp>
#include <jvera/core/obs-scene-helper.hpp>
#include <jvera/core/shared-brand.hpp>
#include <jvera/core/suite-backup.hpp>
#include <jvera/core/suite-meta.hpp>

#include <obs-frontend-api.h>
#include <obs-module.h>
#include <util/bmem.h>

#include <QDateTime>
#include <QSet>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QHostAddress>
#include <QJsonDocument>
#include <QNetworkInterface>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRandomGenerator>
#include <QRegularExpression>
#include <QSaveFile>
#include <QUrl>
#include <QUrlQuery>
#include <utility>

namespace jvera::lyrics {

namespace {
constexpr qint64 kIdleSocketTimeoutMs = 90000;
constexpr qint64 kMaxMediaUploadBytes = 60 * 1024 * 1024; // 60 MB para videos loop 1080p / imágenes HD guardadas en disco
constexpr qint64 kMaxTotalMediaQuotaBytes = 500LL * 1024 * 1024; // 500 MB cuota total de disco para medios
constexpr qint64 kMaxRangeChunkBytes  = 1 * 1024 * 1024;  // 1 MB por chunk 206 Partial Content (bajo pico RAM)
constexpr int kStateSchemaVersion = 2;
}

LyricsServer::LyricsServer(QObject *parent) : QObject(parent)
{
    resolveDirectories();
    migrateLegacyDataIfNeeded();
    loadServerConfig();
    loadDataFromDisk();

    connect(&server_, &QTcpServer::newConnection, this, &LyricsServer::onNewConnection);
    keepAliveTimer_.setInterval(15000);
    connect(&keepAliveTimer_, &QTimer::timeout, this, &LyricsServer::sendSseKeepAlive);

    netManager_ = new QNetworkAccessManager(this);
    updateInfo_[QStringLiteral("currentVersion")] = QString::fromUtf8(JVERA_LYRICS_VERSION);
    updateInfo_[QStringLiteral("latestVersion")] = QString::fromUtf8(JVERA_LYRICS_VERSION);
    updateInfo_[QStringLiteral("hasUpdate")] = false;
    QTimer::singleShot(10000, this, [this]() {
        if (!destroying_ && serverEnabled_) checkForUpdates(false);
    });
}

LyricsServer::~LyricsServer()
{
    destroying_ = true;
    stop();
    releaseProjectorSources();
}

void LyricsServer::releaseProjectorSources()
{
    if (stageProjectorSource_) {
        obs_source_release(stageProjectorSource_);
        stageProjectorSource_ = nullptr;
    }
    if (confidenceProjectorSource_) {
        obs_source_release(confidenceProjectorSource_);
        confidenceProjectorSource_ = nullptr;
    }
}

QString LyricsServer::generateSixDigitPin()
{
    return QString::number(QRandomGenerator::system()->bounded(100000u, 1000000u));
}

void LyricsServer::resolveDirectories()
{
    if (char *rawWeb = obs_module_file("web")) {
        webRootDir_ = QDir::cleanPath(QString::fromUtf8(rawWeb));
        bfree(rawWeb);
    }

    if (char *rawCfg = obs_module_config_path("lyrics-library.json")) {
        libraryPath_ = QDir::cleanPath(QString::fromUtf8(rawCfg));
        bfree(rawCfg);
        configDir_ = QFileInfo(libraryPath_).absolutePath();
    } else {
        configDir_ = QDir::homePath() + QStringLiteral("/jvera-lyrics");
        libraryPath_ = configDir_ + QStringLiteral("/lyrics-library.json");
    }

    statePath_ = configDir_ + QStringLiteral("/lyrics-state.json");
    serverConfigPath_ = configDir_ + QStringLiteral("/server-config.json");
    mediaDir_ = configDir_ + QStringLiteral("/media");
    QDir().mkpath(configDir_);
    QDir().mkpath(mediaDir_);
}

void LyricsServer::migrateLegacyDataIfNeeded()
{
    // Si existía un cancionero guardado dentro de jvera-overlays (v0.3–v0.6), migrarlo limpiamente
    if (QFile::exists(libraryPath_)) return;
    const QString legacyRoot = jvera::core::obsPluginConfigRoot(configDir_) + QStringLiteral("/jvera-overlays");
    const QString legacyLib = legacyRoot + QStringLiteral("/lyrics-library.json");
    const QString legacyState = legacyRoot + QStringLiteral("/lyrics-state.json");
    if (QFile::exists(legacyLib)) {
        if (QFile::copy(legacyLib, libraryPath_)) {
            logInfo("Cancionero previo migrado automáticamente desde jvera-overlays a jvera-lyrics.");
        }
    }
    if (!QFile::exists(statePath_) && QFile::exists(legacyState)) {
        QFile::copy(legacyState, statePath_);
    }
}

void LyricsServer::loadServerConfig()
{
    QJsonObject cfg;
    if (jvera::core::readJsonObjectFromFile(serverConfigPath_, cfg)) {
        preferredPort_ = static_cast<quint16>(qBound(1024, cfg.value(QStringLiteral("port")).toInt(4490), 65000));
        serverEnabled_ = cfg.value(QStringLiteral("serverEnabled")).toBool(true);
        allowLan_ = cfg.value(QStringLiteral("allowLan")).toBool(false);
        accessPin_ = cfg.value(QStringLiteral("pin")).toString().trimmed();
        stageMonitorIndex_ = cfg.value(QStringLiteral("stageMonitorIndex")).toInt(-1);
        confidenceMonitorIndex_ = cfg.value(QStringLiteral("confidenceMonitorIndex")).toInt(-1);
        streamResolutionMode_ = cfg.value(QStringLiteral("streamResolutionMode")).toString(QStringLiteral("auto"));
    }
    if (accessPin_.size() < 4) {
        accessPin_ = generateSixDigitPin();
        saveServerConfig();
    }
}

void LyricsServer::saveServerConfig() const
{
    QJsonObject cfg;
    jvera::core::stampConfigMetadata(cfg, 2, QString::fromUtf8(JVERA_LYRICS_VERSION));
    cfg[QStringLiteral("port")] = static_cast<int>(preferredPort_);
    cfg[QStringLiteral("serverEnabled")] = serverEnabled_;
    cfg[QStringLiteral("allowLan")] = allowLan_;
    cfg[QStringLiteral("pin")] = accessPin_;
    cfg[QStringLiteral("stageMonitorIndex")] = stageMonitorIndex_;
    cfg[QStringLiteral("confidenceMonitorIndex")] = confidenceMonitorIndex_;
    cfg[QStringLiteral("streamResolutionMode")] = streamResolutionMode_;
    jvera::core::atomicWriteJson(serverConfigPath_, cfg, false);
}

QJsonObject LyricsServer::buildDefaultState() const
{
    const QJsonArray songs = library_.value(QStringLiteral("songs")).toArray();
    QString firstId;
    QJsonArray setlist;
    for (int i = 0; i < songs.size() && i < 3; ++i) {
        const QString id = songs[i].toObject().value(QStringLiteral("id")).toString();
        if (!id.isEmpty()) {
            if (firstId.isEmpty()) firstId = id;
            setlist.append(id);
        }
    }

    return QJsonObject{
        {QStringLiteral("schemaVersion"), 2},
        {QStringLiteral("suiteVersion"), QString::fromUtf8(JVERA_LYRICS_VERSION)},
        {QStringLiteral("revision"), 1},
        {QStringLiteral("live"), false},
        {QStringLiteral("blackout"), false},
        {QStringLiteral("clearText"), false},
        {QStringLiteral("showLogo"), false},
        {QStringLiteral("songId"), firstId},
        {QStringLiteral("slideIndex"), 0},
        {QStringLiteral("setlist"), setlist},
        {QStringLiteral("quickSlide"), QJsonObject{
            {QStringLiteral("active"), false},
            {QStringLiteral("title"), QString()},
            {QStringLiteral("text"), QString()}
        }},
        {QStringLiteral("alert"), QJsonObject{
            {QStringLiteral("active"), false},
            {QStringLiteral("text"), QString()},
            {QStringLiteral("style"), QStringLiteral("banner")},
            {QStringLiteral("position"), QStringLiteral("bottom")},
            {QStringLiteral("color"), QStringLiteral("#F59E0B")},
            {QStringLiteral("expiresAtMs"), 0}
        }},
        {QStringLiteral("stageMessage"), QJsonObject{
            {QStringLiteral("active"), false},
            {QStringLiteral("text"), QString()},
            {QStringLiteral("urgent"), false}
        }},
        {QStringLiteral("stageTimer"), QJsonObject{
            {QStringLiteral("running"), false},
            {QStringLiteral("durationSec"), 300},
            {QStringLiteral("remainingSec"), 300},
            {QStringLiteral("targetEpochMs"), 0},
            {QStringLiteral("label"), QStringLiteral("Tiempo de Alabanza")}
        }},
        {QStringLiteral("streamStyle"), QJsonObject{
            {QStringLiteral("preset"), QStringLiteral("worship-bar")},
            {QStringLiteral("position"), QStringLiteral("bottom")},
            {QStringLiteral("marginY"), 56},
            {QStringLiteral("fontFamily"), QStringLiteral("Montserrat")},
            {QStringLiteral("fontSize"), 42},
            {QStringLiteral("lineHeight"), 1.3},
            {QStringLiteral("textColor"), QStringLiteral("#FFFFFF")},
            {QStringLiteral("accentColor"), QStringLiteral("#38BDF8")},
            {QStringLiteral("bgColor"), QStringLiteral("#0B1120")},
            {QStringLiteral("bgOpacity"), 88},
            {QStringLiteral("uppercase"), false},
            {QStringLiteral("showSongTag"), false},
            {QStringLiteral("shadowMode"), QStringLiteral("broadcast")},
            {QStringLiteral("transition"), QStringLiteral("fade")}
        }},
        {QStringLiteral("stageStyle"), QJsonObject{
            {QStringLiteral("bgMode"), QStringLiteral("motion")},
            {QStringLiteral("motionTheme"), QStringLiteral("golden-particles")},
            {QStringLiteral("theme"), QStringLiteral("worship-night")},
            {QStringLiteral("bgImageUrl"), QString()},
            {QStringLiteral("bgVideoUrl"), QString()},
            {QStringLiteral("solidColor"), QStringLiteral("#04070F")},
            {QStringLiteral("dimOpacity"), 26},
            {QStringLiteral("vignette"), true},
            {QStringLiteral("logoUrl"), QString()},
            {QStringLiteral("logoSize"), 30},
            {QStringLiteral("logoCaption"), QStringLiteral("Bienvenidos")},
            {QStringLiteral("fontFamily"), QStringLiteral("Montserrat")},
            {QStringLiteral("fontSize"), 68},
            {QStringLiteral("fontWeight"), 800},
            {QStringLiteral("lineHeight"), 1.32},
            {QStringLiteral("letterSpacing"), 0},
            {QStringLiteral("textColor"), QStringLiteral("#FFFFFF")},
            {QStringLiteral("accentColor"), QStringLiteral("#F59E0B")},
            {QStringLiteral("align"), QStringLiteral("center")},
            {QStringLiteral("valign"), QStringLiteral("center")},
            {QStringLiteral("uppercase"), false},
            {QStringLiteral("shadowMode"), QStringLiteral("broadcast")},
            {QStringLiteral("boxOpacity"), 56},
            {QStringLiteral("paddingX"), 8},
            {QStringLiteral("transition"), QStringLiteral("fade")},
            {QStringLiteral("transitionMs"), 280},
            {QStringLiteral("showMeta"), true},
            {QStringLiteral("showProgress"), true}
        }},
        {QStringLiteral("confidenceStyle"), QJsonObject{
            {QStringLiteral("fontSize"), 58},
            {QStringLiteral("nextSize"), 30},
            {QStringLiteral("showClock"), true},
            {QStringLiteral("showProgress"), true},
            {QStringLiteral("showNextSong"), true},
            {QStringLiteral("highContrast"), false}
        }}
    };
}

void LyricsServer::loadDataFromDisk()
{
    const QString curVer = QString::fromUtf8(JVERA_LYRICS_VERSION);
    QJsonObject loadedLib;
    bool recovered = false;
    if (jvera::core::readJsonWithBackupFallback(libraryPath_, loadedLib, &recovered) &&
        loadedLib.value(QStringLiteral("songs")).isArray()) {
        jvera::core::createPreUpgradeSnapshot(libraryPath_, curVer, loadedLib);
        library_ = loadedLib;
        jvera::core::stampConfigMetadata(library_, 1, curVer);
    } else {
        QJsonObject seed;
        if (jvera::core::readJsonObjectFromFile(webRootDir_ + QStringLiteral("/lyrics-seed.json"), seed) &&
            seed.value(QStringLiteral("songs")).isArray()) {
            library_ = seed;
        } else {
            library_ = QJsonObject{{QStringLiteral("songs"), QJsonArray()}};
        }
        jvera::core::stampConfigMetadata(library_, 1, curVer);
        saveLibrary(library_);
    }

    QJsonObject loadedState;
    if (jvera::core::readJsonWithBackupFallback(statePath_, loadedState, &recovered) &&
        loadedState.contains(QStringLiteral("streamStyle"))) {
        jvera::core::createPreUpgradeSnapshot(statePath_, curVer, loadedState);
        // Combinar valores por defecto nuevos sin perder personalizaciones del usuario
        const QJsonObject defaults = buildDefaultState();
        state_ = defaults;
        for (auto it = loadedState.constBegin(); it != loadedState.constEnd(); ++it) {
            if (it.value().isObject() && defaults.value(it.key()).isObject()) {
                QJsonObject mergedObj = defaults.value(it.key()).toObject();
                const QJsonObject userObj = it.value().toObject();
                for (auto oit = userObj.constBegin(); oit != userObj.constEnd(); ++oit) {
                    mergedObj[oit.key()] = oit.value();
                }
                state_[it.key()] = mergedObj;
            } else {
                state_[it.key()] = it.value();
            }
        }
        state_[QStringLiteral("live")] = false;
        state_[QStringLiteral("blackout")] = false;
        jvera::core::stampConfigMetadata(state_, 2, curVer);
    } else {
        state_ = buildDefaultState();
        saveState();
    }

    // Heredar logo y nombre de iglesia desde Marca Compartida si Letras aun no tiene logo propio
    const QJsonObject shared = buildSharedBrandPayload();
    if (!shared.isEmpty()) {
        QJsonObject ss = state_.value(QStringLiteral("stageStyle")).toObject();
        bool changed = false;
        if (ss.value(QStringLiteral("logoUrl")).toString().trimmed().isEmpty() &&
            !shared.value(QStringLiteral("resolvedLogoUrl")).toString().isEmpty()) {
            ss[QStringLiteral("logoUrl")] = shared.value(QStringLiteral("resolvedLogoUrl")).toString();
            changed = true;
        }
        const QString cap = ss.value(QStringLiteral("logoCaption")).toString().trimmed();
        const QString churchName = shared.value(QStringLiteral("churchName")).toString().trimmed();
        if ((cap.isEmpty() || cap == QStringLiteral("Bienvenidos")) &&
            !churchName.isEmpty() && churchName != QStringLiteral("Mi Iglesia")) {
            ss[QStringLiteral("logoCaption")] = churchName;
            changed = true;
        }
        if (changed) {
            state_[QStringLiteral("stageStyle")] = ss;
        }
    }
}

bool LyricsServer::saveLibrary(QJsonObject copy) const
{
    jvera::core::stampConfigMetadata(copy, 1, QString::fromUtf8(JVERA_LYRICS_VERSION));
    return jvera::core::atomicWriteJson(libraryPath_, copy, true);
}

void LyricsServer::saveState() const
{
    QJsonObject copy = state_;
    jvera::core::stampConfigMetadata(copy, kStateSchemaVersion, QString::fromUtf8(JVERA_LYRICS_VERSION));
    jvera::core::atomicWriteJson(statePath_, copy, true);
}

bool LyricsServer::start()
{
    stop();
    const QHostAddress bindAddr = allowLan_ ? QHostAddress::AnyIPv4 : QHostAddress::LocalHost;
    for (quint16 p = preferredPort_; p < preferredPort_ + 20; ++p) {
        if (server_.listen(bindAddr, p)) {
            keepAliveTimer_.start();
            logInfo(std::string("Servidor JVERA Letras activo en puerto ") + std::to_string(p));
            emit serverStatusChanged();
            return true;
        }
    }
    logError("No se pudo abrir ningún puerto local para JVERA Letras.");
    emit serverStatusChanged();
    return false;
}

void LyricsServer::stop()
{
    keepAliveTimer_.stop();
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
    if (server_.isListening()) server_.close();
    if (!destroying_) {
        emit clientCountChanged(0);
        emit serverStatusChanged();
    }
}

void LyricsServer::setServerEnabled(bool enabled)
{
    if (serverEnabled_ == enabled && server_.isListening() == enabled) return;
    serverEnabled_ = enabled;
    saveServerConfig();
    if (enabled) start();
    else {
        stop();
        logInfo("Servidor JVERA Letras detenido por el usuario (ahorro RAM/puerto).");
    }
}

void LyricsServer::checkForUpdates(bool manualRequest)
{
    if (checkingUpdates_ || !netManager_) return;
    const QString repo = QString::fromUtf8(JVERA_GITHUB_REPO).trimmed();
    if (repo.isEmpty() || !repo.contains(QLatin1Char('/'))) return;

    checkingUpdates_ = true;
    updateInfo_[QStringLiteral("checking")] = true;
    updateInfo_[QStringLiteral("error")] = QString();

    const QUrl apiUrl(QStringLiteral("https://api.github.com/repos/%1/releases/latest").arg(repo));
    QNetworkRequest req(apiUrl);
    req.setRawHeader("Accept", "application/vnd.github+json");
    req.setRawHeader("User-Agent", ("JVERA-OBS-MultiSuite/" + QByteArray(JVERA_LYRICS_VERSION)));
    req.setTransferTimeout(10000);

    QNetworkReply *reply = netManager_->get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply, manualRequest, repo]() {
        checkingUpdates_ = false;
        updateInfo_[QStringLiteral("checking")] = false;
        const auto netErr = reply->error();
        const QByteArray body = reply->readAll();
        reply->deleteLater();

        if (netErr != QNetworkReply::NoError) {
            updateInfo_[QStringLiteral("error")] = QStringLiteral("No se pudo comprobar actualizaciones (sin internet o GitHub no respondió).");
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

        const QString curVer = QString::fromUtf8(JVERA_LYRICS_VERSION);
        const QString latestVer = tag.isEmpty() ? curVer : tag;
        const QString releasePage = obj.value(QStringLiteral("html_url")).toString(
            QStringLiteral("https://github.com/%1/releases").arg(repo));

        auto parseVer = [](const QString &v) {
            QList<int> parts;
            for (const QString &p : v.split(QLatin1Char('.'))) {
                QString digits;
                for (const QChar &ch : p) { if (ch.isDigit()) digits.append(ch); else break; }
                parts.append(digits.isEmpty() ? 0 : digits.toInt());
            }
            while (parts.size() < 3) parts.append(0);
            return parts;
        };
        const auto r = parseVer(latestVer);
        const auto l = parseVer(curVer);
        bool hasUpd = false;
        for (int i = 0; i < 3; ++i) {
            if (r[i] != l[i]) { hasUpd = r[i] > l[i]; break; }
        }

        QString exeUrl;
        for (const auto &aVal : obj.value(QStringLiteral("assets")).toArray()) {
            const QJsonObject aObj = aVal.toObject();
            if (aObj.value(QStringLiteral("name")).toString().endsWith(QStringLiteral(".exe"), Qt::CaseInsensitive)) {
                exeUrl = aObj.value(QStringLiteral("browser_download_url")).toString();
                break;
            }
        }
        if (exeUrl.isEmpty()) exeUrl = releasePage;

        updateInfo_[QStringLiteral("currentVersion")] = curVer;
        updateInfo_[QStringLiteral("latestVersion")] = latestVer;
        updateInfo_[QStringLiteral("hasUpdate")] = hasUpd;
        updateInfo_[QStringLiteral("releasePageUrl")] = releasePage;
        updateInfo_[QStringLiteral("installerDownloadUrl")] = exeUrl;
        updateInfo_[QStringLiteral("error")] = QString();
        emit updateInfoChanged(manualRequest);
    });
}

void LyricsServer::broadcastAuthRevokedToRemoteSse(const QString &reason)
{
    const QByteArray payload = QJsonDocument(QJsonObject{
        {QStringLiteral("reason"), reason}
    }).toJson(QJsonDocument::Compact);
    const QByteArray msg = "event: auth_revoked\ndata: " + payload + "\n\n";
    const auto clientsCopy = sseClients_;
    for (QTcpSocket *s : clientsCopy) {
        if (!s || isPeerLoopback(s)) continue;
        if (s->state() == QAbstractSocket::ConnectedState) {
            s->write(msg);
            s->flush();
        }
        s->disconnectFromHost();
    }
}

void LyricsServer::scheduleDeferredRestart()
{
    QTimer::singleShot(140, this, [this]() {
        if (destroying_) return;
        if (serverEnabled_) start();
        else stop();
    });
}

void LyricsServer::setLanAccess(bool enabled, bool deferRestart)
{
    if (allowLan_ == enabled && server_.isListening()) return;
    allowLan_ = enabled;
    if (!enabled) {
        sessionStore_.revokeAll();
        broadcastAuthRevokedToRemoteSse(QStringLiteral("lan_disabled"));
    }
    saveServerConfig();
    if (!serverEnabled_) {
        emit serverStatusChanged();
        return;
    }
    if (deferRestart) scheduleDeferredRestart();
    else start();
}

QString LyricsServer::regeneratePin(bool deferRestart)
{
    accessPin_ = generateSixDigitPin();
    sessionStore_.revokeAll();
    saveServerConfig();
    broadcastAuthRevokedToRemoteSse(QStringLiteral("pin_changed"));
    if (serverEnabled_) {
        if (deferRestart) scheduleDeferredRestart();
        else start();
    }
    emit serverStatusChanged();
    return accessPin_;
}

bool LyricsServer::setCustomPin(const QString &newPin, QString &outError, bool deferRestart)
{
    const QString cleaned = newPin.trimmed();
    static const QRegularExpression kPinRe(QStringLiteral("^[0-9]{4,8}$"));
    if (!kPinRe.match(cleaned).hasMatch()) {
        outError = QStringLiteral("El PIN debe tener entre 4 y 8 dígitos numéricos.");
        return false;
    }
    accessPin_ = cleaned;
    sessionStore_.revokeAll();
    saveServerConfig();
    broadcastAuthRevokedToRemoteSse(QStringLiteral("pin_changed"));
    if (serverEnabled_) {
        if (deferRestart) scheduleDeferredRestart();
        else start();
    }
    emit serverStatusChanged();
    return true;
}

void LyricsServer::revokeAllRemoteSessions(bool deferRestart)
{
    sessionStore_.revokeAll();
    broadcastAuthRevokedToRemoteSse(QStringLiteral("sessions_revoked"));
    if (serverEnabled_) {
        if (deferRestart) scheduleDeferredRestart();
        else start();
    }
    emit serverStatusChanged();
}

void LyricsServer::restartServer(bool deferRestart)
{
    if (!serverEnabled_) {
        serverEnabled_ = true;
        saveServerConfig();
    }
    if (deferRestart) scheduleDeferredRestart();
    else start();
}

QString LyricsServer::lanIpAddress() const
{
    return jvera::core::preferredLanIpv4();
}

QStringList LyricsServer::lanIpAddresses() const
{
    QStringList ips = jvera::core::localIpv4Addresses().values();
    ips.sort();
    const QString pref = lanIpAddress();
    if (!pref.isEmpty() && pref != QStringLiteral("127.0.0.1")) {
        ips.removeAll(pref);
        ips.prepend(pref);
    }
    return ips;
}

QJsonObject LyricsServer::buildSharedBrandPayload() const
{
    QJsonObject b = jvera::core::loadSharedBrand(configDir_);
    const QString diskPath = b.value(QStringLiteral("logoDiskPath")).toString().trimmed();
    if (!diskPath.isEmpty() && QFile::exists(diskPath)) {
        b[QStringLiteral("resolvedLogoUrl")] = QStringLiteral("/shared-brand-logo");
    }
    b.remove(QStringLiteral("logoDiskPath"));
    return b;
}

QJsonObject LyricsServer::listSharedBiblesPayload() const
{
    QJsonArray list;
    const QString root = jvera::core::obsPluginConfigRoot(configDir_);
    const QString idxPath = root + QStringLiteral("/jvera-overlays/bibles/bibles-index.json");
    QJsonObject idxObj;
    QString defaultId = QStringLiteral("rv1909");

    auto hasId = [&](const QString &id) {
        for (const auto &v : list) {
            if (v.toObject().value(QStringLiteral("id")).toString().compare(id, Qt::CaseInsensitive) == 0)
                return true;
        }
        return false;
    };

    if (jvera::core::readJsonObjectFromFile(idxPath, idxObj)) {
        const QString def = idxObj.value(QStringLiteral("defaultId")).toString().trimmed();
        if (!def.isEmpty()) defaultId = def;
        const QJsonArray bibles = idxObj.value(QStringLiteral("bibles")).toArray();
        for (const auto &v : bibles) {
            const QJsonObject b = v.toObject();
            const QString id = b.value(QStringLiteral("id")).toString().trimmed();
            if (id.isEmpty() || hasId(id)) continue;
            if (!resolveSharedBiblePath(id).isEmpty()) {
                list.append(QJsonObject{
                    {QStringLiteral("id"), id},
                    {QStringLiteral("version"), b.value(QStringLiteral("version")).toString(id.toUpper())},
                    {QStringLiteral("title"), b.value(QStringLiteral("title")).toString(id.toUpper())},
                    {QStringLiteral("bundled"), b.value(QStringLiteral("bundled")).toBool(false)}
                });
            }
        }
    }

    if (!hasId(QStringLiteral("rv1909")) && !resolveSharedBiblePath(QStringLiteral("rv1909")).isEmpty()) {
        list.prepend(QJsonObject{
            {QStringLiteral("id"), QStringLiteral("rv1909")},
            {QStringLiteral("version"), QStringLiteral("RV1909")},
            {QStringLiteral("title"), QStringLiteral("Reina-Valera 1909 (Offline)")},
            {QStringLiteral("bundled"), true}
        });
    }

    return QJsonObject{
        {QStringLiteral("defaultId"), defaultId},
        {QStringLiteral("bibles"), list}
    };
}

QString LyricsServer::resolveSharedBiblePath(const QString &bibleId) const
{
    static const QRegularExpression kIdRe(QStringLiteral("^[a-zA-Z0-9_-]{1,64}$"));
    const QString clean = bibleId.trimmed();
    if (!kIdRe.match(clean).hasMatch()) return QString();

    const QString root = jvera::core::obsPluginConfigRoot(configDir_);
    const QString installedPath = root + QStringLiteral("/jvera-overlays/bibles/") + clean + QStringLiteral(".json");
    if (QFile::exists(installedPath)) return installedPath;

    if (clean.compare(QStringLiteral("rv1909"), Qt::CaseInsensitive) == 0) {
        const QStringList candidates = {
            webRootDir_ + QStringLiteral("/bible-rvr1909.json"),
            QDir::cleanPath(webRootDir_ + QStringLiteral("/../../../jvera-overlays/data/web/bible-rvr1909.json")),
            QDir::cleanPath(webRootDir_ + QStringLiteral("/../../jvera-overlays/web/bible-rvr1909.json"))
        };
        for (const QString &p : candidates) {
            if (QFile::exists(p)) return p;
        }
    }
    return QString();
}

QString LyricsServer::studioLocalUrl() const { return QStringLiteral("http://127.0.0.1:%1/studio").arg(port()); }
QString LyricsServer::studioLanUrl() const { return QStringLiteral("http://%1:%2/studio").arg(lanIpAddress()).arg(port()); }
QString LyricsServer::studioLanAuthenticatedUrl() const { return QStringLiteral("http://%1:%2/studio?pin=%3").arg(lanIpAddress()).arg(port()).arg(accessPin_); }
QString LyricsServer::streamUrl() const { return QStringLiteral("http://127.0.0.1:%1/stream").arg(port()); }
QString LyricsServer::stageUrl() const { return QStringLiteral("http://127.0.0.1:%1/stage").arg(port()); }
QString LyricsServer::confidenceUrl() const { return QStringLiteral("http://127.0.0.1:%1/confidence").arg(port()); }

QList<QuickSongInfo> LyricsServer::quickSongs() const
{
    QList<QuickSongInfo> out;
    for (const auto &v : library_.value(QStringLiteral("songs")).toArray()) {
        const QJsonObject s = v.toObject();
        QuickSongInfo q;
        q.id = s.value(QStringLiteral("id")).toString();
        q.title = s.value(QStringLiteral("title")).toString();
        q.key = s.value(QStringLiteral("key")).toString();
        q.slideCount = s.value(QStringLiteral("slides")).toArray().size();
        out.append(q);
    }
    return out;
}

QJsonObject LyricsServer::buildLivePayload() const
{
    QJsonObject out = state_;
    const QString songId = state_.value(QStringLiteral("songId")).toString();
    const QJsonArray songs = library_.value(QStringLiteral("songs")).toArray();

    QJsonObject activeSong;
    for (const auto &v : songs) {
        const QJsonObject s = v.toObject();
        if (s.value(QStringLiteral("id")).toString() == songId) { activeSong = s; break; }
    }
    if (activeSong.isEmpty() && !songs.isEmpty()) {
        activeSong = songs.first().toObject();
        out[QStringLiteral("songId")] = activeSong.value(QStringLiteral("id")).toString();
    }

    const QJsonArray slides = activeSong.value(QStringLiteral("slides")).toArray();
    const int totalSlides = slides.size();
    const int idx = totalSlides > 0 ? qBound(0, state_.value(QStringLiteral("slideIndex")).toInt(0), totalSlides - 1) : 0;

    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
    out[QStringLiteral("slideIndex")] = idx;
    out[QStringLiteral("totalSlides")] = totalSlides;
    out[QStringLiteral("songTitle")] = activeSong.value(QStringLiteral("title")).toString();
    out[QStringLiteral("songAuthor")] = activeSong.value(QStringLiteral("author")).toString();
    out[QStringLiteral("songKey")] = activeSong.value(QStringLiteral("key")).toString();
    out[QStringLiteral("songBpm")] = activeSong.value(QStringLiteral("bpm")).toString();
    out[QStringLiteral("songNotes")] = activeSong.value(QStringLiteral("notes")).toString();

    // Calcular próxima canción del Setlist (útil para Monitor de Cantantes)
    QString nextSongTitle;
    QString nextSongKey;
    const QJsonArray setlist = state_.value(QStringLiteral("setlist")).toArray();
    const QString curSongId = out.value(QStringLiteral("songId")).toString();
    int curSetPos = -1;
    for (int i = 0; i < setlist.size(); ++i) {
        if (setlist[i].toString() == curSongId) { curSetPos = i; break; }
    }
    if (curSetPos >= 0 && curSetPos + 1 < setlist.size()) {
        const QString nxtId = setlist[curSetPos + 1].toString();
        for (const auto &v : songs) {
            const QJsonObject s = v.toObject();
            if (s.value(QStringLiteral("id")).toString() == nxtId) {
                nextSongTitle = s.value(QStringLiteral("title")).toString();
                nextSongKey = s.value(QStringLiteral("key")).toString();
                break;
            }
        }
    }
    out[QStringLiteral("nextSongTitle")] = nextSongTitle;
    out[QStringLiteral("nextSongKey")] = nextSongKey;

    if (totalSlides > 0) {
        const QJsonObject cur = slides[idx].toObject();
        out[QStringLiteral("currentTag")] = cur.value(QStringLiteral("tag")).toString();
        out[QStringLiteral("currentText")] = cur.value(QStringLiteral("lines")).toString();
        if (idx + 1 < totalSlides) {
            const QJsonObject nxt = slides[idx + 1].toObject();
            out[QStringLiteral("nextTag")] = nxt.value(QStringLiteral("tag")).toString();
            out[QStringLiteral("nextText")] = nxt.value(QStringLiteral("lines")).toString();
        } else {
            out[QStringLiteral("nextTag")] = nextSongTitle.isEmpty() ? QStringLiteral("FIN DE CANCIÓN") : QStringLiteral("PRÓXIMA CANCIÓN");
            out[QStringLiteral("nextText")] = nextSongTitle.isEmpty() ? QString() : (nextSongKey.isEmpty() ? nextSongTitle : QStringLiteral("%1 (%2)").arg(nextSongTitle, nextSongKey));
        }
    } else {
        out[QStringLiteral("currentTag")] = QString();
        out[QStringLiteral("currentText")] = QString();
        out[QStringLiteral("nextTag")] = QString();
        out[QStringLiteral("nextText")] = QString();
    }

    // Expiración automática de alertas
    QJsonObject alertObj = out.value(QStringLiteral("alert")).toObject();
    const qint64 expMs = static_cast<qint64>(alertObj.value(QStringLiteral("expiresAtMs")).toDouble(0));
    if (alertObj.value(QStringLiteral("active")).toBool(false) && expMs > 0 && nowMs >= expMs) {
        alertObj[QStringLiteral("active")] = false;
        out[QStringLiteral("alert")] = alertObj;
    }

    // Sincronizar remainingSec del cronómetro de escenario
    QJsonObject timerObj = out.value(QStringLiteral("stageTimer")).toObject();
    if (timerObj.value(QStringLiteral("running")).toBool(false)) {
        const qint64 targetMs = static_cast<qint64>(timerObj.value(QStringLiteral("targetEpochMs")).toDouble(0));
        const int rem = qMax(0, static_cast<int>((targetMs - nowMs + 999) / 1000));
        timerObj[QStringLiteral("remainingSec")] = rem;
        out[QStringLiteral("stageTimer")] = timerObj;
    }

    out[QStringLiteral("songCount")] = songs.size();
    out[QStringLiteral("libraryRevision")] = libraryRevision_;
    out[QStringLiteral("serverNowMs")] = nowMs;
    return out;
}

bool LyricsServer::setLibrary(const QJsonObject &lib)
{
    if (!lib.value(QStringLiteral("songs")).isArray() || !saveLibrary(lib)) return false;
    library_ = lib;
    libraryRevision_++;
    emit libraryUpdated();
    broadcastSse();
    if (!sseClients_.isEmpty()) {
        const QByteArray evt = "event: library\ndata: {\"libraryRevision\":" + QByteArray::number(libraryRevision_) + "}\n\n";
        const auto clients = sseClients_;
        for (QTcpSocket *s : clients) {
            if (s && s->state() == QAbstractSocket::ConnectedState) {
                s->write(evt);
                s->flush();
            }
        }
    }
    return true;
}

void LyricsServer::setState(const QJsonObject &patch, bool persist, bool broadcast)
{
    QJsonObject merged = state_;
    for (auto it = patch.constBegin(); it != patch.constEnd(); ++it) {
        const QString k = it.key();
        if (k == QStringLiteral("serverNowMs") || k == QStringLiteral("songTitle") ||
            k == QStringLiteral("songAuthor") || k == QStringLiteral("songKey") ||
            k == QStringLiteral("songBpm") || k == QStringLiteral("songNotes") ||
            k == QStringLiteral("nextSongTitle") || k == QStringLiteral("nextSongKey") ||
            k == QStringLiteral("currentTag") || k == QStringLiteral("currentText") ||
            k == QStringLiteral("nextTag") || k == QStringLiteral("nextText") ||
            k == QStringLiteral("totalSlides") || k == QStringLiteral("songCount") ||
            k == QStringLiteral("libraryRevision") || k == QStringLiteral("revision")) {
            continue;
        }
        // Fusión profunda de sub-objetos conocidos para evitar pisar campos concurrentes de otros operadores
        if ((k == QStringLiteral("stageStyle") || k == QStringLiteral("streamStyle") ||
             k == QStringLiteral("confidenceStyle") || k == QStringLiteral("alert") ||
             k == QStringLiteral("stageMessage") || k == QStringLiteral("stageTimer") ||
             k == QStringLiteral("quickSlide")) &&
            it.value().isObject() && merged.value(k).isObject()) {
            QJsonObject sub = merged.value(k).toObject();
            const QJsonObject subPatch = it.value().toObject();
            for (auto sit = subPatch.constBegin(); sit != subPatch.constEnd(); ++sit) {
                sub[sit.key()] = sit.value();
            }
            merged[k] = sub;
        } else {
            merged[k] = it.value();
        }
    }
    merged[QStringLiteral("revision")] = state_.value(QStringLiteral("revision")).toInt(0) + 1;
    state_ = merged;
    if (persist) saveState();
    emit stateUpdated();
    if (broadcast) broadcastSse();
}

void LyricsServer::selectSong(const QString &songId)
{
    QJsonObject qs = state_.value(QStringLiteral("quickSlide")).toObject();
    qs[QStringLiteral("active")] = false;
    setState(QJsonObject{
        {QStringLiteral("songId"), songId},
        {QStringLiteral("slideIndex"), 0},
        {QStringLiteral("quickSlide"), qs}
    }, true, true);
}

void LyricsServer::stepSlide(int delta)
{
    const QJsonObject live = buildLivePayload();
    const int total = live.value(QStringLiteral("totalSlides")).toInt(0);
    if (total <= 0) return;
    const int next = qBound(0, live.value(QStringLiteral("slideIndex")).toInt(0) + delta, total - 1);
    QJsonObject qs = state_.value(QStringLiteral("quickSlide")).toObject();
    qs[QStringLiteral("active")] = false;
    setState(QJsonObject{
        {QStringLiteral("slideIndex"), next},
        {QStringLiteral("clearText"), false},
        {QStringLiteral("blackout"), false},
        {QStringLiteral("showLogo"), false},
        {QStringLiteral("quickSlide"), qs}
    }, true, true);
}

void LyricsServer::toggleLive()
{
    const bool qsActive = state_.value(QStringLiteral("quickSlide")).toObject().value(QStringLiteral("active")).toBool(false);
    const bool nowLive = qsActive ? false : !state_.value(QStringLiteral("live")).toBool(false);
    QJsonObject qs = state_.value(QStringLiteral("quickSlide")).toObject();
    qs[QStringLiteral("active")] = false;
    QJsonObject p{
        {QStringLiteral("live"), nowLive},
        {QStringLiteral("quickSlide"), qs}
    };
    if (nowLive) {
        p[QStringLiteral("blackout")] = false;
        p[QStringLiteral("clearText")] = false;
        p[QStringLiteral("showLogo")] = false;
    }
    setState(p, true, true);
}

void LyricsServer::hideLive()
{
    QJsonObject qs = state_.value(QStringLiteral("quickSlide")).toObject();
    qs[QStringLiteral("active")] = false;
    setState(QJsonObject{
        {QStringLiteral("live"), false},
        {QStringLiteral("quickSlide"), qs}
    }, true, true);
}

void LyricsServer::toggleBlackout()
{
    const bool next = !state_.value(QStringLiteral("blackout")).toBool(false);
    QJsonObject p{{QStringLiteral("blackout"), next}};
    if (next) {
        p[QStringLiteral("showLogo")] = false;
        p[QStringLiteral("clearText")] = false;
    }
    setState(p, true, true);
}

void LyricsServer::toggleClearText()
{
    const bool next = !state_.value(QStringLiteral("clearText")).toBool(false);
    QJsonObject p{{QStringLiteral("clearText"), next}};
    if (next) {
        p[QStringLiteral("showLogo")] = false;
        p[QStringLiteral("blackout")] = false;
    }
    setState(p, true, true);
}

void LyricsServer::toggleLogo()
{
    const bool next = !state_.value(QStringLiteral("showLogo")).toBool(false);
    QJsonObject p{{QStringLiteral("showLogo"), next}};
    if (next) {
        p[QStringLiteral("blackout")] = false;
        p[QStringLiteral("clearText")] = false;
    }
    setState(p, true, true);
}

void LyricsServer::stepSong(int delta)
{
    const QJsonArray setlist = state_.value(QStringLiteral("setlist")).toArray();
    const QJsonArray songs = library_.value(QStringLiteral("songs")).toArray();
    QSet<QString> validIds;
    for (const auto &v : songs) {
        validIds.insert(v.toObject().value(QStringLiteral("id")).toString());
    }
    QStringList order;
    if (!setlist.isEmpty()) {
        for (const auto &v : setlist) {
            const QString id = v.toString();
            if (validIds.contains(id)) order.append(id);
        }
    }
    if (order.isEmpty()) {
        for (const auto &v : songs) order.append(v.toObject().value(QStringLiteral("id")).toString());
    }
    if (order.isEmpty()) return;
    const QString curId = state_.value(QStringLiteral("songId")).toString();
    const int curIdx = order.indexOf(curId);
    const int nextIdx = curIdx < 0 ? 0 : qBound(0, curIdx + delta, order.size() - 1);
    selectSong(order[nextIdx]);
}

void LyricsServer::controlStageTimer(const QString &action, int durationSec, const QString &label)
{
    QJsonObject t = state_.value(QStringLiteral("stageTimer")).toObject();
    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
    if (durationSec > 0) {
        t[QStringLiteral("durationSec")] = qBound(10, durationSec, 7200);
        if (!t.value(QStringLiteral("running")).toBool(false)) {
            t[QStringLiteral("remainingSec")] = t[QStringLiteral("durationSec")];
        }
    }
    if (!label.isEmpty()) {
        t[QStringLiteral("label")] = label.left(60);
    }
    const QString act = action.toLower();
    if (act == QStringLiteral("start")) {
        int rem = t.value(QStringLiteral("remainingSec")).toInt(t.value(QStringLiteral("durationSec")).toInt(300));
        if (rem <= 0) rem = t.value(QStringLiteral("durationSec")).toInt(300);
        t[QStringLiteral("running")] = true;
        t[QStringLiteral("remainingSec")] = rem;
        t[QStringLiteral("targetEpochMs")] = nowMs + static_cast<qint64>(rem) * 1000;
    } else if (act == QStringLiteral("pause")) {
        if (t.value(QStringLiteral("running")).toBool(false)) {
            const qint64 target = static_cast<qint64>(t.value(QStringLiteral("targetEpochMs")).toDouble(0));
            t[QStringLiteral("remainingSec")] = qMax(0, static_cast<int>((target - nowMs + 999) / 1000));
        }
        t[QStringLiteral("running")] = false;
    } else if (act == QStringLiteral("reset")) {
        const int dur = t.value(QStringLiteral("durationSec")).toInt(300);
        t[QStringLiteral("running")] = false;
        t[QStringLiteral("remainingSec")] = dur;
        t[QStringLiteral("targetEpochMs")] = 0;
    }
    setState(QJsonObject{{QStringLiteral("stageTimer"), t}}, true, true);
}

void LyricsServer::setMonitorPreferences(int stageIdx, int confIdx, const QString &resMode)
{
    if (stageIdx >= -1) stageMonitorIndex_ = stageIdx;
    if (confIdx >= -1) confidenceMonitorIndex_ = confIdx;
    if (!resMode.isEmpty()) streamResolutionMode_ = resMode;
    saveServerConfig();
    emit serverStatusChanged();
}

void LyricsServer::identifyMonitors()
{
    jvera::core::identifyMonitorsOnScreen(3200);
}

void LyricsServer::onObsFrontendStateChanged()
{
    emit obsSceneChanged();
}

void LyricsServer::triggerVisualTestPulse()
{
    if (sseClients_.isEmpty()) return;
    const QJsonObject payload{
        {QStringLiteral("module"), QStringLiteral("lyrics")},
        {QStringLiteral("message"), QStringLiteral("JVERA LETRAS CONECTADO EN OBS")},
        {QStringLiteral("ts"), QDateTime::currentMSecsSinceEpoch()}
    };
    const QByteArray msg = "event: test_pulse\ndata: " + QJsonDocument(payload).toJson(QJsonDocument::Compact) + "\n\n";
    constexpr qint64 kMaxPending = 2 * 1024 * 1024;
    const auto clients = sseClients_;
    for (QTcpSocket *s : clients) {
        if (s->state() != QAbstractSocket::ConnectedState || s->bytesToWrite() > kMaxPending) {
            s->disconnectFromHost();
            continue;
        }
        s->write(msg);
        s->flush();
    }
}

QJsonObject LyricsServer::buildObsStatusJson() const
{
    const auto canvas = jvera::core::detectObsCanvasInfo();
    const auto monitors = jvera::core::listConnectedMonitors();
    const auto layer = jvera::core::inspectBrowserLayerInObs("JVERA Letras (Stream)", QStringLiteral("/stream"));

    int effectiveStageMon = stageMonitorIndex_;
    if (effectiveStageMon < 0 || effectiveStageMon >= monitors.size()) {
        effectiveStageMon = monitors.size() >= 2 ? 1 : 0;
    }
    int effectiveConfMon = confidenceMonitorIndex_;
    if (effectiveConfMon < 0 || effectiveConfMon >= monitors.size()) {
        effectiveConfMon = monitors.size() >= 3 ? 2 : (monitors.size() >= 2 ? 1 : 0);
    }

    const bool hasSource = (layer.presence != jvera::core::ObsLayerPresence::Missing);
    const bool inCurrentScene = (layer.presence == jvera::core::ObsLayerPresence::ActiveInCurrentScene ||
                                 layer.presence == jvera::core::ObsLayerPresence::HiddenInCurrentScene);

    return QJsonObject{
        {QStringLiteral("canvasWidth"), canvas.baseWidth},
        {QStringLiteral("canvasHeight"), canvas.baseHeight},
        {QStringLiteral("outputWidth"), canvas.outWidth},
        {QStringLiteral("outputHeight"), canvas.outHeight},
        {QStringLiteral("fps"), canvas.fps},
        {QStringLiteral("isVertical"), canvas.isVertical},
        {QStringLiteral("canvasLabel"), canvas.label},
        {QStringLiteral("currentScene"), layer.currentSceneName},
        {QStringLiteral("sceneCount"), layer.totalScenes},
        {QStringLiteral("hasLyricsSource"), hasSource},
        {QStringLiteral("lyricsInCurrentScene"), inCurrentScene},
        {QStringLiteral("visibleInCurrent"), layer.visibleInCurrent},
        {QStringLiteral("scenesWithLyrics"), layer.scenesWithLayer},
        {QStringLiteral("obsLayer"), jvera::core::obsLayerStatusToJson(layer)},
        {QStringLiteral("monitorCount"), monitors.size()},
        {QStringLiteral("stageMonitorIndex"), effectiveStageMon},
        {QStringLiteral("confidenceMonitorIndex"), effectiveConfMon},
        {QStringLiteral("streamResolutionMode"), streamResolutionMode_}
    };
}

QJsonObject LyricsServer::attachStreamSourceToObs(bool allScenes, const QString &resolutionMode)
{
    if (!isRunning()) {
        return QJsonObject{{QStringLiteral("ok"), false}, {QStringLiteral("error"), QStringLiteral("El servidor de Letras está detenido.")}};
    }
    const QString mode = resolutionMode.isEmpty() ? streamResolutionMode_ : resolutionMode;
    if (!resolutionMode.isEmpty() && resolutionMode != streamResolutionMode_) {
        streamResolutionMode_ = resolutionMode;
        saveServerConfig();
    }

    const auto res = jvera::core::attachBrowserLayerToObs("JVERA Letras (Stream)", streamUrl(), allScenes, mode);
    if (res.ok) {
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
        {QStringLiteral("obsStatus"), buildObsStatusJson()}
    };
}

QJsonObject LyricsServer::launchMonitorOutput(const QString &role, int monitorIndex, const QString &mode)
{
    if (!isRunning()) {
        return QJsonObject{{QStringLiteral("ok"), false}, {QStringLiteral("error"), QStringLiteral("El servidor está detenido.")}};
    }
    const auto monitors = jvera::core::listConnectedMonitors();
    // Si se solicitó un monitor secundario (ej. HDMI proyector) que ya no está conectado, NO invadir el Monitor 1 (OBS)!
    if (monitorIndex > 0 && monitorIndex >= monitors.size()) {
        return QJsonObject{
            {QStringLiteral("ok"), false},
            {QStringLiteral("error"), QStringLiteral("El Monitor %1 (proyector/secundario) ya no está conectado. Reconecta el cable HDMI o elige otro monitor.").arg(monitorIndex + 1)}
        };
    }
    const int safeMon = monitors.isEmpty() ? 0 : qBound(0, monitorIndex, monitors.size() - 1);
    const bool isConf = (role.toLower() == QStringLiteral("confidence"));
    const QString url = isConf ? confidenceUrl() : stageUrl();

    if (isConf) confidenceMonitorIndex_ = safeMon;
    else stageMonitorIndex_ = safeMon;
    saveServerConfig();

    const int monW = monitors.isEmpty() ? 1920 : qBound(800, monitors[safeMon].physWidth, 3840);
    const int monH = monitors.isEmpty() ? 1080 : qBound(600, monitors[safeMon].physHeight, 3840);

    if (mode.toLower() == QStringLiteral("browser-kiosk")) {
        const bool ok = jvera::core::openBrowserFullscreenOnMonitor(url, safeMon, /*allowFallbackToPrimary=*/monitorIndex <= 0);
        return QJsonObject{
            {QStringLiteral("ok"), ok},
            {QStringLiteral("mode"), QStringLiteral("browser-kiosk")},
            {QStringLiteral("monitorIndex"), safeMon},
            {QStringLiteral("monitorNumber"), safeMon + 1},
            {QStringLiteral("width"), monW},
            {QStringLiteral("height"), monH}
        };
    }

    // Modo por defecto: Proyector Nativo de OBS (GPU Direct3D11, 60fps, sin bordes, 0 barras de navegador)
    const char *srcName = isConf ? "JVERA Monitor Cantantes" : "JVERA Proyector Templo";
    obs_source_t *&holder = isConf ? confidenceProjectorSource_ : stageProjectorSource_;

    obs_source_t *existing = obs_get_source_by_name(srcName);
    if (existing) {
        obs_data_t *s = obs_source_get_settings(existing);
        obs_data_set_string(s, "url", url.toUtf8().constData());
        obs_data_set_int(s, "width", monW);
        obs_data_set_int(s, "height", monH);
        obs_data_set_bool(s, "fps_custom", true);
        obs_data_set_int(s, "fps", 60);
        obs_data_set_bool(s, "shutdown", true); // Apaga CEF automáticamente al cerrar el proyector (0% GPU)
        obs_source_update(existing, s);
        obs_data_release(s);
        obs_source_release(existing);
    } else {
        if (holder) { obs_source_release(holder); holder = nullptr; }
        obs_data_t *s = obs_data_create();
        obs_data_set_string(s, "url", url.toUtf8().constData());
        obs_data_set_int(s, "width", monW);
        obs_data_set_int(s, "height", monH);
        obs_data_set_bool(s, "fps_custom", true);
        obs_data_set_int(s, "fps", 60);
        obs_data_set_bool(s, "reroute_audio", false);
        obs_data_set_bool(s, "shutdown", true); // Apaga CEF automáticamente al cerrar el proyector (0% GPU)
        obs_data_set_bool(s, "restart_when_active", false);
        holder = obs_source_create("browser_source", srcName, s, nullptr);
        obs_data_release(s);
    }

    obs_frontend_open_projector("Source", safeMon, "", srcName);
    logInfo(std::string("Proyector nativo OBS abierto en Monitor ") + std::to_string(safeMon + 1) +
            " (" + std::to_string(monW) + "x" + std::to_string(monH) + ") para " + srcName);

    return QJsonObject{
        {QStringLiteral("ok"), true},
        {QStringLiteral("mode"), QStringLiteral("obs-projector")},
        {QStringLiteral("monitorIndex"), safeMon},
        {QStringLiteral("monitorNumber"), safeMon + 1},
        {QStringLiteral("width"), monW},
        {QStringLiteral("height"), monH},
        {QStringLiteral("sourceName"), QString::fromUtf8(srcName)}
    };
}

bool LyricsServer::isPeerLoopback(const QTcpSocket *socket) const
{
    if (!socket) return false;
    const QHostAddress addr = socket->peerAddress();
    return addr.isLoopback() || addr == QHostAddress::LocalHost || addr == QHostAddress::LocalHostIPv6 ||
           addr.toString() == QStringLiteral("::ffff:127.0.0.1");
}

QString LyricsServer::extractQueryParam(const QString &query, const QString &key) const
{
    return QUrlQuery(query).queryItemValue(key, QUrl::FullyDecoded).trimmed();
}

bool LyricsServer::isRequestAuthorized(const QTcpSocket *socket, const HttpRequest &req, bool *wasRateLimited)
{
    if (wasRateLimited) *wasRateLimited = false;
    if (isPeerLoopback(socket)) return true;
    if (!allowLan_) return false;

    const QString cookieTok = jvera::core::SessionTokenStore::extractCookieValue(
        req.headers.value(QStringLiteral("cookie")), QStringLiteral("jvera_ly_sess"));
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

bool LyricsServer::isCrossSiteBrowserMutation(const HttpRequest &req) const
{
    if (req.headers.value(QStringLiteral("sec-fetch-site")).trimmed().toLower() == QStringLiteral("cross-site")) {
        return true;
    }
    const QString origin = req.headers.value(QStringLiteral("origin")).trimmed();
    if (!origin.isEmpty() && !jvera::core::isAllowedOriginHeader(origin, allowLan_)) {
        return true;
    }
    return false;
}

void LyricsServer::onNewConnection()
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
        connect(socket, &QTcpSocket::readyRead, this, &LyricsServer::onSocketReadyRead);
        connect(socket, &QTcpSocket::disconnected, this, &LyricsServer::onSocketDisconnected);
    }
}

void LyricsServer::onSocketDisconnected()
{
    auto *socket = qobject_cast<QTcpSocket *>(sender());
    if (!socket) return;
    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    socketCreatedMs_.remove(socket);
    if (sseClients_.removeOne(socket)) {
        emit clientCountChanged(sseClients_.size());
    }
    socket->deleteLater();
}

void LyricsServer::onSocketReadyRead()
{
    auto *socket = qobject_cast<QTcpSocket *>(sender());
    if (!socket || !readBuffers_.contains(socket)) return;

    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
    socketActivityMs_.insert(socket, nowMs);
    QByteArray &buf = readBuffers_[socket];
    const qint64 maxTotal = kMaxMediaUploadBytes + jvera::core::kMaxHttpHeaderBytes;
    const qint64 remainingAllowance = (maxTotal + 1) - buf.size();
    if (remainingAllowance > 0) {
        buf.append(socket->read(remainingAllowance));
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
    if (buf.size() > maxTotal) {
        sendResponse(socket, 413, "Payload Too Large", "text/plain", "Archivo demasiado grande (máx. 60 MB).");
        return;
    }

    const QList<QByteArray> lines = buf.left(headerEnd).split('\n');
    if (lines.isEmpty()) return;
    const QList<QByteArray> reqLine = lines.first().trimmed().split(' ');
    if (reqLine.size() < 2) {
        sendResponse(socket, 400, "Bad Request", "text/plain", "Bad Request");
        return;
    }

    HttpRequest req;
    req.method = QString::fromLatin1(reqLine[0]).toUpper();
    const QString rawTarget = QString::fromUtf8(reqLine[1]);
    if (rawTarget.contains(QStringLiteral("%00"), Qt::CaseInsensitive) || rawTarget.contains(QChar(0))) {
        sendResponse(socket, 400, "Bad Request", "text/plain", "Ruta inválida.");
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
        sendResponse(socket, 400, "Bad Request", "text/plain", "Ruta inválida.");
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
                const qint64 maxAllowed = req.path.startsWith(QStringLiteral("/api/lyrics/media/upload"))
                                              ? kMaxMediaUploadBytes
                                              : jvera::core::kMaxHttpBodyBytes;
                if (!ok || contentLength < 0 || contentLength > maxAllowed) {
                    sendResponse(socket, 413, "Payload Too Large", "text/plain", "Archivo demasiado grande o Content-Length inválido.");
                    return;
                }
            }
            req.headers.insert(k, v);
        }
    }

    // Protección anti-DNS-Rebinding en TODA petición
    if (!jvera::core::isAllowedHostHeader(req.headers.value(QStringLiteral("host")), allowLan_)) {
        sendResponse(socket, 403, "Forbidden", "text/plain", "Cabecera Host no permitida (protección anti-DNS-Rebinding).");
        return;
    }

    // Pre-validación de autenticación ANTES de acumular hasta 60 MB en RAM (anti-OOM DoS pre-auth)
    if (contentLength > 64 * 1024 && req.path != QStringLiteral("/api/auth/login")) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            sendJson(socket, rateLimited ? 429 : 401, QJsonDocument(QJsonObject{
                {QStringLiteral("error"), rateLimited ? QStringLiteral("Demasiados intentos de PIN. Espera 60s.") : QStringLiteral("PIN requerido.")},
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

void LyricsServer::handleHttpRequest(QTcpSocket *socket, const HttpRequest &req)
{
    if (req.method == QStringLiteral("OPTIONS")) {
        sendResponse(socket, 204, "No Content", "text/plain", QByteArray());
        return;
    }
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/")) {
        sendResponse(socket, 302, "Found", "text/plain", "Redirecting...", {{"Location", "/studio"}});
        return;
    }
    if (req.method == QStringLiteral("GET") && (req.path == QStringLiteral("/studio") || req.path == QStringLiteral("/lyrics-studio"))) {
        serveFile(socket, webRootDir_ + QStringLiteral("/lyrics-studio.html"), webRootDir_);
        return;
    }

    // Salidas broadcast protegidas por PIN en LAN (con pantalla amigable de desbloqueo para tablets/Smart TVs)
    auto serveProtectedOutput = [&](const QString &fileName) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            const bool wantsHtml = req.headers.value(QStringLiteral("accept")).contains(QStringLiteral("text/html"), Qt::CaseInsensitive);
            if (wantsHtml && fileName.endsWith(QStringLiteral(".html"), Qt::CaseInsensitive)) {
                const QByteArray lockHtml = QByteArrayLiteral(
                    "<!DOCTYPE html><html lang='es'><head><meta charset='UTF-8'>"
                    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                    "<title>Acceso Wi-Fi — JVERA Letras</title>"
                    "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
                    "background:#070b14;color:#f8fafc;font-family:Inter,'Segoe UI',sans-serif;padding:18px;}"
                    ".card{width:100%;max-width:360px;background:#111827;border:1px solid #2a3a5c;border-radius:14px;"
                    "padding:22px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.6);}"
                    "h2{margin:8px 0 6px;font-size:18px;}p{margin:0 0 14px;color:#94a3b8;font-size:12.5px;}"
                    "input{width:100%;box-sizing:border-box;padding:12px;border-radius:9px;border:1px solid #334155;"
                    "background:#090d16;color:#fff;font-size:24px;font-weight:800;text-align:center;letter-spacing:.25em;}"
                    "button{width:100%;margin-top:12px;padding:11px;border:none;border-radius:9px;background:#2563eb;"
                    "color:#fff;font-size:14px;font-weight:800;cursor:pointer;}#err{color:#f87171;min-height:18px;"
                    "font-size:12px;font-weight:700;margin-top:8px;}</style></head><body><div class='card'>"
                    "<div style='font-size:32px;'>🔐</div><h2>Pantalla Protegida por PIN</h2>"
                    "<p>Introduce el PIN Wi-Fi que aparece en JVERA Letras (OBS Studio) para ver esta pantalla.</p>"
                    "<form id='f'><input id='p' type='text' inputmode='numeric' maxlength='8' placeholder='000000' autofocus>"
                    "<button type='submit'>Desbloquear Pantalla</button><div id='err'></div></form></div>"
                    "<script>document.getElementById('f').onsubmit=async e=>{e.preventDefault();"
                    "const pin=document.getElementById('p').value.trim();const err=document.getElementById('err');"
                    "err.textContent='';const r=await fetch('/api/auth/login',{method:'POST',"
                    "headers:{'Content-Type':'application/json'},body:JSON.stringify({pin})}).catch(()=>null);"
                    "if(r&&r.ok){location.reload();}else{err.textContent=(r&&r.status===429)?"
                    "'Demasiados intentos. Espera 60s.':'PIN incorrecto.';}};</script></body></html>");
                sendResponse(socket, rateLimited ? 429 : 401, rateLimited ? "Too Many Requests" : "Unauthorized",
                             "text/html; charset=utf-8", lockHtml);
                return;
            }
            sendResponse(socket, rateLimited ? 429 : 401, rateLimited ? "Too Many Requests" : "Unauthorized", "text/plain",
                         rateLimited ? "Demasiados intentos de PIN. Espera 60 segundos." : "PIN requerido.");
            return;
        }
        serveFile(socket, webRootDir_ + QLatin1Char('/') + fileName, webRootDir_);
    };

    if (req.method == QStringLiteral("GET") && (req.path == QStringLiteral("/stream") || req.path == QStringLiteral("/lyrics-stream"))) {
        serveProtectedOutput(QStringLiteral("lyrics-stream.html"));
        return;
    }
    if (req.method == QStringLiteral("GET") && (req.path == QStringLiteral("/stage") || req.path == QStringLiteral("/lyrics-stage"))) {
        serveProtectedOutput(QStringLiteral("lyrics-stage.html"));
        return;
    }
    if (req.method == QStringLiteral("GET") && (req.path == QStringLiteral("/confidence") || req.path == QStringLiteral("/lyrics-confidence"))) {
        serveProtectedOutput(QStringLiteral("lyrics-confidence.html"));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/auth/login")) {
        if (isCrossSiteBrowserMutation(req)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Bloqueado por seguridad CSRF.")}}));
            return;
        }
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        HttpRequest checkReq = req;
        const QString bodyPin = obj.value(QStringLiteral("pin")).toString().trimmed();
        if (!bodyPin.isEmpty()) checkReq.headers.insert(QStringLiteral("x-jvera-pin"), bodyPin);
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, checkReq, &rateLimited)) {
            sendJson(socket, rateLimited ? 429 : 401, QJsonDocument(QJsonObject{
                {QStringLiteral("authorized"), false},
                {QStringLiteral("rateLimited"), rateLimited},
                {QStringLiteral("error"), rateLimited ? QStringLiteral("Demasiados intentos de PIN. Espera 60s.") : QStringLiteral("PIN incorrecto.")}
            }));
            return;
        }
        const QString tok = sessionStore_.issueToken();
        const QByteArray payload = QJsonDocument(QJsonObject{
            {QStringLiteral("authorized"), true},
            {QStringLiteral("local"), isPeerLoopback(socket)}
        }).toJson(QJsonDocument::Compact);
        sendResponse(socket, 200, "OK", "application/json; charset=utf-8", payload, {
            {"Set-Cookie", "jvera_ly_sess=" + tok.toLatin1() + "; Path=/; HttpOnly; SameSite=Strict"}
        });
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/auth/logout")) {
        if (isCrossSiteBrowserMutation(req)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Bloqueado por seguridad CSRF.")}}));
            return;
        }
        const QString tok = jvera::core::SessionTokenStore::extractCookieValue(
            req.headers.value(QStringLiteral("cookie")), QStringLiteral("jvera_ly_sess"));
        if (!tok.isEmpty()) sessionStore_.revoke(tok);
        const QByteArray payload = QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}}).toJson(QJsonDocument::Compact);
        sendResponse(socket, 200, "OK", "application/json; charset=utf-8", payload, {
            {"Set-Cookie", "jvera_ly_sess=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"}
        });
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/auth-check")) {
        bool rateLimited = false;
        const bool ok = isRequestAuthorized(socket, req, &rateLimited);
        sendJson(socket, ok ? 200 : (rateLimited ? 429 : 401),
                 QJsonDocument(QJsonObject{
                     {QStringLiteral("authorized"), ok},
                     {QStringLiteral("rateLimited"), rateLimited},
                     {QStringLiteral("local"), isPeerLoopback(socket)}
                 }));
        return;
    }

    if (req.path == QStringLiteral("/events") || req.path.startsWith(QStringLiteral("/api/"))) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            sendJson(socket, rateLimited ? 429 : 401, QJsonDocument(QJsonObject{
                {QStringLiteral("error"), rateLimited ? QStringLiteral("Demasiados intentos de PIN. Espera 60s.") : QStringLiteral("PIN requerido.")},
                {QStringLiteral("authRequired"), true}
            }));
            return;
        }
        const bool mutating = req.method == QStringLiteral("POST") || req.method == QStringLiteral("DELETE") ||
                              req.path.startsWith(QStringLiteral("/api/lyrics/step/"));
        if (mutating && isCrossSiteBrowserMutation(req)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Bloqueado por seguridad CSRF.")}}));
            return;
        }
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/events")) {
        handleSseUpgrade(socket);
        return;
    }

    if (req.path == QStringLiteral("/api/lyrics/library")) {
        if (req.method == QStringLiteral("GET")) {
            QJsonObject result = library_;
            result[QStringLiteral("libraryRevision")] = libraryRevision_;
            sendJson(socket, 200, QJsonDocument(result));
            return;
        }
        if (req.method == QStringLiteral("POST")) {
            const QJsonDocument doc = QJsonDocument::fromJson(req.body);
            if (!doc.isObject() || !doc.object().value(QStringLiteral("songs")).isArray()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Biblioteca inválida.")}}));
                return;
            }
            QJsonObject candidate = doc.object();
            if (candidate.take(QStringLiteral("libraryRevision")).toInt(libraryRevision_) != libraryRevision_) {
                sendJson(socket, 409, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("El cancionero cambió. Revisa los cambios antes de guardar.")}}));
                return;
            }
            const auto songs = candidate.value(QStringLiteral("songs")).toArray();
            QSet<QString> ids;
            for (const auto &entry : songs) {
                const QString id = entry.toObject().value(QStringLiteral("id")).toString();
                if (id.isEmpty() || ids.contains(id)) {
                    sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Hay canciones sin identificador o con identificadores repetidos.")}}));
                    return;
                }
                ids.insert(id);
            }
            if (state_.value(QStringLiteral("live")).toBool()) {
                const auto activeId = buildLivePayload().value(QStringLiteral("songId"));
                const auto activeSong = [&activeId](const QJsonArray &list) {
                    for (const auto &entry : list) {
                        if (entry.toObject().value(QStringLiteral("id")) == activeId) return entry.toObject();
                    }
                    return QJsonObject{};
                };
                const auto before = activeSong(library_.value(QStringLiteral("songs")).toArray());
                if (before.isEmpty() || before != activeSong(songs)) {
                    sendJson(socket, 409, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Retira la canción del aire antes de modificarla o eliminarla.")}}));
                    return;
                }
            }
            if (!setLibrary(candidate)) {
                sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo guardar el cancionero.")}}));
                return;
            }
            sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("libraryRevision"), libraryRevision_}, {QStringLiteral("count"), songs.size()}}));
            return;
        }
    }

    if (req.path == QStringLiteral("/api/lyrics/state")) {
        if (req.method == QStringLiteral("GET")) {
            sendJson(socket, 200, QJsonDocument(buildLivePayload()));
            return;
        }
        if (req.method == QStringLiteral("POST")) {
            const QJsonDocument doc = QJsonDocument::fromJson(req.body);
            if (!doc.isObject()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Estado inválido.")}}));
                return;
            }
            setState(doc.object(), true, true);
            sendJson(socket, 200, QJsonDocument(buildLivePayload()));
            return;
        }
    }

    if (req.method == QStringLiteral("POST") &&
        req.path.startsWith(QStringLiteral("/api/lyrics/step/"))) {
        const QString act = req.path.mid(17).toLower();
        if (act == QStringLiteral("next")) stepSlide(1);
        else if (act == QStringLiteral("prev")) stepSlide(-1);
        else if (act == QStringLiteral("next-song")) stepSong(1);
        else if (act == QStringLiteral("prev-song")) stepSong(-1);
        else if (act == QStringLiteral("toggle")) toggleLive();
        else if (act == QStringLiteral("hide")) hideLive();
        else if (act == QStringLiteral("blackout")) toggleBlackout();
        else if (act == QStringLiteral("clear")) toggleClearText();
        else if (act == QStringLiteral("logo")) toggleLogo();
        sendJson(socket, 200, QJsonDocument(buildLivePayload()));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path.startsWith(QStringLiteral("/api/lyrics/timer/"))) {
        const QString act = req.path.mid(18).toLower();
        const QJsonObject bodyObj = QJsonDocument::fromJson(req.body).object();
        const int dur = bodyObj.contains(QStringLiteral("durationSec")) ? bodyObj.value(QStringLiteral("durationSec")).toInt(-1) : -1;
        const QString lbl = bodyObj.value(QStringLiteral("label")).toString();
        controlStageTimer(act, dur, lbl);
        sendJson(socket, 200, QJsonDocument(buildLivePayload()));
        return;
    }

    // Galería local de fondos propios (imágenes, videos loop y logo de iglesia)
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/lyrics/media")) {
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("items"), listMediaItems()}}));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lyrics/media/upload")) {
        QString rawName = req.headers.value(QStringLiteral("x-filename")).trimmed();
        if (rawName.isEmpty()) rawName = extractQueryParam(req.query, QStringLiteral("name"));
        const QString safeName = sanitizeMediaFilename(rawName);
        if (safeName.isEmpty() || req.body.isEmpty()) {
            sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Formato no permitido o archivo vacío. Usa PNG, JPG, WEBP, SVG, MP4 o WEBM.")}}));
            return;
        }
        const QString ext = QFileInfo(safeName).suffix().toLower();
        if (!jvera::core::validateUploadedFileMagic(ext, req.body)) {
            sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("El contenido del archivo no coincide con su formato o contiene código inseguro.")}}));
            return;
        }
        // Cuota de disco anti-llenado (máx. 500 MB en carpeta media/)
        qint64 usedBytes = 0;
        for (const QFileInfo &fi : QDir(mediaDir_).entryInfoList(QDir::Files | QDir::NoDotAndDotDot)) {
            usedBytes += fi.size();
        }
        if (usedBytes + req.body.size() > kMaxTotalMediaQuotaBytes) {
            sendJson(socket, 413, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Cuota de galería llena (máx. 500 MB). Elimina videos/fondos antiguos primero.")}}));
            return;
        }
        const QString destPath = mediaDir_ + QLatin1Char('/') + safeName;
        // Escritura atómica con QSaveFile para evitar videos/imágenes corruptos ante fallos de disco
        QSaveFile outFile(destPath);
        if (!outFile.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo guardar el archivo en disco.")}}));
            return;
        }
        if (outFile.write(req.body) != req.body.size() || !outFile.commit()) {
            outFile.cancelWriting();
            sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Error al confirmar escritura atómica en disco.")}}));
            return;
        }
        const QString kind = (ext == QStringLiteral("mp4") || ext == QStringLiteral("webm")) ? QStringLiteral("video") : QStringLiteral("image");
        sendJson(socket, 200, QJsonDocument(QJsonObject{
            {QStringLiteral("ok"), true},
            {QStringLiteral("name"), safeName},
            {QStringLiteral("url"), QStringLiteral("/media/") + safeName},
            {QStringLiteral("kind"), kind},
            {QStringLiteral("sizeBytes"), req.body.size()}
        }));
        return;
    }
    static const QRegularExpression kSafeMediaNameRx(QStringLiteral(R"(^[A-Za-z0-9._-]{1,96}$)"));
    if (req.method == QStringLiteral("DELETE") && req.path.startsWith(QStringLiteral("/api/lyrics/media/"))) {
        const QString relName = req.path.mid(18);
        if (!kSafeMediaNameRx.match(relName).hasMatch() || relName.contains(QStringLiteral(".."))) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Nombre inválido.")}}));
            return;
        }
        const QString canonRoot = QFileInfo(mediaDir_).canonicalFilePath();
        const QString canonFile = QFileInfo(mediaDir_ + QLatin1Char('/') + relName).canonicalFilePath();
        if (!canonRoot.isEmpty() && !canonFile.isEmpty() && canonFile.startsWith(canonRoot + QLatin1Char('/'), Qt::CaseInsensitive)) {
            QFile::remove(canonFile);
        }
        // Limpiar referencias colgantes en stageStyle si el medio borrado estaba asignado
        const QString deletedUrl = QStringLiteral("/media/") + relName;
        QJsonObject stStyle = state_.value(QStringLiteral("stageStyle")).toObject();
        bool clearedRef = false;
        for (const QString &urlKey : {QStringLiteral("bgImageUrl"), QStringLiteral("bgVideoUrl"), QStringLiteral("logoUrl")}) {
            if (stStyle.value(urlKey).toString() == deletedUrl) {
                stStyle[urlKey] = QString();
                clearedRef = true;
            }
        }
        if (clearedRef) {
            setState(QJsonObject{{QStringLiteral("stageStyle"), stStyle}}, true, true);
        }
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("items"), listMediaItems()}}));
        return;
    }
    if (req.method == QStringLiteral("GET") && req.path.startsWith(QStringLiteral("/media/"))) {
        bool rateLimited = false;
        if (!isRequestAuthorized(socket, req, &rateLimited)) {
            sendResponse(socket, rateLimited ? 429 : 401, rateLimited ? "Too Many Requests" : "Unauthorized", "text/plain", "PIN requerido.");
            return;
        }
        const QString relName = req.path.mid(7);
        if (!kSafeMediaNameRx.match(relName).hasMatch() || relName.contains(QStringLiteral(".."))) {
            sendResponse(socket, 403, "Forbidden", "text/plain", "Forbidden");
            return;
        }
        serveFile(socket, mediaDir_ + QLatin1Char('/') + relName, mediaDir_, req.headers.value(QStringLiteral("range")));
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/monitors")) {
        sendJson(socket, 200, QJsonDocument(QJsonObject{
            {QStringLiteral("monitors"), jvera::core::monitorsToJson()},
            {QStringLiteral("obsStatus"), buildObsStatusJson()}
        }));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/monitors/identify")) {
        identifyMonitors();
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}}));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/monitors/launch")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const QString role = obj.value(QStringLiteral("role")).toString(QStringLiteral("stage"));
        const int monIdx = obj.value(QStringLiteral("monitorIndex")).toInt(0);
        const QString mode = obj.value(QStringLiteral("mode")).toString(QStringLiteral("obs-projector"));
        sendJson(socket, 200, QJsonDocument(launchMonitorOutput(role, monIdx, mode)));
        return;
    }
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/obs/status")) {
        sendJson(socket, 200, QJsonDocument(buildObsStatusJson()));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/attach")) {
        const QJsonObject obj = QJsonDocument::fromJson(req.body).object();
        const bool allScenes = (obj.value(QStringLiteral("scope")).toString() == QStringLiteral("all"));
        const QString resMode = obj.value(QStringLiteral("resolutionMode")).toString();
        sendJson(socket, 200, QJsonDocument(attachStreamSourceToObs(allScenes, resMode)));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/obs/test-pulse")) {
        triggerVisualTestPulse();
        sendJson(socket, 200, QJsonDocument(QJsonObject{
            {QStringLiteral("ok"), true},
            {QStringLiteral("clients"), sseClients_.size()},
            {QStringLiteral("obsStatus"), buildObsStatusJson()}
        }));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo modificable desde el PC principal.")}}));
            return;
        }
        const QJsonObject bodyObj = QJsonDocument::fromJson(req.body).object();
        const bool enabled = bodyObj.value(QStringLiteral("allowLan")).toBool(false);
        setLanAccess(enabled, /*deferRestart=*/true);
        sendJson(socket, 200, QJsonDocument(QJsonObject{
            {QStringLiteral("ok"), true},
            {QStringLiteral("allowLan"), allowLan_},
            {QStringLiteral("pin"), accessPin_},
            {QStringLiteral("studioLanUrl"), studioLanUrl()},
            {QStringLiteral("lanIps"), QJsonArray::fromStringList(lanIpAddresses())}
        }));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan/pin")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo modificable desde el PC principal.")}}));
            return;
        }
        const QJsonObject bodyObj = QJsonDocument::fromJson(req.body).object();
        const QString customPin = bodyObj.value(QStringLiteral("pin")).toString().trimmed();
        if (customPin.isEmpty()) {
            regeneratePin(/*deferRestart=*/true);
        } else {
            QString err;
            if (!setCustomPin(customPin, err, /*deferRestart=*/true)) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), err}}));
                return;
            }
        }
        sendJson(socket, 200, QJsonDocument(QJsonObject{
            {QStringLiteral("ok"), true},
            {QStringLiteral("pin"), accessPin_},
            {QStringLiteral("restarted"), true}
        }));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan/logout-all")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo modificable desde el PC principal.")}}));
            return;
        }
        revokeAllRemoteSessions(/*deferRestart=*/true);
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("restarted"), true}}));
        return;
    }

    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/lan/restart")) {
        if (!isPeerLoopback(socket)) {
            sendJson(socket, 403, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Solo modificable desde el PC principal.")}}));
            return;
        }
        restartServer(/*deferRestart=*/true);
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("restarted"), true}}));
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/brand")) {
        sendJson(socket, 200, QJsonDocument(buildSharedBrandPayload()));
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/shared-brand-logo")) {
        const QJsonObject b = jvera::core::loadSharedBrand(configDir_);
        const QString diskPath = b.value(QStringLiteral("logoDiskPath")).toString().trimmed();
        const QString root = jvera::core::obsPluginConfigRoot(configDir_);
        if (diskPath.isEmpty() || !QFile::exists(diskPath)) {
            sendResponse(socket, 404, "Not Found", "text/plain", "No shared logo");
            return;
        }
        serveFile(socket, diskPath, root);
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/bibles")) {
        sendJson(socket, 200, QJsonDocument(listSharedBiblesPayload()));
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path.startsWith(QStringLiteral("/api/bibles/"))) {
        const QString id = req.path.mid(12).trimmed();
        const QString path = resolveSharedBiblePath(id);
        if (path.isEmpty()) {
            sendJson(socket, 404, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Biblia no encontrada.")}}));
            return;
        }
        QFile f(path);
        if (!f.open(QIODevice::ReadOnly)) {
            sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo leer el archivo bíblico.")}}));
            return;
        }
        sendResponse(socket, 200, "OK", "application/json; charset=utf-8", f.readAll());
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/updates")) {
        sendJson(socket, 200, QJsonDocument(updateInfo_));
        return;
    }
    if (req.method == QStringLiteral("POST") && req.path == QStringLiteral("/api/updates/check")) {
        checkForUpdates(true);
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("checking"), true}}));
        return;
    }

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/info")) {
        QJsonObject info{
            {QStringLiteral("version"), QString::fromUtf8(JVERA_LYRICS_VERSION)},
            {QStringLiteral("port"), static_cast<int>(port())},
            {QStringLiteral("allowLan"), allowLan_},
            {QStringLiteral("clients"), sseClients_.size()},
            {QStringLiteral("lanIps"), QJsonArray::fromStringList(lanIpAddresses())},
            {QStringLiteral("streamUrl"), streamUrl()},
            {QStringLiteral("stageUrl"), stageUrl()},
            {QStringLiteral("confidenceUrl"), confidenceUrl()},
            {QStringLiteral("studioLocalUrl"), studioLocalUrl()},
            {QStringLiteral("studioLanUrl"), studioLanUrl()},
            {QStringLiteral("obsStatus"), buildObsStatusJson()},
            {QStringLiteral("sharedBrand"), buildSharedBrandPayload()},
            {QStringLiteral("author"), QString::fromUtf8(jvera::core::kAuthorName)}
        };
        if (isPeerLoopback(socket)) {
            info[QStringLiteral("pin")] = accessPin_;
        }
        sendJson(socket, 200, QJsonDocument(info));
        return;
    }

    // Estáticos web (protegiendo salidas broadcast y seed JSON con PIN en red Wi-Fi)
    if (req.method == QStringLiteral("GET")) {
        QString rel = req.path;
        while (rel.startsWith(QLatin1Char('/'))) rel.remove(0, 1);
        if (rel.contains(QStringLiteral("..")) || rel.contains(QLatin1Char('\\'))) {
            sendResponse(socket, 403, "Forbidden", "text/plain", "Forbidden");
            return;
        }
        if (rel.compare(QStringLiteral("lyrics-stage.html"), Qt::CaseInsensitive) == 0 ||
            rel.compare(QStringLiteral("lyrics-stream.html"), Qt::CaseInsensitive) == 0 ||
            rel.compare(QStringLiteral("lyrics-confidence.html"), Qt::CaseInsensitive) == 0 ||
            rel.compare(QStringLiteral("lyrics-seed.json"), Qt::CaseInsensitive) == 0) {
            serveProtectedOutput(rel);
            return;
        }
        serveFile(socket, webRootDir_ + QLatin1Char('/') + rel, webRootDir_);
        return;
    }
    sendResponse(socket, 404, "Not Found", "text/plain", "Not Found");
}

void LyricsServer::handleSseUpgrade(QTcpSocket *socket)
{
    if (sseClients_.size() >= jvera::core::kMaxConcurrentSseClients) {
        sendResponse(socket, 503, "Service Unavailable", "text/plain", "Demasiadas pantallas SSE conectadas.");
        return;
    }
    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    socketCreatedMs_.remove(socket);
    disconnect(socket, &QTcpSocket::readyRead, this, &LyricsServer::onSocketReadyRead);
    sseClients_.append(socket);
    emit clientCountChanged(sseClients_.size());

    socket->write("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-cache, no-transform\r\nConnection: keep-alive\r\n\r\n");
    const QByteArray payload = QJsonDocument(buildLivePayload()).toJson(QJsonDocument::Compact);
    socket->write("event: lyrics\ndata: " + payload + "\n\n");
    socket->flush();
}

void LyricsServer::broadcastSse()
{
    if (sseClients_.isEmpty()) return;
    const QByteArray msg = "event: lyrics\ndata: " + QJsonDocument(buildLivePayload()).toJson(QJsonDocument::Compact) + "\n\n";
    constexpr qint64 kMaxPending = 2 * 1024 * 1024;
    const auto clients = sseClients_;
    for (QTcpSocket *s : clients) {
        if (s->state() != QAbstractSocket::ConnectedState || s->bytesToWrite() > kMaxPending) {
            s->disconnectFromHost();
            continue;
        }
        s->write(msg);
        s->flush();
    }
}

void LyricsServer::sendSseKeepAlive()
{
    constexpr qint64 kMaxPending = 2 * 1024 * 1024;
    const auto clients = sseClients_;
    for (QTcpSocket *s : clients) {
        if (s->state() != QAbstractSocket::ConnectedState || s->bytesToWrite() > kMaxPending) {
            s->disconnectFromHost();
            continue;
        }
        s->write(": ping\n\n");
        s->flush();
    }
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    for (QTcpSocket *s : socketActivityMs_.keys()) {
        if (now - socketActivityMs_.value(s, now) > kIdleSocketTimeoutMs) {
            socketActivityMs_.remove(s);
            socketCreatedMs_.remove(s);
            readBuffers_.remove(s);
            s->disconnectFromHost();
        }
    }
}

void LyricsServer::sendResponse(QTcpSocket *socket,
                                int statusCode,
                                const QByteArray &statusText,
                                const QByteArray &contentType,
                                const QByteArray &body,
                                const QList<QPair<QByteArray, QByteArray>> &extraHeaders)
{
    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    socketCreatedMs_.remove(socket);
    disconnect(socket, &QTcpSocket::readyRead, this, &LyricsServer::onSocketReadyRead);

    QByteArray out;
    out += "HTTP/1.1 " + QByteArray::number(statusCode) + " " + statusText + "\r\n";
    out += "Content-Type: " + contentType + "\r\n";
    out += "Content-Length: " + QByteArray::number(body.size()) + "\r\n";
    out += "X-Content-Type-Options: nosniff\r\n";
    out += "Cache-Control: no-cache\r\n";
    out += "Connection: close\r\n";
    for (const auto &h : extraHeaders) out += h.first + ": " + h.second + "\r\n";
    out += "\r\n";
    out += body;
    socket->write(out);
    socket->flush();
    socket->disconnectFromHost();
}

void LyricsServer::sendJson(QTcpSocket *socket, int statusCode, const QJsonDocument &doc)
{
    const QByteArray status = (statusCode == 200) ? "OK"
                            : (statusCode == 400) ? "Bad Request"
                            : (statusCode == 401) ? "Unauthorized"
                            : (statusCode == 403) ? "Forbidden"
                            : (statusCode == 404) ? "Not Found"
                            : (statusCode == 409) ? "Conflict"
                            : (statusCode == 413) ? "Payload Too Large"
                            : (statusCode == 429) ? "Too Many Requests"
                            : (statusCode == 500) ? "Internal Server Error"
                                                  : "Error";
    sendResponse(socket, statusCode, status, "application/json; charset=utf-8", doc.toJson(QJsonDocument::Compact));
}

QString LyricsServer::sanitizeMediaFilename(const QString &rawName)
{
    const QFileInfo fi(rawName);
    const QString ext = fi.suffix().toLower();
    static const QStringList kAllowed = {
        QStringLiteral("png"), QStringLiteral("jpg"), QStringLiteral("jpeg"),
        QStringLiteral("webp"), QStringLiteral("gif"), QStringLiteral("svg"),
        QStringLiteral("mp4"), QStringLiteral("webm")
    };
    if (!kAllowed.contains(ext)) return QString();

    QString base = fi.completeBaseName().toLower();
    QString clean;
    clean.reserve(base.size());
    for (const QChar c : base) {
        if ((c >= QLatin1Char('a') && c <= QLatin1Char('z')) ||
            (c >= QLatin1Char('0') && c <= QLatin1Char('9')) ||
            c == QLatin1Char('-') || c == QLatin1Char('_')) {
            clean.append(c);
        } else if (c.isSpace()) {
            clean.append(QLatin1Char('-'));
        }
    }
    clean = clean.left(40);
    if (clean.isEmpty()) clean = QStringLiteral("fondo");
    const QString randHex = QString::number(QRandomGenerator::system()->generate64(), 16).left(10);
    return QStringLiteral("%1-%2.%3").arg(clean, randHex, ext);
}

QJsonArray LyricsServer::listMediaItems() const
{
    QJsonArray arr;
    QDir dir(mediaDir_);
    const QFileInfoList files = dir.entryInfoList(QDir::Files | QDir::NoDotAndDotDot, QDir::Time);
    for (const QFileInfo &fi : files) {
        const QString ext = fi.suffix().toLower();
        const bool isVid = (ext == QStringLiteral("mp4") || ext == QStringLiteral("webm"));
        const bool isImg = (ext == QStringLiteral("png") || ext == QStringLiteral("jpg") ||
                            ext == QStringLiteral("jpeg") || ext == QStringLiteral("webp") ||
                            ext == QStringLiteral("gif") || ext == QStringLiteral("svg"));
        if (!isVid && !isImg) continue;
        arr.append(QJsonObject{
            {QStringLiteral("name"), fi.fileName()},
            {QStringLiteral("url"), QStringLiteral("/media/") + fi.fileName()},
            {QStringLiteral("kind"), isVid ? QStringLiteral("video") : QStringLiteral("image")},
            {QStringLiteral("sizeBytes"), fi.size()}
        });
    }
    return arr;
}

void LyricsServer::serveFile(QTcpSocket *socket, const QString &filePath, const QString &allowedRootDir, const QString &rangeHeader)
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
    const qint64 totalSize = f.size();
    const QByteArray mime = mimeTypeForPath(canonFile);
    QList<QPair<QByteArray, QByteArray>> baseHeaders = {{"Accept-Ranges", "bytes"}};
    if (allowedRootDir == mediaDir_ || mime == "image/svg+xml") {
        baseHeaders.emplaceBack(QByteArrayLiteral("Content-Security-Policy"),
                                QByteArrayLiteral("default-src 'none'; style-src 'unsafe-inline'; sandbox"));
    }

    // Soporte HTTP Range estricto con 416 Range Not Satisfiable ante rangos inválidos/fuera de límite
    if (!rangeHeader.isEmpty() && rangeHeader.startsWith(QStringLiteral("bytes="), Qt::CaseInsensitive) && totalSize > 0) {
        const QString spec = rangeHeader.mid(6).split(QLatin1Char(',')).first().trimmed();
        const QStringList parts = spec.split(QLatin1Char('-'));
        bool rangeValid = false;
        qint64 start = 0;
        qint64 end = totalSize - 1;
        if (parts.size() == 2) {
            const bool emptyStart = parts[0].isEmpty();
            const bool emptyEnd = parts[1].isEmpty();
            if (!emptyStart || !emptyEnd) {
                bool okStart = emptyStart;
                bool okEnd = emptyEnd;
                if (!emptyStart) start = parts[0].toLongLong(&okStart);
                if (!emptyEnd) end = parts[1].toLongLong(&okEnd);
                if (okStart && okEnd) {
                    if (emptyStart) {
                        if (end > 0) {
                            start = qMax<qint64>(0, totalSize - end);
                            end = totalSize - 1;
                            rangeValid = true;
                        }
                    } else if (start >= 0 && start < totalSize) {
                        if (emptyEnd) end = totalSize - 1;
                        if (end >= start) {
                            end = qMin(end, totalSize - 1);
                            rangeValid = true;
                        }
                    }
                }
            }
        }
        if (!rangeValid) {
            f.close();
            auto errHeaders = baseHeaders;
            errHeaders.emplaceBack(QByteArrayLiteral("Content-Range"), "bytes */" + QByteArray::number(totalSize));
            sendResponse(socket, 416, "Range Not Satisfiable", "text/plain", "Range Not Satisfiable", errHeaders);
            return;
        }
        const qint64 chunkLen = qMin(end - start + 1, kMaxRangeChunkBytes);
        f.seek(start);
        const QByteArray chunk = f.read(chunkLen);
        f.close();
        const QByteArray contentRange = "bytes " + QByteArray::number(start) + "-" +
                                        QByteArray::number(start + chunk.size() - 1) + "/" +
                                        QByteArray::number(totalSize);
        auto rangeHeaders = baseHeaders;
        rangeHeaders.emplaceBack(QByteArrayLiteral("Content-Range"), contentRange);
        sendResponse(socket, 206, "Partial Content", mime, chunk, rangeHeaders);
        return;
    }

    const QByteArray content = f.readAll();
    f.close();
    sendResponse(socket, 200, "OK", mime, content, baseHeaders);
}

QByteArray LyricsServer::mimeTypeForPath(const QString &path)
{
    const QString ext = QFileInfo(path).suffix().toLower();
    if (ext == QStringLiteral("html"))  return "text/html; charset=utf-8";
    if (ext == QStringLiteral("css"))   return "text/css; charset=utf-8";
    if (ext == QStringLiteral("js"))    return "application/javascript; charset=utf-8";
    if (ext == QStringLiteral("json"))  return "application/json; charset=utf-8";
    if (ext == QStringLiteral("png"))   return "image/png";
    if (ext == QStringLiteral("jpg") || ext == QStringLiteral("jpeg")) return "image/jpeg";
    if (ext == QStringLiteral("webp"))  return "image/webp";
    if (ext == QStringLiteral("gif"))   return "image/gif";
    if (ext == QStringLiteral("svg"))   return "image/svg+xml";
    if (ext == QStringLiteral("mp4"))   return "video/mp4";
    if (ext == QStringLiteral("webm"))  return "video/webm";
    if (ext == QStringLiteral("woff2")) return "font/woff2";
    return "application/octet-stream";
}

} // namespace jvera::lyrics
