#include "overlay-server.hpp"
#include "plugin-macros.hpp"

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

namespace jvera::overlays {

namespace {

constexpr qint64 kMaxRequestBytes = 24 * 1024 * 1024; // 24 MB max (logos, QR, fuentes, Biblias XML/JSON)
constexpr qint64 kIdleSocketTimeoutMs = 90000;        // 90 s para evitar sockets colgados

bool atomicWriteJson(const QString &filePath, const QJsonObject &obj, bool keepBackup)
{
    QDir().mkpath(QFileInfo(filePath).absolutePath());
    if (keepBackup && QFile::exists(filePath)) {
        const QString bak = filePath + QStringLiteral(".bak");
        QFile::remove(bak);
        QFile::copy(filePath, bak);
    }

    QSaveFile f(filePath);
    if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        return false;
    }
    const QByteArray bytes = QJsonDocument(obj).toJson(QJsonDocument::Indented);
    if (f.write(bytes) != bytes.size()) {
        return false;
    }
    return f.commit();
}

bool readJsonObjectFromFile(const QString &filePath, QJsonObject &out)
{
    QFile f(filePath);
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) {
        return false;
    }
    QJsonParseError err{};
    const QJsonDocument doc = QJsonDocument::fromJson(f.readAll(), &err);
    f.close();
    if (err.error != QJsonParseError::NoError || !doc.isObject()) {
        return false;
    }
    out = doc.object();
    return true;
}

} // namespace

OverlayServer::OverlayServer(QObject *parent) : QObject(parent)
{
    netManager_ = new QNetworkAccessManager(this);
    resolveDirectories();
    loadServerConfig();
    loadBiblesIndex();
    loadStateFromDisk();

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
    if (autoCheckUpdates_) {
        QTimer::singleShot(6000, this, [this]() { checkForUpdates(false); });
    }
}

OverlayServer::~OverlayServer()
{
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
    cfg[QStringLiteral("port")] = static_cast<int>(preferredPort_);
    cfg[QStringLiteral("allowLan")] = allowLan_;
    cfg[QStringLiteral("pin")] = accessPin_;
    cfg[QStringLiteral("autoCheckUpdates")] = autoCheckUpdates_;
    cfg[QStringLiteral("skippedUpdateVersion")] = skippedUpdateVersion_;
    atomicWriteJson(serverConfigPath_, cfg, false);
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

void OverlayServer::setLanAccess(bool enabled)
{
    if (allowLan_ == enabled && server_.isListening())
        return;
    allowLan_ = enabled;
    saveServerConfig();
    start();
}

QString OverlayServer::regeneratePin()
{
    accessPin_ = generateSixDigitPin();
    saveServerConfig();
    emit serverStatusChanged();
    return accessPin_;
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
    settings[QStringLiteral("exclusiveByService")] = true; // Reemplaza automaticamente otro LT/Versiculo activo
    settings[QStringLiteral("safeEditMode")] = true;       // No filtra teclas en vivo mientras editas un item EN AIRE
    settings[QStringLiteral("bibleInstantAir")] = true;    // Doble clic / Enter / Sig proyecta versiculos directo en vivo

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
        item[QStringLiteral("name")] = QStringLiteral("Versiculo — Salmos 23:1");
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
            {QStringLiteral("subheading"), QStringLiteral("Prepara tu corazon • Comparte esta transmision")},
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
            {QStringLiteral("messages"), QStringLiteral("Culto de Oracion: Miercoles 19:30h\nReunion de Jovenes: Sabado 18:00h\nEscuela Dominical para ninos todos los domingos 11:00h\nSiguenos en nuestras redes sociales")},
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
            {QStringLiteral("title"), QStringLiteral("Siembra con alegria")},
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

void OverlayServer::saveBiblesIndex() const
{
    atomicWriteJson(biblesIndexPath_, biblesIndex_, true);
}

void OverlayServer::loadStateFromDisk()
{
    QJsonObject loaded;
    if (readJsonObjectFromFile(stateFilePath_, loaded) && loaded.contains(QStringLiteral("items"))) {
        state_ = loaded;
        if (!state_.contains(QStringLiteral("settings"))) {
            state_[QStringLiteral("settings")] = QJsonObject{
                {QStringLiteral("exclusiveByService"), true},
                {QStringLiteral("safeEditMode"), true},
                {QStringLiteral("bibleInstantAir"), true}
            };
        }
        if (!state_.contains(QStringLiteral("userTemplates"))) {
            state_[QStringLiteral("userTemplates")] = QJsonArray();
        }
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
        saveStateToDisk();
        return;
    }

    state_ = buildDefaultState();
    saveStateToDisk();
}

void OverlayServer::saveStateToDisk() const
{
    if (!atomicWriteJson(stateFilePath_, state_, true)) {
        logError("No se pudo guardar atomicamente overlays-state.json");
    }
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

    for (QTcpSocket *s : std::as_const(sseClients_)) {
        s->disconnectFromHost();
        s->deleteLater();
    }
    sseClients_.clear();

    const auto pending = readBuffers_.keys();
    for (QTcpSocket *s : pending) {
        s->disconnectFromHost();
        s->deleteLater();
    }
    readBuffers_.clear();
    socketActivityMs_.clear();

    if (server_.isListening()) {
        server_.close();
    }
    emit clientCountChanged(0);
    emit serverStatusChanged();
}

QString OverlayServer::lanIpAddress() const
{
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
                    return s;
                }
            }
        }
    }
    return QStringLiteral("127.0.0.1");
}

QString OverlayServer::stageUrl() const
{
    return QStringLiteral("http://127.0.0.1:%1/stage").arg(port() ? port() : preferredPort_);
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
    if (!settings.value(QStringLiteral("exclusiveByService")).toBool(true))
        return;

    QString activatedService;
    for (const auto &v : items) {
        const QJsonObject obj = v.toObject();
        if (obj.value(QStringLiteral("id")).toString() == justActivatedId) {
            activatedService = obj.value(QStringLiteral("service")).toString();
            break;
        }
    }

    // Exclusividad automatica para canales que nunca deben superponerse entre si
    const bool isExclusiveChannel = (activatedService == QStringLiteral("lower_third") ||
                                     activatedService == QStringLiteral("scripture") ||
                                     activatedService == QStringLiteral("ticker") ||
                                     activatedService == QStringLiteral("countdown"));
    if (!isExclusiveChannel)
        return;

    for (int i = 0; i < items.size(); ++i) {
        QJsonObject obj = items[i].toObject();
        const QString id = obj.value(QStringLiteral("id")).toString();
        if (id != justActivatedId && obj.value(QStringLiteral("service")).toString() == activatedService &&
            obj.value(QStringLiteral("visible")).toBool(false)) {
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
}

void OverlayServer::syncAutoHideTimers()
{
    // Temporizadores autoritativos en el servidor C++ (inmunes a cambios de escena o multiples Browser Sources)
    const QJsonArray items = state_.value(QStringLiteral("items")).toArray();
    QSet<QString> activeTimedIds;

    for (const auto &v : items) {
        const QJsonObject obj = v.toObject();
        const QString id = obj.value(QStringLiteral("id")).toString();
        const bool visible = obj.value(QStringLiteral("visible")).toBool(false);
        const int autoSec = obj.value(QStringLiteral("animation")).toObject().value(QStringLiteral("autoHideSec")).toInt(0);

        if (visible && autoSec > 0) {
            activeTimedIds.insert(id);
            if (!autoHideTimers_.contains(id)) {
                auto *timer = new QTimer(this);
                timer->setSingleShot(true);
                timer->setInterval(autoSec * 1000);
                connect(timer, &QTimer::timeout, this, [this, id]() {
                    setItemVisibility(id, false);
                });
                autoHideTimers_.insert(id, timer);
                timer->start();
            }
        }
    }

    const auto existingKeys = autoHideTimers_.keys();
    for (const QString &id : existingKeys) {
        if (!activeTimedIds.contains(id)) {
            QTimer *t = autoHideTimers_.take(id);
            t->stop();
            t->deleteLater();
        }
    }
}

void OverlayServer::setState(const QJsonObject &newState, bool persist, bool broadcast)
{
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
    for (const auto &v : items) {
        const QJsonObject o = v.toObject();
        const QString id = o.value(QStringLiteral("id")).toString();
        if (o.value(QStringLiteral("visible")).toBool(false) && !previouslyVisible.contains(id)) {
            applyExclusiveChannelRules(items, id);
            break;
        }
    }
    state_[QStringLiteral("items")] = items;
    state_[QStringLiteral("revision")] = state_.value(QStringLiteral("revision")).toInt(0) + 1;
    state_[QStringLiteral("updatedAtMs")] = QDateTime::currentMSecsSinceEpoch();

    syncAutoHideTimers();

    if (persist) {
        saveStateToDisk();
    }
    if (broadcast) {
        broadcastStateSse();
    }
    emit stateUpdated();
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

void OverlayServer::hideAllItems()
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
    setState(copy, true, true);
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

bool OverlayServer::isRequestAuthorized(const QTcpSocket *socket, const HttpRequest &req) const
{
    // Conexiones locales desde la propia PC de OBS siempre son confiables
    if (isPeerLoopback(socket)) {
        return true;
    }
    if (!allowLan_) {
        return false;
    }
    // Conexiones desde red Wi-Fi (tablet/laptop) exigen el PIN de 6 digitos
    const QString headerPin = req.headers.value(QStringLiteral("x-jvera-pin")).trimmed();
    const QString queryPin = extractQueryParam(req.query, QStringLiteral("pin"));
    return (!accessPin_.isEmpty() && (headerPin == accessPin_ || queryPin == accessPin_));
}

void OverlayServer::onNewConnection()
{
    while (QTcpSocket *socket = server_.nextPendingConnection()) {
        readBuffers_.insert(socket, QByteArray());
        socketActivityMs_.insert(socket, QDateTime::currentMSecsSinceEpoch());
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

    socketActivityMs_.insert(socket, QDateTime::currentMSecsSinceEpoch());
    QByteArray &buf = readBuffers_[socket];
    buf.append(socket->readAll());

    if (buf.size() > kMaxRequestBytes) {
        sendResponse(socket, 413, "Payload Too Large", "text/plain", "Archivo demasiado grande (max 24 MB).");
        socket->disconnectFromHost();
        return;
    }

    const int headerEnd = buf.indexOf("\r\n\r\n");
    if (headerEnd < 0)
        return;

    const QByteArray headerPart = buf.left(headerEnd);
    const QList<QByteArray> lines = headerPart.split('\n');
    if (lines.isEmpty())
        return;

    const QList<QByteArray> reqLine = lines.first().trimmed().split(' ');
    if (reqLine.size() < 2) {
        sendResponse(socket, 400, "Bad Request", "text/plain", "Bad Request");
        socket->disconnectFromHost();
        return;
    }

    HttpRequest req;
    req.method = QString::fromLatin1(reqLine[0]).toUpper();
    const QString rawTarget = QString::fromUtf8(reqLine[1]);
    const int qIdx = rawTarget.indexOf(QLatin1Char('?'));
    if (qIdx >= 0) {
        req.path = QUrl::fromPercentEncoding(rawTarget.left(qIdx).toUtf8());
        req.query = rawTarget.mid(qIdx + 1);
    } else {
        req.path = QUrl::fromPercentEncoding(rawTarget.toUtf8());
    }

    qint64 contentLength = 0;
    for (int i = 1; i < lines.size(); ++i) {
        const QByteArray line = lines[i].trimmed();
        const int colon = line.indexOf(':');
        if (colon > 0) {
            const QString k = QString::fromLatin1(line.left(colon)).trimmed().toLower();
            const QString v = QString::fromUtf8(line.mid(colon + 1)).trimmed();
            req.headers.insert(k, v);
            if (k == QStringLiteral("content-length")) {
                bool ok = false;
                contentLength = v.toLongLong(&ok);
                if (!ok || contentLength < 0 || contentLength > kMaxRequestBytes) {
                    sendResponse(socket, 400, "Bad Request", "text/plain", "Content-Length invalido.");
                    socket->disconnectFromHost();
                    return;
                }
            }
        }
    }

    const qint64 bodyStart = headerEnd + 4;
    if (buf.size() < bodyStart + contentLength) {
        return; // Esperar resto del cuerpo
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
        serveFile(socket, webRootDir_ + QStringLiteral("/studio.html"));
        return;
    }
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/stage")) {
        if (!isRequestAuthorized(socket, req)) {
            sendResponse(socket, 401, "Unauthorized", "text/plain", "PIN requerido.");
            return;
        }
        serveFile(socket, webRootDir_ + QStringLiteral("/stage.html"));
        return;
    }

    // Verificacion de PIN para pantalla de acceso en tablet Wi-Fi
    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/auth-check")) {
        const bool ok = isRequestAuthorized(socket, req);
        sendJson(socket, ok ? 200 : 401,
                 QJsonDocument(QJsonObject{
                     {QStringLiteral("authorized"), ok},
                     {QStringLiteral("local"), isPeerLoopback(socket)}
                 }));
        return;
    }

    // Proteger /events y toda la /api/* con PIN en conexiones LAN
    if (req.path == QStringLiteral("/events") || req.path.startsWith(QStringLiteral("/api/"))) {
        if (!isRequestAuthorized(socket, req)) {
            sendJson(socket, 401, QJsonDocument(QJsonObject{
                {QStringLiteral("error"), QStringLiteral("PIN de acceso requerido para control por Wi-Fi.")},
                {QStringLiteral("authRequired"), true}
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
            QJsonObject payload = state_;
            payload[QStringLiteral("assets")] = listLocalAssets();
            payload[QStringLiteral("biblesInfo")] = buildBiblesPayload();
            payload[QStringLiteral("updateInfo")] = updateInfo_;
            sendJson(socket, 200, QJsonDocument(payload));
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
            nextState.remove(QStringLiteral("assets"));
            nextState.remove(QStringLiteral("biblesInfo"));
            setState(nextState, true, true);
            sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}, {QStringLiteral("revision"), state_.value(QStringLiteral("revision"))}}));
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

            int verseCount = 0;
            for (const auto &bv : books) {
                const QJsonArray chs = bv.toObject().value(QStringLiteral("c")).toArray();
                for (const auto &cv : chs) {
                    verseCount += cv.toArray().size();
                }
            }

            QJsonObject bibleDoc;
            bibleDoc[QStringLiteral("version")] = version.isEmpty() ? slug.toUpper() : version;
            bibleDoc[QStringLiteral("title")] = title.isEmpty() ? bibleDoc[QStringLiteral("version")].toString() : title;
            bibleDoc[QStringLiteral("language")] = language;
            bibleDoc[QStringLiteral("license")] = license;
            bibleDoc[QStringLiteral("books")] = books;

            if (!atomicWriteJson(filePath, bibleDoc, false)) {
                sendJson(socket, 500, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("No se pudo guardar la Biblia en disco.")}}));
                return;
            }

            QJsonArray idxItems = biblesIndex_.value(QStringLiteral("items")).toArray();
            QJsonObject meta;
            meta[QStringLiteral("id")] = slug;
            meta[QStringLiteral("version")] = bibleDoc[QStringLiteral("version")];
            meta[QStringLiteral("title")] = bibleDoc[QStringLiteral("title")];
            meta[QStringLiteral("language")] = language;
            meta[QStringLiteral("license")] = license;
            meta[QStringLiteral("fileName")] = fileName;
            meta[QStringLiteral("bookCount")] = books.size();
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
            saveBiblesIndex();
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
                    // Actualizar tambien metadata dentro del JSON guardado
                    const QString fpath = biblesDir_ + QLatin1Char('/') + m.value(QStringLiteral("fileName")).toString();
                    QJsonObject bdoc;
                    if (readJsonObjectFromFile(fpath, bdoc)) {
                        bdoc[QStringLiteral("version")] = m[QStringLiteral("version")];
                        bdoc[QStringLiteral("title")] = m[QStringLiteral("title")];
                        atomicWriteJson(fpath, bdoc, false);
                    }
                    break;
                }
            }
            biblesIndex_[QStringLiteral("items")] = idxItems;
        }
        saveBiblesIndex();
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
        QJsonArray idxItems = biblesIndex_.value(QStringLiteral("items")).toArray();
        QJsonArray nextItems;
        for (const auto &v : idxItems) {
            const QJsonObject m = v.toObject();
            if (m.value(QStringLiteral("id")).toString() == id) {
                const QString fn = sanitizeFilename(m.value(QStringLiteral("fileName")).toString());
                if (!fn.isEmpty()) QFile::remove(biblesDir_ + QLatin1Char('/') + fn);
            } else {
                nextItems.append(m);
            }
        }
        biblesIndex_[QStringLiteral("items")] = nextItems;
        if (biblesIndex_.value(QStringLiteral("defaultBibleId")).toString() == id) {
            biblesIndex_[QStringLiteral("defaultBibleId")] = QStringLiteral("rvr1909");
        }
        saveBiblesIndex();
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

    // Endpoints simples para Stream Deck / Bitfocus Companion
    if ((req.method == QStringLiteral("GET") || req.method == QStringLiteral("POST")) &&
        req.path == QStringLiteral("/api/clear")) {
        hideAllItems();
        sendJson(socket, 200, QJsonDocument(QJsonObject{{QStringLiteral("ok"), true}}));
        return;
    }

    if ((req.method == QStringLiteral("GET") || req.method == QStringLiteral("POST")) &&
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

    if ((req.method == QStringLiteral("GET") || req.method == QStringLiteral("POST")) &&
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
            if (rawBytes.isEmpty()) {
                sendJson(socket, 400, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Archivo vacio")}}));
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
        const QString fullPath = assetsDir_ + QLatin1Char('/') + safeName;
        QFile::remove(fullPath);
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

    if (req.method == QStringLiteral("GET") && req.path == QStringLiteral("/api/info")) {
        QJsonObject info;
        info[QStringLiteral("version")] = QString::fromUtf8(JVERA_OVERLAYS_VERSION);
        info[QStringLiteral("port")] = static_cast<int>(port());
        info[QStringLiteral("allowLan")] = allowLan_;
        info[QStringLiteral("stageUrl")] = stageUrl();
        info[QStringLiteral("studioLocalUrl")] = studioLocalUrl();
        info[QStringLiteral("studioLanUrl")] = studioLanUrl();
        if (isPeerLoopback(socket)) {
            info[QStringLiteral("pin")] = accessPin_;
            info[QStringLiteral("studioLanAuthUrl")] = studioLanAuthenticatedUrl();
        }
        info[QStringLiteral("clients")] = sseClients_.size();
        info[QStringLiteral("offline")] = true;
        info[QStringLiteral("author")] = QStringLiteral("Juan Vera — Juda Services");
        info[QStringLiteral("websiteUrl")] = QStringLiteral("https://judaservices.com");
        info[QStringLiteral("githubUrl")] = QStringLiteral("https://github.com/") + QString::fromUtf8(JVERA_GITHUB_REPO);
        info[QStringLiteral("updateInfo")] = updateInfo_;
        sendJson(socket, 200, QJsonDocument(info));
        return;
    }

    // Archivos de Biblias instaladas localmente (/bibles/...)
    if (req.method == QStringLiteral("GET") && req.path.startsWith(QStringLiteral("/bibles/"))) {
        const QString rel = sanitizeFilename(req.path.mid(8));
        serveFile(socket, biblesDir_ + QLatin1Char('/') + rel);
        return;
    }

    // Archivos subidos locales (/assets/...)
    if (req.method == QStringLiteral("GET") && req.path.startsWith(QStringLiteral("/assets/"))) {
        const QString rel = sanitizeFilename(req.path.mid(8));
        serveFile(socket, assetsDir_ + QLatin1Char('/') + rel);
        return;
    }

    // Archivos estaticos web (/templates-catalog.js, /fonts/*.woff2, /bible-rvr1909.json, etc.)
    if (req.method == QStringLiteral("GET")) {
        QString rel = req.path;
        while (rel.startsWith(QLatin1Char('/')))
            rel.remove(0, 1);
        if (rel.contains(QStringLiteral("..")) || rel.contains(QLatin1Char('\\'))) {
            sendResponse(socket, 403, "Forbidden", "text/plain", "Forbidden");
            return;
        }
        serveFile(socket, webRootDir_ + QLatin1Char('/') + rel);
        return;
    }

    sendResponse(socket, 404, "Not Found", "text/plain", "Not Found");
}

void OverlayServer::handleSseUpgrade(QTcpSocket *socket)
{
    readBuffers_.remove(socket);
    socketActivityMs_.remove(socket);
    sseClients_.append(socket);
    emit clientCountChanged(sseClients_.size());

    QByteArray hdr;
    hdr += "HTTP/1.1 200 OK\r\n";
    hdr += "Content-Type: text/event-stream; charset=utf-8\r\n";
    hdr += "Cache-Control: no-cache, no-transform\r\n";
    hdr += "Connection: keep-alive\r\n\r\n";
    socket->write(hdr);

    QJsonObject payload = state_;
    payload[QStringLiteral("assets")] = listLocalAssets();
    payload[QStringLiteral("biblesInfo")] = buildBiblesPayload();
    payload[QStringLiteral("updateInfo")] = updateInfo_;
    const QByteArray data = QJsonDocument(payload).toJson(QJsonDocument::Compact);
    socket->write("event: state\ndata: " + data + "\n\n");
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

    connect(reply, &QNetworkReply::finished, this, [this, safeSock, reply]() {
        reply->deleteLater();
        if (!safeSock)
            return;
        if (reply->error() != QNetworkReply::NoError) {
            sendJson(safeSock, 502, QJsonDocument(QJsonObject{
                {QStringLiteral("error"), QStringLiteral("Error al descargar Biblia (verifica conexion a internet): ") + reply->errorString()}
            }));
            return;
        }
        const QByteArray data = reply->readAll();
        if (data.isEmpty()) {
            sendJson(safeSock, 502, QJsonDocument(QJsonObject{{QStringLiteral("error"), QStringLiteral("Respuesta vacia del servidor remoto.")}}));
            return;
        }
        sendResponse(safeSock, 200, "OK", "application/xml; charset=utf-8", data);
    });
}

void OverlayServer::broadcastStateSse()
{
    if (sseClients_.isEmpty())
        return;

    QJsonObject payload = state_;
    payload[QStringLiteral("assets")] = listLocalAssets();
    payload[QStringLiteral("biblesInfo")] = buildBiblesPayload();
    payload[QStringLiteral("updateInfo")] = updateInfo_;
    const QByteArray msg = "event: state\ndata: " + QJsonDocument(payload).toJson(QJsonDocument::Compact) + "\n\n";

    for (QTcpSocket *s : std::as_const(sseClients_)) {
        if (s->state() == QAbstractSocket::ConnectedState) {
            s->write(msg);
            s->flush();
        }
    }
}

void OverlayServer::sendSseKeepAlive()
{
    for (QTcpSocket *s : std::as_const(sseClients_)) {
        if (s->state() == QAbstractSocket::ConnectedState) {
            s->write(": ping\n\n");
            s->flush();
        }
    }

    // Limpiar sockets HTTP inactivos/colgados (>90 s) para evitar fugas
    const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
    const auto sockets = socketActivityMs_.keys();
    for (QTcpSocket *s : sockets) {
        if (nowMs - socketActivityMs_.value(s, nowMs) > kIdleSocketTimeoutMs) {
            socketActivityMs_.remove(s);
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
                            : (statusCode == 401) ? "Unauthorized"
                            : (statusCode == 400) ? "Bad Request"
                                                  : "Error";
    sendResponse(socket, statusCode, status, "application/json; charset=utf-8", doc.toJson(QJsonDocument::Compact));
}

void OverlayServer::serveFile(QTcpSocket *socket, const QString &filePath)
{
    QFile f(filePath);
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) {
        sendResponse(socket, 404, "Not Found", "text/plain; charset=utf-8", "Archivo no encontrado.");
        return;
    }
    const QByteArray content = f.readAll();
    f.close();
    sendResponse(socket, 200, "OK", mimeTypeForPath(filePath), content);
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
