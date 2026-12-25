#include "ui/overlays-dock.hpp"
#include "plugin-macros.hpp"

#include <obs-frontend-api.h>
#include <obs-module.h>

#include <QClipboard>
#include <QDesktopServices>
#include <QFrame>
#include <QGuiApplication>
#include <QHBoxLayout>
#include <QMessageBox>
#include <QUrl>

namespace jvera::overlays::ui {

namespace {

QString serviceBadgeLabel(const QString &service)
{
    if (service == QStringLiteral("lower_third")) return QStringLiteral("LT");
    if (service == QStringLiteral("scripture"))   return QStringLiteral("BIBLIA");
    if (service == QStringLiteral("countdown"))   return QStringLiteral("RELOJ");
    if (service == QStringLiteral("ticker"))      return QStringLiteral("CINTILLO");
    if (service == QStringLiteral("bug"))         return QStringLiteral("MOSCA");
    if (service == QStringLiteral("giving"))      return QStringLiteral("QR");
    return QStringLiteral("OVL");
}

QString serviceAccentHex(const QString &service)
{
    if (service == QStringLiteral("lower_third")) return QStringLiteral("#2563EB");
    if (service == QStringLiteral("scripture"))   return QStringLiteral("#D97706");
    if (service == QStringLiteral("countdown"))   return QStringLiteral("#0EA5E9");
    if (service == QStringLiteral("ticker"))      return QStringLiteral("#7C3AED");
    if (service == QStringLiteral("bug"))         return QStringLiteral("#DC2626");
    if (service == QStringLiteral("giving"))      return QStringLiteral("#059669");
    return QStringLiteral("#64748B");
}

} // namespace

OverlaysDock::OverlaysDock(OverlayServer *server, QWidget *parent)
    : QWidget(parent), server_(server)
{
    setObjectName(QStringLiteral("JveraOverlaysDock"));
    setMinimumWidth(320);
    setStyleSheet(QStringLiteral(R"(
        QWidget#JveraOverlaysDock {
            background-color: #161922;
            color: #F1F5F9;
            font-family: "Segoe UI", sans-serif;
            font-size: 12px;
        }
        QFrame#Card {
            background-color: #1E2330;
            border: 1px solid #2D3548;
            border-radius: 11px;
        }
        QPushButton#PrimaryBtn {
            background-color: #2563EB;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 9px 12px;
            font-weight: 700;
            font-size: 12px;
        }
        QPushButton#PrimaryBtn:hover { background-color: #1D4ED8; }
        QPushButton#GreenBtn {
            background-color: #16A34A;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 8px 12px;
            font-weight: 700;
            font-size: 12px;
        }
        QPushButton#GreenBtn:hover { background-color: #15803D; }
        QPushButton#RedBtn {
            background-color: #DC2626;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 8px 12px;
            font-weight: 700;
            font-size: 12px;
        }
        QPushButton#RedBtn:hover { background-color: #B91C1C; }
        QPushButton#GhostBtn {
            background-color: #232938;
            color: #CBD5E1;
            border: 1px solid #323B4F;
            border-radius: 7px;
            padding: 6px 10px;
            font-size: 11px;
            font-weight: 600;
        }
        QPushButton#GhostBtn:hover { background-color: #2E364A; color: #FFFFFF; }
        QPushButton#GhostBtn:disabled { color: #64748B; background-color: #181D29; }
        QCheckBox { color: #E2E8F0; font-size: 11px; font-weight: 600; spacing: 7px; }
        QScrollArea { border: none; background: transparent; }
    )"));

    buildUi();
    refreshStatus();
    rebuildQuickList();

    connect(server_, &OverlayServer::serverStatusChanged, this, &OverlaysDock::refreshStatus);
    connect(server_, &OverlayServer::clientCountChanged, this, [this](int) { refreshStatus(); });
    connect(server_, &OverlayServer::stateUpdated, this, [this]() {
        refreshStatus();
        rebuildQuickList();
    });
    connect(server_, &OverlayServer::updateInfoChanged, this, &OverlaysDock::onUpdateInfoChanged);
}

void OverlaysDock::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(10, 10, 10, 10);
    root->setSpacing(9);

    // 1. Cabecera de estado y seguridad de red Wi-Fi
    auto *hdrCard = new QFrame(this);
    hdrCard->setObjectName(QStringLiteral("Card"));
    auto *hl = new QVBoxLayout(hdrCard);
    hl->setContentsMargins(12, 10, 12, 10);
    hl->setSpacing(6);

    auto *topRow = new QHBoxLayout();
    statusDot_ = new QLabel(QStringLiteral("●"), hdrCard);
    statusDot_->setStyleSheet(QStringLiteral("font-size: 15px; color: #22C55E;"));
    statusTitle_ = new QLabel(QStringLiteral("MOTOR OFFLINE LISTO"), hdrCard);
    statusTitle_->setStyleSheet(QStringLiteral("font-size: 13px; font-weight: 700; color: #F8FAFC;"));
    topRow->addWidget(statusDot_);
    topRow->addWidget(statusTitle_, 1);
    hl->addLayout(topRow);

    statusSub_ = new QLabel(hdrCard);
    statusSub_->setStyleSheet(QStringLiteral("font-size: 11px; color: #94A3B8;"));
    statusSub_->setWordWrap(true);
    hl->addWidget(statusSub_);

    lanToggleCheck_ = new QCheckBox(
        QStringLiteral("Permitir control desde Tablet / Laptop en Wi-Fi (con PIN)"),
        hdrCard);
    lanToggleCheck_->setCursor(Qt::PointingHandCursor);
    connect(lanToggleCheck_, &QCheckBox::toggled, this, [this](bool on) {
        if (server_)
            server_->setLanAccess(on);
    });
    hl->addWidget(lanToggleCheck_);

    auto *pinRow = new QHBoxLayout();
    pinRow->setSpacing(6);
    pinBadgeLabel_ = new QLabel(hdrCard);
    pinBadgeLabel_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #11151E; color: #93C5FD; border: 1px solid #263044; "
        "border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 700; }"));
    pinBadgeLabel_->setTextInteractionFlags(Qt::TextSelectableByMouse);
    pinRow->addWidget(pinBadgeLabel_, 1);

    regenPinBtn_ = new QPushButton(QStringLiteral("🔄 PIN"), hdrCard);
    regenPinBtn_->setObjectName(QStringLiteral("GhostBtn"));
    regenPinBtn_->setCursor(Qt::PointingHandCursor);
    regenPinBtn_->setToolTip(QStringLiteral("Genera un nuevo PIN de 6 digitos para control Wi-Fi."));
    connect(regenPinBtn_, &QPushButton::clicked, this, [this]() {
        if (server_)
            server_->regeneratePin();
    });
    pinRow->addWidget(regenPinBtn_);
    hl->addLayout(pinRow);

    root->addWidget(hdrCard);

    // 1b. Banner discreto de actualizacion disponible (se oculta automaticamente en vivo / con overlays activos)
    updateBanner_ = new QFrame(this);
    updateBanner_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #162921; border: 1px solid #22C55E; border-radius: 9px; }"));
    auto *ubL = new QVBoxLayout(updateBanner_);
    ubL->setContentsMargins(10, 8, 10, 8);
    ubL->setSpacing(6);

    auto *ubTop = new QHBoxLayout();
    updateBannerLabel_ = new QLabel(updateBanner_);
    updateBannerLabel_->setStyleSheet(QStringLiteral("font-size: 11px; font-weight: 700; color: #86EFAC; border: none;"));
    updateBannerLabel_->setWordWrap(true);
    ubTop->addWidget(updateBannerLabel_, 1);

    auto *dismissBtn = new QPushButton(QStringLiteral("✕"), updateBanner_);
    dismissBtn->setCursor(Qt::PointingHandCursor);
    dismissBtn->setFixedSize(22, 22);
    dismissBtn->setStyleSheet(QStringLiteral("QPushButton { background: transparent; color: #86EFAC; border: none; font-weight: 700; }"));
    connect(dismissBtn, &QPushButton::clicked, this, [this]() {
        updateBannerDismissed_ = true;
        refreshUpdateBannerVisibility();
    });
    ubTop->addWidget(dismissBtn);
    ubL->addLayout(ubTop);

    auto *ubBtns = new QHBoxLayout();
    ubBtns->setSpacing(6);
    auto *dlBtn = new QPushButton(QStringLiteral("⬇ Descargar .exe"), updateBanner_);
    dlBtn->setCursor(Qt::PointingHandCursor);
    dlBtn->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 6px; padding: 4px 10px; font-size: 11px; font-weight: 700; }"
        "QPushButton:hover { background-color: #15803D; }"));
    connect(dlBtn, &QPushButton::clicked, this, [this]() {
        if (!server_) return;
        const QJsonObject u = server_->updateInfo();
        const QString url = u.value(QStringLiteral("installerDownloadUrl")).toString().isEmpty()
                                ? u.value(QStringLiteral("releasePageUrl")).toString()
                                : u.value(QStringLiteral("installerDownloadUrl")).toString();
        if (!url.isEmpty()) QDesktopServices::openUrl(QUrl(url));
    });
    auto *notesBtn = new QPushButton(QStringLiteral("Ver novedades"), updateBanner_);
    notesBtn->setObjectName(QStringLiteral("GhostBtn"));
    notesBtn->setCursor(Qt::PointingHandCursor);
    connect(notesBtn, &QPushButton::clicked, this, [this]() {
        if (!server_) return;
        const QString url = server_->updateInfo().value(QStringLiteral("releasePageUrl")).toString();
        if (!url.isEmpty()) QDesktopServices::openUrl(QUrl(url));
    });
    ubBtns->addWidget(dlBtn);
    ubBtns->addWidget(notesBtn);
    ubBtns->addStretch(1);
    ubL->addLayout(ubBtns);
    updateBanner_->setVisible(false);
    root->addWidget(updateBanner_);

    // 2. Acciones principales
    openStudioBtn_ = new QPushButton(QStringLiteral("🎨  Abrir Estudio Visual (180 Plantillas + Biblia)"), this);
    openStudioBtn_->setObjectName(QStringLiteral("PrimaryBtn"));
    openStudioBtn_->setCursor(Qt::PointingHandCursor);
    openStudioBtn_->setMinimumHeight(38);
    connect(openStudioBtn_, &QPushButton::clicked, this, &OverlaysDock::onOpenExternalStudio);
    root->addWidget(openStudioBtn_);

    addToObsBtn_ = new QPushButton(QStringLiteral("➕  Agregar Capa a Escena Actual de OBS"), this);
    addToObsBtn_->setObjectName(QStringLiteral("GreenBtn"));
    addToObsBtn_->setCursor(Qt::PointingHandCursor);
    addToObsBtn_->setMinimumHeight(34);
    connect(addToObsBtn_, &QPushButton::clicked, this, &OverlaysDock::onAddBrowserSourceToObs);
    root->addWidget(addToObsBtn_);

    auto *copyRow = new QHBoxLayout();
    copyRow->setSpacing(6);
    auto *copyObsBtn = new QPushButton(QStringLiteral("📋 URL OBS"), this);
    copyObsBtn->setObjectName(QStringLiteral("GhostBtn"));
    copyObsBtn->setCursor(Qt::PointingHandCursor);
    connect(copyObsBtn, &QPushButton::clicked, this, &OverlaysDock::onCopyStageUrl);

    copyLanBtn_ = new QPushButton(QStringLiteral("📱 Enlace Tablet"), this);
    copyLanBtn_->setObjectName(QStringLiteral("GhostBtn"));
    copyLanBtn_->setCursor(Qt::PointingHandCursor);
    connect(copyLanBtn_, &QPushButton::clicked, this, &OverlaysDock::onCopyLanUrl);

    auto *assetsBtn = new QPushButton(QStringLiteral("📁 Recursos"), this);
    assetsBtn->setObjectName(QStringLiteral("GhostBtn"));
    assetsBtn->setCursor(Qt::PointingHandCursor);
    connect(assetsBtn, &QPushButton::clicked, this, &OverlaysDock::onOpenAssetsFolder);

    copyRow->addWidget(copyObsBtn, 1);
    copyRow->addWidget(copyLanBtn_, 1);
    copyRow->addWidget(assetsBtn);
    root->addLayout(copyRow);

    // 3. Control rapido EN VIVO dentro de OBS
    auto *quickHdr = new QHBoxLayout();
    auto *qlbl = new QLabel(QStringLiteral("CONTROL RAPIDO (Atajos en Ajustes > OBS)"), this);
    qlbl->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 700; color: #94A3B8;"));
    quickHdr->addWidget(qlbl, 1);

    hideAllBtn_ = new QPushButton(QStringLiteral("■ Ocultar Todo"), this);
    hideAllBtn_->setObjectName(QStringLiteral("RedBtn"));
    hideAllBtn_->setCursor(Qt::PointingHandCursor);
    hideAllBtn_->setMinimumHeight(26);
    connect(hideAllBtn_, &QPushButton::clicked, this, [this]() {
        if (server_)
            server_->hideAllItems();
    });
    quickHdr->addWidget(hideAllBtn_);
    root->addLayout(quickHdr);

    scrollArea_ = new QScrollArea(this);
    scrollArea_->setWidgetResizable(true);
    scrollArea_->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);

    listContainer_ = new QWidget(scrollArea_);
    listContainer_->setStyleSheet(QStringLiteral("background: transparent;"));
    listLayout_ = new QVBoxLayout(listContainer_);
    listLayout_->setContentsMargins(0, 0, 2, 0);
    listLayout_->setSpacing(7);
    listLayout_->addStretch(1);

    scrollArea_->setWidget(listContainer_);
    root->addWidget(scrollArea_, 1);

    // 4. Pie discreto: creditos Juan Vera / Juda Services + comprobar actualizaciones
    auto *footRow = new QHBoxLayout();
    footRow->setSpacing(6);
    auto *creditLbl = new QLabel(
        QStringLiteral("v%1  •  por <a href=\"https://judaservices.com\" style=\"color:#60A5FA;text-decoration:none;font-weight:700;\">Juan Vera · JudaServices.com</a>")
            .arg(QString::fromUtf8(JVERA_OVERLAYS_VERSION)),
        this);
    creditLbl->setOpenExternalLinks(true);
    creditLbl->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #94A3B8;"));
    footRow->addWidget(creditLbl, 1);

    auto *checkUpdBtn = new QPushButton(QStringLiteral("🔄 Updates"), this);
    checkUpdBtn->setObjectName(QStringLiteral("GhostBtn"));
    checkUpdBtn->setCursor(Qt::PointingHandCursor);
    checkUpdBtn->setToolTip(QStringLiteral("Buscar nuevas versiones en GitHub Releases (actualizacion limpia sin borrar tus datos)."));
    connect(checkUpdBtn, &QPushButton::clicked, this, [this]() {
        if (server_) server_->checkForUpdates(true);
    });
    footRow->addWidget(checkUpdBtn);
    root->addLayout(footRow);
}

void OverlaysDock::refreshStatus()
{
    if (!server_)
        return;

    const auto items = server_->quickItems();
    int liveCount = 0;
    for (const auto &it : items) {
        if (it.visible)
            liveCount++;
    }

    lanToggleCheck_->blockSignals(true);
    lanToggleCheck_->setChecked(server_->allowLan());
    lanToggleCheck_->blockSignals(false);

    if (server_->isRunning()) {
        statusDot_->setStyleSheet(liveCount > 0
                                      ? QStringLiteral("font-size: 15px; color: #22C55E;")
                                      : QStringLiteral("font-size: 15px; color: #38BDF8;"));
        statusTitle_->setText(
            liveCount > 0
                ? QStringLiteral("EN AIRE • %1 overlay(s) visibles").arg(liveCount)
                : QStringLiteral("MOTOR OFFLINE ACTIVO • :%1").arg(server_->port()));
        statusSub_->setText(
            QStringLiteral("%1 • %2 pantalla(s) conectada(s) • 180 plantillas")
                .arg(server_->allowLan() ? QStringLiteral("📡 Wi-Fi con PIN") : QStringLiteral("🔒 Solo este PC"))
                .arg(server_->connectedSseClients()));

        if (server_->allowLan()) {
            pinBadgeLabel_->setText(QStringLiteral("🔐 PIN Wi-Fi: %1  •  %2")
                                        .arg(server_->accessPin(), server_->studioLanUrl()));
            pinBadgeLabel_->setStyleSheet(QStringLiteral(
                "QLabel { background-color: #142B22; color: #86EFAC; border: 1px solid #22C55E; "
                "border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 700; }"));
        } else {
            pinBadgeLabel_->setText(QStringLiteral("🔒 Acceso Wi-Fi desactivado (solo 127.0.0.1)"));
            pinBadgeLabel_->setStyleSheet(QStringLiteral(
                "QLabel { background-color: #11151E; color: #94A3B8; border: 1px solid #263044; "
                "border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 600; }"));
        }
        regenPinBtn_->setEnabled(server_->allowLan());
        copyLanBtn_->setEnabled(server_->allowLan());
    } else {
        statusDot_->setStyleSheet(QStringLiteral("font-size: 15px; color: #EF4444;"));
        statusTitle_->setText(QStringLiteral("SERVIDOR DETENIDO"));
        statusSub_->setText(QStringLiteral("No se pudo iniciar el puerto local."));
        pinBadgeLabel_->setText(QStringLiteral("Sin puerto asignado"));
    }

    hideAllBtn_->setEnabled(liveCount > 0);
    refreshUpdateBannerVisibility();
}

void OverlaysDock::onUpdateInfoChanged(bool manualRequest)
{
    if (!server_)
        return;
    const QJsonObject u = server_->updateInfo();
    const bool hasUpd = u.value(QStringLiteral("hasUpdate")).toBool(false);
    const QString latest = u.value(QStringLiteral("latestVersion")).toString();
    const QString cur = u.value(QStringLiteral("currentVersion")).toString();
    const QString err = u.value(QStringLiteral("error")).toString();

    if (hasUpd) {
        updateBannerDismissed_ = false;
        updateBannerLabel_->setText(
            QStringLiteral("✨ Nueva version disponible: v%1 (tienes v%2)").arg(latest, cur));
    }
    refreshUpdateBannerVisibility();

    if (manualRequest && !obs_frontend_streaming_active()) {
        if (!err.isEmpty()) {
            QMessageBox::warning(this, QStringLiteral("Comprobar actualizaciones"), err);
        } else if (hasUpd) {
            const auto ans = QMessageBox::information(
                this,
                QStringLiteral("Nueva version disponible — v%1").arg(latest),
                QStringLiteral("Hay una nueva version de JVERA OBS MultiSuite disponible (v%1).\n\n"
                               "Actualizacion limpia: cierra OBS y ejecuta el nuevo instalador .exe. "
                               "Reemplazara los archivos del programa sin dejar basura y conservara tus canales, plantillas propias y Biblias instaladas.\n\n"
                               "¿Deseas abrir la descarga ahora?").arg(latest),
                QMessageBox::Yes | QMessageBox::No,
                QMessageBox::Yes);
            if (ans == QMessageBox::Yes) {
                const QString url = u.value(QStringLiteral("installerDownloadUrl")).toString().isEmpty()
                                        ? u.value(QStringLiteral("releasePageUrl")).toString()
                                        : u.value(QStringLiteral("installerDownloadUrl")).toString();
                if (!url.isEmpty()) QDesktopServices::openUrl(QUrl(url));
            }
        } else {
            QMessageBox::information(
                this,
                QStringLiteral("Estas al dia"),
                QStringLiteral("Ya tienes instalada la version mas reciente de JVERA OBS MultiSuite (v%1).").arg(cur));
        }
    }
}

void OverlaysDock::refreshUpdateBannerVisibility()
{
    if (!updateBanner_ || !server_)
        return;
    const QJsonObject u = server_->updateInfo();
    const bool hasUpd = u.value(QStringLiteral("hasUpdate")).toBool(false);
    const QString latest = u.value(QStringLiteral("latestVersion")).toString();
    const bool isSkipped = !latest.isEmpty() && latest == server_->skippedUpdateVersion();

    bool anyOverlayLive = false;
    for (const auto &it : server_->quickItems()) {
        if (it.visible) { anyOverlayLive = true; break; }
    }
    const bool obsStreaming = obs_frontend_streaming_active();

    // Regla sagrada: jamas distraer durante un culto o con overlays en aire
    updateBanner_->setVisible(hasUpd && !updateBannerDismissed_ && !isSkipped && !anyOverlayLive && !obsStreaming);
}

void OverlaysDock::rebuildQuickList()
{
    while (listLayout_->count() > 1) {
        QLayoutItem *item = listLayout_->takeAt(0);
        if (QWidget *w = item->widget())
            w->deleteLater();
        delete item;
    }

    if (!server_)
        return;

    const auto items = server_->quickItems();
    for (int i = 0; i < items.size(); ++i) {
        const auto &it = items[i];
        auto *row = new QFrame(listContainer_);
        const QString accent = serviceAccentHex(it.service);
        row->setStyleSheet(QStringLiteral(
            "QFrame { background-color: %1; border: 1px solid %2; border-left: 4px solid %3; border-radius: 8px; }")
                               .arg(it.visible ? QStringLiteral("#152B22") : QStringLiteral("#1D222E"),
                                    it.visible ? QStringLiteral("#22C55E") : QStringLiteral("#2C3548"),
                                    accent));

        auto *rl = new QHBoxLayout(row);
        rl->setContentsMargins(9, 7, 9, 7);
        rl->setSpacing(7);

        auto *tag = new QLabel(QStringLiteral("%1").arg(serviceBadgeLabel(it.service)), row);
        tag->setStyleSheet(QStringLiteral(
            "QLabel { background-color: %1; color: #FFFFFF; border: none; border-radius: 5px; padding: 2px 6px; font-size: 9.5px; font-weight: 800; }")
                               .arg(accent));
        rl->addWidget(tag);

        auto *name = new QLabel(
            i < 9 ? QStringLiteral("[%1] %2").arg(i + 1).arg(it.name) : it.name, row);
        name->setStyleSheet(QStringLiteral("font-size: 11.5px; font-weight: 600; color: #F1F5F9; border: none;"));
        rl->addWidget(name, 1);

        auto *btn = new QPushButton(it.visible ? QStringLiteral("● EN AIRE") : QStringLiteral("▶ Mostrar"), row);
        btn->setCursor(Qt::PointingHandCursor);
        btn->setMinimumWidth(78);
        btn->setStyleSheet(
            it.visible
                ? QStringLiteral("QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 700; }"
                                 "QPushButton:hover { background-color: #DC2626; }")
                : QStringLiteral("QPushButton { background-color: #252D3F; color: #E2E8F0; border: 1px solid #394661; border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 600; }"
                                 "QPushButton:hover { background-color: #2563EB; color: #FFFFFF; border-color: #3B82F6; }"));
        connect(btn, &QPushButton::clicked, this, [this, id = it.id]() {
            if (server_)
                server_->toggleItemVisibility(id);
        });
        rl->addWidget(btn);

        listLayout_->insertWidget(listLayout_->count() - 1, row);
    }
}

void OverlaysDock::onOpenExternalStudio()
{
    if (!server_ || !server_->isRunning())
        return;
    QDesktopServices::openUrl(QUrl(server_->studioLocalUrl()));
}

void OverlaysDock::onCopyStageUrl()
{
    if (!server_)
        return;
    if (auto *cb = QGuiApplication::clipboard()) {
        cb->setText(server_->stageUrl());
    }
    QMessageBox::information(
        this,
        QStringLiteral("URL OBS copiada"),
        QStringLiteral("URL para Fuente de Navegador en OBS copiada:\n%1\n\nResolucion recomendada: 1920 x 1080.")
            .arg(server_->stageUrl()));
}

void OverlaysDock::onCopyLanUrl()
{
    if (!server_ || !server_->allowLan())
        return;
    if (auto *cb = QGuiApplication::clipboard()) {
        cb->setText(server_->studioLanAuthenticatedUrl());
    }
    QMessageBox::information(
        this,
        QStringLiteral("Enlace seguro para Tablet / Laptop copiado"),
        QStringLiteral("Abre esta direccion (con PIN incluido) en otra PC o tablet en el mismo Wi-Fi:\n\n%1\n\n"
                       "PIN manual: %2\n\n"
                       "Nota: Si Windows Firewall bloquea la tablet, activa la opcion de Firewall al instalar o permite el puerto TCP %3.")
            .arg(server_->studioLanAuthenticatedUrl(), server_->accessPin())
            .arg(server_->port()));
}

void OverlaysDock::onOpenAssetsFolder()
{
    if (!server_)
        return;
    QDesktopServices::openUrl(QUrl::fromLocalFile(server_->assetsDir()));
}

void OverlaysDock::onAddBrowserSourceToObs()
{
    if (!server_ || !server_->isRunning())
        return;

    obs_source_t *currentSceneSrc = obs_frontend_get_current_scene();
    if (!currentSceneSrc) {
        QMessageBox::warning(this, QStringLiteral("Sin escena activa"),
                             QStringLiteral("Selecciona primero una escena en OBS Studio."));
        return;
    }

    obs_scene_t *scene = obs_scene_from_source(currentSceneSrc);
    if (!scene) {
        obs_source_release(currentSceneSrc);
        return;
    }

    const char *sourceName = "JVERA Overlays (Capa en Vivo)";
    const QString url = server_->stageUrl();

    obs_source_t *existing = obs_get_source_by_name(sourceName);
    if (existing) {
        obs_data_t *settings = obs_source_get_settings(existing);
        obs_data_set_string(settings, "url", url.toUtf8().constData());
        obs_data_set_int(settings, "width", 1920);
        obs_data_set_int(settings, "height", 1080);
        obs_source_update(existing, settings);
        obs_data_release(settings);

        if (!obs_scene_find_source(scene, sourceName)) {
            obs_sceneitem_t *item = obs_scene_add(scene, existing);
            if (item) {
                obs_video_info ovi{};
                if (obs_get_video_info(&ovi)) {
                    vec2 bounds{static_cast<float>(ovi.base_width), static_cast<float>(ovi.base_height)};
                    obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_INNER);
                    obs_sceneitem_set_bounds(item, &bounds);
                }
            }
        }
        obs_source_release(existing);
        obs_source_release(currentSceneSrc);

        QMessageBox::information(
            this,
            QStringLiteral("Capa actualizada en OBS"),
            QStringLiteral("La fuente '%1' fue vinculada y actualizada en tu escena actual.")
                .arg(QString::fromUtf8(sourceName)));
        return;
    }

    obs_data_t *settings = obs_data_create();
    obs_data_set_string(settings, "url", url.toUtf8().constData());
    obs_data_set_int(settings, "width", 1920);
    obs_data_set_int(settings, "height", 1080);
    obs_data_set_bool(settings, "reroute_audio", false);
    obs_data_set_bool(settings, "shutdown", false);
    obs_data_set_bool(settings, "restart_when_active", false);

    obs_source_t *browserSrc = obs_source_create("browser_source", sourceName, settings, nullptr);
    obs_data_release(settings);

    if (!browserSrc) {
        obs_source_release(currentSceneSrc);
        QMessageBox::warning(
            this,
            QStringLiteral("Fuente de Navegador no disponible"),
            QStringLiteral("Copia la URL y agregala manualmente en OBS:\n%1").arg(url));
        return;
    }

    obs_sceneitem_t *item = obs_scene_add(scene, browserSrc);
    if (item) {
        obs_video_info ovi{};
        if (obs_get_video_info(&ovi)) {
            vec2 bounds{static_cast<float>(ovi.base_width), static_cast<float>(ovi.base_height)};
            obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_INNER);
            obs_sceneitem_set_bounds(item, &bounds);
        }
    }

    obs_source_release(browserSrc);
    obs_source_release(currentSceneSrc);

    logInfo("Fuente de Navegador 'JVERA Overlays (Capa en Vivo)' agregada a la escena actual.");
    QMessageBox::information(
        this,
        QStringLiteral("¡Listo! Capa agregada a OBS"),
        QStringLiteral("Se creo automaticamente la fuente '%1' (1920x1080) en tu escena actual.\n\n"
                       "Pulsa 'Abrir Estudio Visual' para elegir plantillas, buscar versiculos de la Biblia offline y operar en vivo.")
            .arg(QString::fromUtf8(sourceName)));
}

} // namespace jvera::overlays::ui
