#pragma once

#include <obs.h>

#include <QCoreApplication>
#include <QDesktopServices>
#include <QDir>
#include <QFile>
#include <QGuiApplication>
#include <QJsonArray>
#include <QJsonObject>
#include <QLabel>
#include <QMetaObject>
#include <QPointer>
#include <QProcess>
#include <QRect>
#include <QScreen>
#include <QSize>
#include <QStandardPaths>
#include <QString>
#include <QThread>
#include <QTimer>
#include <QUrl>
#include <QVBoxLayout>
#include <QWidget>

#include <vector>

namespace jvera::core {

struct MonitorInfo {
    int index = 0;
    QString name;
    QString model;
    int width = 1920;
    int height = 1080;
    int physWidth = 1920;
    int physHeight = 1080;
    int x = 0;
    int y = 0;
    int refreshRate = 60;
    double dpr = 1.0;
    bool isPrimary = false;
    QString label;
};

struct ObsCanvasInfo {
    int baseWidth = 1920;
    int baseHeight = 1080;
    int outWidth = 1920;
    int outHeight = 1080;
    int fps = 60;
    bool isVertical = false;
    QString label;
};

inline QString formatResolutionBadge(int w, int h)
{
    if (h > w) {
        return QStringLiteral("%1×%2 (Vertical 9:16)").arg(w).arg(h);
    }
    if (w >= 3840 && h >= 2160) return QStringLiteral("%1×%2 (4K UHD)").arg(w).arg(h);
    if (w >= 2560 && h >= 1440) return QStringLiteral("%1×%2 (1440p QHD)").arg(w).arg(h);
    if (w >= 1920 && h >= 1080) return QStringLiteral("%1×%2 (1080p Full HD)").arg(w).arg(h);
    if (w >= 1280 && h >= 720)  return QStringLiteral("%1×%2 (720p HD)").arg(w).arg(h);
    return QStringLiteral("%1×%2").arg(w).arg(h);
}

inline QList<MonitorInfo> listConnectedMonitors()
{
    QList<MonitorInfo> result;
    const QList<QScreen *> screens = QGuiApplication::screens();
    QScreen *primary = QGuiApplication::primaryScreen();

    for (int i = 0; i < screens.size(); ++i) {
        QScreen *sc = screens[i];
        if (!sc) continue;
        const QRect geo = sc->geometry();
        const double dpr = sc->devicePixelRatio() > 0.1 ? sc->devicePixelRatio() : 1.0;

        MonitorInfo m;
        m.index = i;
        m.name = sc->name();
        m.model = sc->model().trimmed();
        m.width = geo.width();
        m.height = geo.height();
        m.physWidth = qRound(geo.width() * dpr);
        m.physHeight = qRound(geo.height() * dpr);
        m.x = geo.x();
        m.y = geo.y();
        m.refreshRate = qMax(24, qRound(sc->refreshRate()));
        m.dpr = dpr;
        m.isPrimary = (sc == primary);

        const QString roleTxt = m.isPrimary ? QStringLiteral("Principal") : QStringLiteral("Secundario / Proyector");
        m.label = QStringLiteral("Monitor %1 — %2 @ %3Hz (%4)")
                      .arg(i + 1)
                      .arg(formatResolutionBadge(m.physWidth, m.physHeight))
                      .arg(m.refreshRate)
                      .arg(roleTxt);
        result.append(m);
    }
    return result;
}

inline QJsonArray monitorsToJson()
{
    QJsonArray arr;
    for (const MonitorInfo &m : listConnectedMonitors()) {
        arr.append(QJsonObject{
            {QStringLiteral("index"), m.index},
            {QStringLiteral("number"), m.index + 1},
            {QStringLiteral("name"), m.name},
            {QStringLiteral("model"), m.model},
            {QStringLiteral("width"), m.width},
            {QStringLiteral("height"), m.height},
            {QStringLiteral("physWidth"), m.physWidth},
            {QStringLiteral("physHeight"), m.physHeight},
            {QStringLiteral("x"), m.x},
            {QStringLiteral("y"), m.y},
            {QStringLiteral("refreshRate"), m.refreshRate},
            {QStringLiteral("dpr"), m.dpr},
            {QStringLiteral("isPrimary"), m.isPrimary},
            {QStringLiteral("label"), m.label}
        });
    }
    return arr;
}

inline ObsCanvasInfo detectObsCanvasInfo()
{
    ObsCanvasInfo info;
    obs_video_info ovi{};
    if (obs_get_video_info(&ovi)) {
        if (ovi.base_width > 0 && ovi.base_height > 0) {
            info.baseWidth = static_cast<int>(ovi.base_width);
            info.baseHeight = static_cast<int>(ovi.base_height);
        }
        if (ovi.output_width > 0 && ovi.output_height > 0) {
            info.outWidth = static_cast<int>(ovi.output_width);
            info.outHeight = static_cast<int>(ovi.output_height);
        } else {
            info.outWidth = info.baseWidth;
            info.outHeight = info.baseHeight;
        }
        if (ovi.fps_den > 0) {
            info.fps = qBound(24, static_cast<int>(ovi.fps_num / ovi.fps_den), 120);
        }
    }
    info.isVertical = info.baseHeight > info.baseWidth;
    info.label = formatResolutionBadge(info.baseWidth, info.baseHeight);
    return info;
}

inline QSize resolveTargetResolution(const QString &mode, const ObsCanvasInfo &canvas)
{
    const QString m = mode.trimmed().toLower();
    if (m == QStringLiteral("720p"))     return QSize(1280, 720);
    if (m == QStringLiteral("1080p"))    return QSize(1920, 1080);
    if (m == QStringLiteral("1440p"))    return QSize(2560, 1440);
    if (m == QStringLiteral("4k"))       return QSize(3840, 2160);
    if (m == QStringLiteral("vertical")) return QSize(1080, 1920);
    // "auto": respeta Vertical 4K (2160x3840) y Horizontal 4K (3840x2160) sin aplastar la relación de aspecto
    if (canvas.isVertical) {
        return QSize(qBound(480, canvas.baseWidth, 2160), qBound(640, canvas.baseHeight, 3840));
    }
    return QSize(qBound(640, canvas.baseWidth, 3840), qBound(480, canvas.baseHeight, 2160));
}

namespace detail {
inline std::vector<QPointer<QWidget>> &activeIdentifyBadges()
{
    static std::vector<QPointer<QWidget>> badges;
    return badges;
}

inline void closeAllIdentifyBadges()
{
    auto &badges = activeIdentifyBadges();
    for (const QPointer<QWidget> &b : badges) {
        if (b) {
            b->close();
            b->deleteLater();
        }
    }
    badges.clear();
}

inline bool isAllowedLocalBrowserUrl(const QString &url)
{
    const QUrl u(url.trimmed(), QUrl::StrictMode);
    if (!u.isValid()) return false;
    const QString scheme = u.scheme().toLower();
    if (scheme != QStringLiteral("http") && scheme != QStringLiteral("https")) {
        return false;
    }
    const QString host = u.host().toLower();
    return host == QStringLiteral("127.0.0.1") ||
           host == QStringLiteral("localhost") ||
           host == QStringLiteral("::1");
}
} // namespace detail

// Muestra tarjetas flotantes "MONITOR 1", "MONITOR 2"... de forma acotada (cierra las previas, seguro ante DoS y cierre de OBS)
inline void identifyMonitorsOnScreen(int durationMs = 3000)
{
    auto *app = QCoreApplication::instance();
    if (!app) return;
    if (QThread::currentThread() != app->thread()) {
        QMetaObject::invokeMethod(app, [durationMs]() { identifyMonitorsOnScreen(durationMs); }, Qt::QueuedConnection);
        return;
    }

    static bool quitHookInstalled = false;
    if (!quitHookInstalled) {
        quitHookInstalled = true;
        QObject::connect(app, &QCoreApplication::aboutToQuit, []() {
            detail::closeAllIdentifyBadges();
        });
    }

    // Cerrar cualquier badge anterior para impedir agotamiento de handles USER/GDI
    detail::closeAllIdentifyBadges();

    const QList<QScreen *> screens = QGuiApplication::screens();
    QScreen *primary = QGuiApplication::primaryScreen();

    for (int i = 0; i < screens.size(); ++i) {
        QScreen *sc = screens[i];
        if (!sc) continue;
        const QRect geo = sc->geometry();
        const double dpr = sc->devicePixelRatio() > 0.1 ? sc->devicePixelRatio() : 1.0;
        const int pw = qRound(geo.width() * dpr);
        const int ph = qRound(geo.height() * dpr);

        auto *badge = new QWidget(nullptr, Qt::ToolTip | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint);
        badge->setAttribute(Qt::WA_DeleteOnClose);
        badge->setAttribute(Qt::WA_ShowWithoutActivating);
        badge->setFixedSize(420, 220);
        badge->setStyleSheet(QStringLiteral(
            "QWidget { background-color: #0B1224; border: 4px solid #38BDF8; border-radius: 18px; }"));

        auto *lay = new QVBoxLayout(badge);
        lay->setContentsMargins(20, 18, 20, 18);
        lay->setSpacing(6);

        auto *brand = new QLabel(QStringLiteral("JVERA OBS MULTISUITE — IDENTIFICADOR DE PANTALLA"), badge);
        brand->setAlignment(Qt::AlignCenter);
        brand->setStyleSheet(QStringLiteral("color: #38BDF8; font-size: 11px; font-weight: 800; letter-spacing: 1px; border: none;"));

        auto *numLbl = new QLabel(QStringLiteral("MONITOR %1").arg(i + 1), badge);
        numLbl->setAlignment(Qt::AlignCenter);
        numLbl->setStyleSheet(QStringLiteral("color: #FFFFFF; font-size: 48px; font-weight: 900; border: none;"));

        auto *resLbl = new QLabel(
            QStringLiteral("%1  •  %2Hz  •  %3")
                .arg(formatResolutionBadge(pw, ph))
                .arg(qMax(24, qRound(sc->refreshRate())))
                .arg(sc == primary ? QStringLiteral("PRINCIPAL") : QStringLiteral("SECUNDARIO")),
            badge);
        resLbl->setAlignment(Qt::AlignCenter);
        resLbl->setStyleSheet(QStringLiteral("color: #CBD5E1; font-size: 13px; font-weight: 700; border: none;"));

        lay->addWidget(brand);
        lay->addWidget(numLbl, 1);
        lay->addWidget(resLbl);

        badge->setScreen(sc);
        const int cx = geo.x() + (geo.width() - badge->width()) / 2;
        const int cy = geo.y() + (geo.height() - badge->height()) / 2;
        badge->move(cx, cy);
        badge->show();

        detail::activeIdentifyBadges().push_back(QPointer<QWidget>(badge));
        QTimer::singleShot(qBound(1200, durationMs, 8000), badge, &QWidget::close);
    }
}

// Abre una URL local válida en modo ventana pantalla completa sobre el monitor físico elegido.
// Si allowFallbackToPrimary=false y el monitor secundario solicitado ya no está conectado, retorna false
// en lugar de invadir la pantalla principal donde está OBS Studio.
inline bool openBrowserFullscreenOnMonitor(const QString &url, int monitorIndex, bool allowFallbackToPrimary = false)
{
    if (!detail::isAllowedLocalBrowserUrl(url)) {
        return false;
    }

    const QList<QScreen *> screens = QGuiApplication::screens();
    if (screens.isEmpty()) return QDesktopServices::openUrl(QUrl(url));

    if (monitorIndex < 0 || monitorIndex >= screens.size()) {
        if (!allowFallbackToPrimary) {
            return false;
        }
    }
    const int safeIdx = qBound(0, monitorIndex, screens.size() - 1);
    QScreen *targetScreen = screens[safeIdx];
    const QRect geo = targetScreen->geometry();

#ifdef _WIN32
    const QString pf86 = qEnvironmentVariable("ProgramFiles(x86)", QStringLiteral("C:/Program Files (x86)"));
    const QString pf64 = qEnvironmentVariable("ProgramFiles", QStringLiteral("C:/Program Files"));
    const QString localApp = qEnvironmentVariable("LOCALAPPDATA");

    QStringList candidates = {
        pf86 + QStringLiteral("/Microsoft/Edge/Application/msedge.exe"),
        pf64 + QStringLiteral("/Microsoft/Edge/Application/msedge.exe"),
        pf64 + QStringLiteral("/Google/Chrome/Application/chrome.exe"),
        pf86 + QStringLiteral("/Google/Chrome/Application/chrome.exe")
    };
    if (!localApp.isEmpty()) {
        candidates.append(localApp + QStringLiteral("/Google/Chrome/Application/chrome.exe"));
    }

    QString browserExe;
    for (const QString &p : candidates) {
        if (QFile::exists(p)) { browserExe = p; break; }
    }
    if (!browserExe.isEmpty()) {
        // Perfil aislado por monitor (usa coordenadas físicas si DPR != 1 para evitar desplazamientos DPI)
        const double dpr = targetScreen->devicePixelRatio() > 0.1 ? targetScreen->devicePixelRatio() : 1.0;
        const int winX = qRound(geo.x() * dpr);
        const int winY = qRound(geo.y() * dpr);
        const int winW = qRound(geo.width() * dpr);
        const int winH = qRound(geo.height() * dpr);

        const QString profileDir = QDir::tempPath() + QStringLiteral("/jvera-display-m%1").arg(safeIdx);
        QDir().mkpath(profileDir);
        const QStringList args = {
            QStringLiteral("--user-data-dir=%1").arg(QDir::toNativeSeparators(profileDir)),
            QStringLiteral("--no-first-run"),
            QStringLiteral("--no-default-browser-check"),
            QStringLiteral("--new-window"),
            QStringLiteral("--window-position=%1,%2").arg(winX).arg(winY),
            QStringLiteral("--window-size=%1,%2").arg(winW).arg(winH),
            QStringLiteral("--start-fullscreen"),
            QStringLiteral("--app=%1").arg(url)
        };
        if (QProcess::startDetached(browserExe, args)) {
            return true;
        }
    }
#endif
    return QDesktopServices::openUrl(QUrl(url));
}

} // namespace jvera::core
