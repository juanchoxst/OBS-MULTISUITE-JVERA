#include "ui/overlays-dock.hpp"
#include "plugin-macros.hpp"

#include <jvera/core/brand.hpp>
#include <jvera/core/display-manager.hpp>
#include <jvera/core/http-security.hpp>
#include <jvera/core/obs-scene-helper.hpp>
#include <obs-frontend-api.h>
#include <obs-module.h>

#include <QClipboard>
#include <QDesktopServices>
#include <QFile>
#include <QFrame>
#include <QGuiApplication>
#include <QHBoxLayout>
#include <QMessageBox>
#include <QPixmap>
#include <QTimer>
#include <QUrl>

namespace jvera::overlays::ui {

namespace {

constexpr const char *kOverlaySourceName = "JVERA Overlays (Capa en Vivo)";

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
    setMinimumWidth(330);
    setStyleSheet(QStringLiteral(R"(
        QWidget#JveraOverlaysDock {
            background-color: #111520;
            color: #F1F5F9;
            font-family: "Segoe UI", sans-serif;
            font-size: 12px;
        }
        QFrame#BrandStrip {
            background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #151E33, stop:1 #1A2236);
            border: 1px solid #2A3A5C;
            border-radius: 10px;
        }
        QFrame#Card {
            background-color: #181E2C;
            border: 1px solid #2A344B;
            border-radius: 10px;
        }
        QFrame#UrlCard {
            background-color: #141A27;
            border: 1px solid #263148;
            border-radius: 8px;
        }
        QLineEdit#UrlBox {
            background-color: #0B0F18;
            color: #93C5FD;
            border: 1px solid #25324B;
            border-radius: 6px;
            padding: 4px 7px;
            font-family: "Consolas", "Cascadia Mono", monospace;
            font-size: 10.5px;
            font-weight: 600;
        }
        QTabWidget::pane {
            border: none;
            background: transparent;
        }
        QTabBar::tab {
            background-color: #181E2C;
            color: #94A3B8;
            border: 1px solid #2A344B;
            border-radius: 7px;
            padding: 6px 11px;
            margin-right: 4px;
            font-size: 11px;
            font-weight: 700;
        }
        QTabBar::tab:selected {
            background-color: #2563EB;
            color: #FFFFFF;
            border-color: #3B82F6;
        }
        QTabBar::tab:hover:!selected {
            background-color: #232C40;
            color: #E2E8F0;
        }
        QPushButton#PrimaryBtn {
            background-color: #2563EB;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 8px 11px;
            font-weight: 700;
            font-size: 11.5px;
        }
        QPushButton#PrimaryBtn:hover { background-color: #1D4ED8; }
        QPushButton#PrimaryBtn:disabled { background-color: #1E293B; color: #64748B; }
        QPushButton#GreenBtn {
            background-color: #16A34A;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 8px 10px;
            font-weight: 700;
            font-size: 11.5px;
        }
        QPushButton#GreenBtn:hover { background-color: #15803D; }
        QPushButton#GreenBtn:disabled { background-color: #1E293B; color: #64748B; }
        QPushButton#RedBtn {
            background-color: #DC2626;
            color: #FFFFFF;
            border: none;
            border-radius: 7px;
            padding: 6px 10px;
            font-weight: 700;
            font-size: 11px;
        }
        QPushButton#RedBtn:hover { background-color: #B91C1C; }
        QPushButton#RedBtn:disabled { background-color: #3A1D21; color: #94A3B8; }
        QPushButton#GhostBtn {
            background-color: #212838;
            color: #CBD5E1;
            border: 1px solid #323D54;
            border-radius: 7px;
            padding: 5px 9px;
            font-size: 11px;
            font-weight: 600;
        }
        QPushButton#GhostBtn:hover { background-color: #2D374D; color: #FFFFFF; }
        QPushButton#GhostBtn:disabled { color: #64748B; background-color: #161B26; }
        QCheckBox { color: #E2E8F0; font-size: 11px; font-weight: 600; spacing: 7px; }
        QScrollArea { border: none; background: transparent; }
    )"));

    buildUi();
    refreshStatus();
    rebuildQuickList();

    connect(server_, &OverlayServer::serverStatusChanged, this, &OverlaysDock::refreshStatus);
    connect(server_, &OverlayServer::obsSceneChanged, this, &OverlaysDock::refreshStatus);
    connect(server_, &OverlayServer::clientCountChanged, this, [this](int) { refreshStatus(); });
    connect(server_, &OverlayServer::stateUpdated, this, [this]() {
        refreshStatus();
        rebuildQuickList();
    });
    connect(server_, &OverlayServer::updateInfoChanged, this, &OverlaysDock::onUpdateInfoChanged);

    // Sondeo ligero cada 2.5s SOLO cuando el Dock es visible para detectar cambios manuales de ojito/fuente en OBS
    auto *watchTimer = new QTimer(this);
    watchTimer->setInterval(2500);
    connect(watchTimer, &QTimer::timeout, this, &OverlaysDock::pollObsPresenceIfVisible);
    watchTimer->start();
}

void OverlaysDock::pollObsPresenceIfVisible()
{
    if (!isVisible() || !server_) return;
    const auto st = jvera::core::inspectBrowserLayerInObs(kOverlaySourceName, QStringLiteral("/stage"));
    const QString sig = QStringLiteral("%1|%2|%3|%4")
                            .arg(static_cast<int>(st.presence))
                            .arg(st.currentSceneName)
                            .arg(st.scenesWithLayer)
                            .arg(st.totalScenes);
    if (sig != lastObsPresenceSignature_) {
        refreshStatus();
    }
}

void OverlaysDock::copyToClipboardWithFeedback(const QString &text, QPushButton *btn)
{
    if (text.isEmpty()) return;
    if (auto *cb = QGuiApplication::clipboard()) {
        cb->setText(text);
    }
    if (!btn) return;
    const QString orig = btn->property("origLabel").toString().isEmpty()
                             ? btn->text()
                             : btn->property("origLabel").toString();
    btn->setProperty("origLabel", orig);
    btn->setText(QStringLiteral("✓ Copiado"));

    auto *timer = btn->findChild<QTimer *>(QStringLiteral("copyResetTimer"));
    if (!timer) {
        timer = new QTimer(btn);
        timer->setObjectName(QStringLiteral("copyResetTimer"));
        timer->setSingleShot(true);
        QPointer<QPushButton> safeBtn(btn);
        connect(timer, &QTimer::timeout, btn, [safeBtn]() {
            if (safeBtn) {
                const QString restore = safeBtn->property("origLabel").toString();
                if (!restore.isEmpty()) safeBtn->setText(restore);
            }
        });
    }
    timer->start(1500);
}

QFrame *OverlaysDock::createUrlRowCard(QWidget *parent,
                                       const QString &title,
                                       const QString &hint,
                                       QLineEdit *&outEdit,
                                       QPushButton *&outOpenBtn,
                                       QPushButton *&outCopyBtn,
                                       bool includeOpenBtn)
{
    auto *card = new QFrame(parent);
    card->setObjectName(QStringLiteral("UrlCard"));
    auto *lay = new QVBoxLayout(card);
    lay->setContentsMargins(9, 7, 9, 7);
    lay->setSpacing(4);

    auto *tLbl = new QLabel(title, card);
    tLbl->setStyleSheet(QStringLiteral("font-size: 11px; font-weight: 700; color: #F8FAFC; border: none;"));
    lay->addWidget(tLbl);

    auto *hLbl = new QLabel(hint, card);
    hLbl->setWordWrap(true);
    hLbl->setStyleSheet(QStringLiteral("font-size: 10px; color: #94A3B8; border: none;"));
    lay->addWidget(hLbl);

    auto *row = new QHBoxLayout();
    row->setSpacing(5);
    outEdit = new QLineEdit(card);
    outEdit->setObjectName(QStringLiteral("UrlBox"));
    outEdit->setReadOnly(true);
    row->addWidget(outEdit, 1);

    if (includeOpenBtn) {
        outOpenBtn = new QPushButton(QStringLiteral("↗"), card);
        outOpenBtn->setObjectName(QStringLiteral("GhostBtn"));
        outOpenBtn->setFixedWidth(30);
        outOpenBtn->setCursor(Qt::PointingHandCursor);
        outOpenBtn->setToolTip(QStringLiteral("Abrir esta dirección en tu navegador"));
        connect(outOpenBtn, &QPushButton::clicked, this, [outEdit]() {
            const QString u = outEdit ? outEdit->text().trimmed() : QString();
            if (u.startsWith(QStringLiteral("http://"))) QDesktopServices::openUrl(QUrl(u));
        });
        row->addWidget(outOpenBtn);
    } else {
        outOpenBtn = nullptr;
    }

    outCopyBtn = new QPushButton(QStringLiteral("📋 Copiar"), card);
    outCopyBtn->setObjectName(QStringLiteral("GhostBtn"));
    outCopyBtn->setCursor(Qt::PointingHandCursor);
    connect(outCopyBtn, &QPushButton::clicked, this, [this, outEdit, outCopyBtn]() {
        if (outEdit) copyToClipboardWithFeedback(outEdit->text().trimmed(), outCopyBtn);
    });
    row->addWidget(outCopyBtn);

    lay->addLayout(row);
    return card;
}

void OverlaysDock::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(9, 9, 9, 9);
    root->setSpacing(8);

    // 0. Cinta de marca + botón rápido Detener/Iniciar servidor
    auto *brandStrip = new QFrame(this);
    brandStrip->setObjectName(QStringLiteral("BrandStrip"));
    auto *bsL = new QHBoxLayout(brandStrip);
    bsL->setContentsMargins(9, 7, 9, 7);
    bsL->setSpacing(8);

    auto *brandLogo = new QLabel(brandStrip);
    brandLogo->setFixedSize(28, 28);
    brandLogo->setPixmap(jvera::core::loadBrandPixmap("web/favicon.png", 28));
    bsL->addWidget(brandLogo);

    auto *brandTextCol = new QVBoxLayout();
    brandTextCol->setSpacing(0);
    auto *brandTitle = new QLabel(QStringLiteral("JVERA Overlays & Biblia"), brandStrip);
    brandTitle->setStyleSheet(QStringLiteral("font-size: 12.5px; font-weight: 800; color: #F8FAFC; border: none;"));
    auto *brandSub = new QLabel(
        QStringLiteral("v%1 • Juan Vera · JudaServices.com").arg(QString::fromUtf8(JVERA_OVERLAYS_VERSION)),
        brandStrip);
    brandSub->setStyleSheet(QStringLiteral("font-size: 10px; font-weight: 600; color: #38BDF8; border: none;"));
    brandTextCol->addWidget(brandTitle);
    brandTextCol->addWidget(brandSub);
    bsL->addLayout(brandTextCol, 1);

    toggleServerBtn_ = new QPushButton(QStringLiteral("⏹ Detener"), brandStrip);
    toggleServerBtn_->setCursor(Qt::PointingHandCursor);
    toggleServerBtn_->setToolTip(QStringLiteral("Detiene o inicia el servidor local para liberar RAM y puerto."));
    connect(toggleServerBtn_, &QPushButton::clicked, this, &OverlaysDock::onToggleServerRunning);
    bsL->addWidget(toggleServerBtn_);
    root->addWidget(brandStrip);

    // 1. Barra compacta de estado + detección de capa OBS
    auto *hdrCard = new QFrame(this);
    hdrCard->setObjectName(QStringLiteral("Card"));
    auto *hl = new QVBoxLayout(hdrCard);
    hl->setContentsMargins(10, 8, 10, 8);
    hl->setSpacing(4);

    auto *topRow = new QHBoxLayout();
    topRow->setSpacing(6);
    statusDot_ = new QLabel(QStringLiteral("●"), hdrCard);
    statusDot_->setStyleSheet(QStringLiteral("font-size: 14px; color: #22C55E; border: none;"));
    statusTitle_ = new QLabel(QStringLiteral("ACTIVO"), hdrCard);
    statusTitle_->setStyleSheet(QStringLiteral("font-size: 12px; font-weight: 800; color: #F8FAFC; border: none;"));
    topRow->addWidget(statusDot_);
    topRow->addWidget(statusTitle_, 1);

    auto *quickLinksJumpBtn = new QPushButton(QStringLiteral("🔗 Ver IPs"), hdrCard);
    quickLinksJumpBtn->setObjectName(QStringLiteral("GhostBtn"));
    quickLinksJumpBtn->setCursor(Qt::PointingHandCursor);
    quickLinksJumpBtn->setToolTip(QStringLiteral("Ver todas las direcciones (IPs/URLs) para OBS, navegador y tablet Wi-Fi"));
    connect(quickLinksJumpBtn, &QPushButton::clicked, this, [this]() {
        if (tabs_) tabs_->setCurrentIndex(1);
    });
    topRow->addWidget(quickLinksJumpBtn);
    hl->addLayout(topRow);

    statusSub_ = new QLabel(hdrCard);
    statusSub_->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #94A3B8; border: none;"));
    statusSub_->setWordWrap(true);
    hl->addWidget(statusSub_);

    obsLinkBadge_ = new QLabel(hdrCard);
    obsLinkBadge_->setWordWrap(true);
    obsLinkBadge_->setTextInteractionFlags(Qt::TextSelectableByMouse);
    hl->addWidget(obsLinkBadge_);
    root->addWidget(hdrCard);

    // 1b. Banner de actualización (oculto en vivo)
    updateBanner_ = new QFrame(this);
    updateBanner_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #162921; border: 1px solid #22C55E; border-radius: 9px; }"));
    auto *ubL = new QVBoxLayout(updateBanner_);
    ubL->setContentsMargins(10, 7, 10, 7);
    ubL->setSpacing(5);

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
        if (jvera::core::isSafeExternalGithubUrl(url)) QDesktopServices::openUrl(QUrl(url));
    });
    auto *notesBtn = new QPushButton(QStringLiteral("Ver novedades"), updateBanner_);
    notesBtn->setObjectName(QStringLiteral("GhostBtn"));
    notesBtn->setCursor(Qt::PointingHandCursor);
    connect(notesBtn, &QPushButton::clicked, this, [this]() {
        if (!server_) return;
        const QString url = server_->updateInfo().value(QStringLiteral("releasePageUrl")).toString();
        if (jvera::core::isSafeExternalGithubUrl(url)) QDesktopServices::openUrl(QUrl(url));
    });
    ubBtns->addWidget(dlBtn);
    ubBtns->addWidget(notesBtn);
    ubBtns->addStretch(1);
    ubL->addLayout(ubBtns);
    updateBanner_->setVisible(false);
    root->addWidget(updateBanner_);

    // 2. Pestañas claras: [🎬 Inicio & En Vivo] | [🔗 IPs, Enlaces y Wi-Fi]
    tabs_ = new QTabWidget(this);

    // --- PESTAÑA 1: EN VIVO (FLUJO GUIADO PASO 1 -> PASO 2 + CONTROL RÁPIDO) ---
    auto *liveTab = new QWidget(tabs_);
    auto *liveLay = new QVBoxLayout(liveTab);
    liveLay->setContentsMargins(0, 6, 0, 0);
    liveLay->setSpacing(8);

    // Tarjeta de inicio rápido 1 -> 2 (Paso 1 auto-colapsa cuando la capa ya está activa en la escena actual)
    auto *stepsCard = new QFrame(liveTab);
    stepsCard->setObjectName(QStringLiteral("Card"));
    auto *sl = new QVBoxLayout(stepsCard);
    sl->setContentsMargins(10, 9, 10, 9);
    sl->setSpacing(6);

    // 1A) Paso 1 Expandido (cuando la capa falta por completo)
    step1ExpandedBox_ = new QWidget(stepsCard);
    auto *s1ExpLay = new QVBoxLayout(step1ExpandedBox_);
    s1ExpLay->setContentsMargins(0, 0, 0, 0);
    s1ExpLay->setSpacing(5);

    auto *step1Lbl = new QLabel(QStringLiteral("PASO 1 · Conectar la capa transparente en OBS"), step1ExpandedBox_);
    step1Lbl->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 800; color: #86EFAC; border: none;"));
    s1ExpLay->addWidget(step1Lbl);

    auto *obsAddRow = new QHBoxLayout();
    obsAddRow->setSpacing(6);
    addToObsBtn_ = new QPushButton(QStringLiteral("➕ Escena Actual"), step1ExpandedBox_);
    addToObsBtn_->setObjectName(QStringLiteral("GreenBtn"));
    addToObsBtn_->setCursor(Qt::PointingHandCursor);
    addToObsBtn_->setToolTip(QStringLiteral("Crea la Fuente de Navegador arriba de todo, con ojito activo y bloqueada."));
    connect(addToObsBtn_, &QPushButton::clicked, this, &OverlaysDock::onAddBrowserSourceToObs);

    addToAllScenesBtn_ = new QPushButton(QStringLiteral("🌐 Todas las Escenas"), step1ExpandedBox_);
    addToAllScenesBtn_->setObjectName(QStringLiteral("GhostBtn"));
    addToAllScenesBtn_->setCursor(Qt::PointingHandCursor);
    addToAllScenesBtn_->setToolTip(QStringLiteral("Agrega la capa a TODAS tus escenas de OBS para no perder overlays al cambiar cámara."));
    connect(addToAllScenesBtn_, &QPushButton::clicked, this, &OverlaysDock::onAddBrowserSourceToAllScenes);

    obsAddRow->addWidget(addToObsBtn_, 1);
    obsAddRow->addWidget(addToAllScenesBtn_, 1);
    s1ExpLay->addLayout(obsAddRow);
    sl->addWidget(step1ExpandedBox_);

    // 1B) Paso 1 Compacto (cuando la capa YA está activa y visible en la escena actual)
    step1CompactBar_ = new QFrame(stepsCard);
    step1CompactBar_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #10251C; border: 1px solid #1E5A3C; border-radius: 7px; }"));
    auto *s1CompLay = new QHBoxLayout(step1CompactBar_);
    s1CompLay->setContentsMargins(8, 5, 6, 5);
    s1CompLay->setSpacing(5);
    step1CompactLabel_ = new QLabel(QStringLiteral("✓ Capa conectada"), step1CompactBar_);
    step1CompactLabel_->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 700; color: #86EFAC; border: none;"));
    step1CompactLabel_->setWordWrap(true);
    s1CompLay->addWidget(step1CompactLabel_, 1);

    testPulseBtn_ = new QPushButton(QStringLiteral("👁 Probar"), step1CompactBar_);
    testPulseBtn_->setObjectName(QStringLiteral("GhostBtn"));
    testPulseBtn_->setCursor(Qt::PointingHandCursor);
    testPulseBtn_->setToolTip(QStringLiteral("Muestra durante 3 segundos un aviso verde en tu vista previa de OBS para confirmar que la capa está recibiendo señal."));
    connect(testPulseBtn_, &QPushButton::clicked, this, &OverlaysDock::onTriggerTestPulse);
    s1CompLay->addWidget(testPulseBtn_);

    compactAllScenesBtn_ = new QPushButton(QStringLiteral("🌐 Todas"), step1CompactBar_);
    compactAllScenesBtn_->setObjectName(QStringLiteral("GhostBtn"));
    compactAllScenesBtn_->setCursor(Qt::PointingHandCursor);
    compactAllScenesBtn_->setToolTip(QStringLiteral("Sincronizar la capa en TODAS las escenas de OBS."));
    connect(compactAllScenesBtn_, &QPushButton::clicked, this, &OverlaysDock::onAddBrowserSourceToAllScenes);
    s1CompLay->addWidget(compactAllScenesBtn_);
    step1CompactBar_->setVisible(false);
    sl->addWidget(step1CompactBar_);

    // 1C) Paso 1 Alerta (cuando la capa tiene el ojito apagado o solo existe en otra escena)
    step1AlertBar_ = new QFrame(stepsCard);
    step1AlertBar_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #2B2110; border: 1px solid #D97706; border-radius: 7px; }"));
    auto *s1AlertLay = new QVBoxLayout(step1AlertBar_);
    s1AlertLay->setContentsMargins(8, 6, 8, 6);
    s1AlertLay->setSpacing(5);
    step1AlertLabel_ = new QLabel(step1AlertBar_);
    step1AlertLabel_->setWordWrap(true);
    step1AlertLabel_->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 700; color: #FDE68A; border: none;"));
    s1AlertLay->addWidget(step1AlertLabel_);

    auto *alertBtnRow = new QHBoxLayout();
    alertBtnRow->setSpacing(5);
    step1FixBtn_ = new QPushButton(QStringLiteral("➕ Conectar Aquí"), step1AlertBar_);
    step1FixBtn_->setObjectName(QStringLiteral("GreenBtn"));
    step1FixBtn_->setCursor(Qt::PointingHandCursor);
    connect(step1FixBtn_, &QPushButton::clicked, this, &OverlaysDock::onAddBrowserSourceToObs);
    alertBtnRow->addWidget(step1FixBtn_, 1);

    step1FixAllBtn_ = new QPushButton(QStringLiteral("🌐 Todas"), step1AlertBar_);
    step1FixAllBtn_->setObjectName(QStringLiteral("GhostBtn"));
    step1FixAllBtn_->setCursor(Qt::PointingHandCursor);
    connect(step1FixAllBtn_, &QPushButton::clicked, this, &OverlaysDock::onAddBrowserSourceToAllScenes);
    alertBtnRow->addWidget(step1FixAllBtn_);
    s1AlertLay->addLayout(alertBtnRow);
    step1AlertBar_->setVisible(false);
    sl->addWidget(step1AlertBar_);

    auto *step2Lbl = new QLabel(QStringLiteral("PASO 2 · Abrir Estudio Visual (o copiar URL para navegador)"), stepsCard);
    step2Lbl->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 800; color: #93C5FD; border: none; padding-top: 2px;"));
    sl->addWidget(step2Lbl);

    auto *openRow = new QHBoxLayout();
    openRow->setSpacing(6);
    openStudioBtn_ = new QPushButton(QStringLiteral("🎨 Abrir Estudio Visual"), stepsCard);
    openStudioBtn_->setObjectName(QStringLiteral("PrimaryBtn"));
    openStudioBtn_->setCursor(Qt::PointingHandCursor);
    openStudioBtn_->setToolTip(QStringLiteral("Abre el Estudio completo (180 plantillas + Biblia Offline) en tu navegador."));
    connect(openStudioBtn_, &QPushButton::clicked, this, &OverlaysDock::onOpenExternalStudio);

    deckBtn_ = new QPushButton(QStringLiteral("🎛 Deck"), stepsCard);
    deckBtn_->setObjectName(QStringLiteral("GhostBtn"));
    deckBtn_->setCursor(Qt::PointingHandCursor);
    deckBtn_->setToolTip(QStringLiteral("Abre JVERA Control Deck (botonera táctil para escenas, audio y overlays)."));
    connect(deckBtn_, &QPushButton::clicked, this, [this]() {
        if (server_ && server_->isRunning()) {
            QDesktopServices::openUrl(QUrl(server_->deckLocalUrl()));
        }
    });

    openRow->addWidget(openStudioBtn_, 1);
    openRow->addWidget(deckBtn_);
    sl->addLayout(openRow);

    // Dirección directa visible en Pestaña 1 para quien prefiera pegarla en Chrome/Edge manualmente
    auto *quickUrlRow = new QHBoxLayout();
    quickUrlRow->setSpacing(5);
    quickStudioUrlEdit_ = new QLineEdit(stepsCard);
    quickStudioUrlEdit_->setObjectName(QStringLiteral("UrlBox"));
    quickStudioUrlEdit_->setReadOnly(true);
    quickStudioUrlEdit_->setToolTip(QStringLiteral("Dirección del Estudio Visual para abrir en cualquier navegador de esta PC."));
    quickUrlRow->addWidget(quickStudioUrlEdit_, 1);

    quickStudioCopyBtn_ = new QPushButton(QStringLiteral("📋"), stepsCard);
    quickStudioCopyBtn_->setObjectName(QStringLiteral("GhostBtn"));
    quickStudioCopyBtn_->setFixedWidth(34);
    quickStudioCopyBtn_->setCursor(Qt::PointingHandCursor);
    quickStudioCopyBtn_->setToolTip(QStringLiteral("Copiar URL del Estudio Visual"));
    connect(quickStudioCopyBtn_, &QPushButton::clicked, this, [this]() {
        if (quickStudioUrlEdit_) copyToClipboardWithFeedback(quickStudioUrlEdit_->text().trimmed(), quickStudioCopyBtn_);
    });
    quickUrlRow->addWidget(quickStudioCopyBtn_);
    sl->addLayout(quickUrlRow);

    liveLay->addWidget(stepsCard);

    // Control rápido de overlays creados
    auto *quickHdr = new QHBoxLayout();
    auto *qlbl = new QLabel(QStringLiteral("DISPARO RÁPIDO EN VIVO"), liveTab);
    qlbl->setStyleSheet(QStringLiteral("font-size: 10px; font-weight: 800; color: #94A3B8;"));
    quickHdr->addWidget(qlbl, 1);

    hideAllBtn_ = new QPushButton(QStringLiteral("■ Ocultar Todo"), liveTab);
    hideAllBtn_->setObjectName(QStringLiteral("RedBtn"));
    hideAllBtn_->setCursor(Qt::PointingHandCursor);
    connect(hideAllBtn_, &QPushButton::clicked, this, [this]() {
        if (server_) server_->hideAllItems();
    });
    quickHdr->addWidget(hideAllBtn_);
    liveLay->addLayout(quickHdr);

    scrollArea_ = new QScrollArea(liveTab);
    scrollArea_->setWidgetResizable(true);
    scrollArea_->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);

    listContainer_ = new QWidget(scrollArea_);
    listContainer_->setStyleSheet(QStringLiteral("background: transparent;"));
    listLayout_ = new QVBoxLayout(listContainer_);
    listLayout_->setContentsMargins(0, 0, 2, 0);
    listLayout_->setSpacing(6);
    listLayout_->addStretch(1);

    scrollArea_->setWidget(listContainer_);
    liveLay->addWidget(scrollArea_, 1);

    tabs_->addTab(liveTab, QStringLiteral("🎬 En Vivo"));

    // --- PESTAÑA 2: ENLACES / IPs / WI-FI (100% EXPLÍCITO Y COPIABLE) ---
    auto *linksScroll = new QScrollArea(tabs_);
    linksScroll->setWidgetResizable(true);
    linksScroll->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);

    auto *linksTab = new QWidget(linksScroll);
    auto *linksLay = new QVBoxLayout(linksTab);
    linksLay->setContentsMargins(0, 6, 2, 4);
    linksLay->setSpacing(8);

    auto *introTip = new QLabel(
        QStringLiteral("💡 Cada dirección tiene un propósito distinto. Si ya pulsaste '➕ Escena Actual', OBS queda conectado automáticamente; usa estas URLs si quieres abrir el control en otro navegador, agregar la fuente manual o usar una tablet."),
        linksTab);
    introTip->setWordWrap(true);
    introTip->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #0D1628; color: #BAE6FD; border: 1px solid #1E3A5F; "
        "border-radius: 8px; padding: 7px 9px; font-size: 10.5px; }"));
    linksLay->addWidget(introTip);

    QPushButton *unusedStageOpen = nullptr;
    auto *stageCard = createUrlRowCard(
        linksTab,
        QStringLiteral("1) 📺 Capa Transparente para OBS (Fuente de Navegador)"),
        QStringLiteral("Pégala en OBS → Fuentes → '+' → Navegador (1920×1080). ¡O usa el botón verde 1-clic!"),
        stageUrlEdit_, unusedStageOpen, stageCopyBtn_, false);
    stageTestBtn_ = new QPushButton(QStringLiteral("👁 Probar señal en OBS (3 seg)"), stageCard);
    stageTestBtn_->setObjectName(QStringLiteral("GhostBtn"));
    stageTestBtn_->setCursor(Qt::PointingHandCursor);
    connect(stageTestBtn_, &QPushButton::clicked, this, &OverlaysDock::onTriggerTestPulse);
    if (auto *v = qobject_cast<QVBoxLayout *>(stageCard->layout())) v->addWidget(stageTestBtn_);
    linksLay->addWidget(stageCard);

    linksLay->addWidget(createUrlRowCard(
        linksTab,
        QStringLiteral("2) 🎨 Estudio Visual en esta PC (Chrome / Edge)"),
        QStringLiteral("Ábrela en tu navegador para editar textos, Biblia y 180 plantillas."),
        studioUrlEdit_, studioOpenBtn_, studioCopyBtn_, true));

    linksLay->addWidget(createUrlRowCard(
        linksTab,
        QStringLiteral("3) 🎛 Control Deck Táctil (Esta PC)"),
        QStringLiteral("Botonera rápida para cambiar escenas, silenciar audio y lanzar overlays."),
        deckUrlEdit_, deckOpenBtn_, deckCopyBtn_, true));

    // Tarjeta Wi-Fi para Tablet / Celular / Otra Laptop
    auto *wifiCard = new QFrame(linksTab);
    wifiCard->setObjectName(QStringLiteral("Card"));
    auto *wl = new QVBoxLayout(wifiCard);
    wl->setContentsMargins(10, 9, 10, 9);
    wl->setSpacing(6);

    auto *wTitle = new QLabel(QStringLiteral("📱 CONTROL DESDE TABLET / CELULAR (MISMO WI-FI)"), wifiCard);
    wTitle->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 800; color: #86EFAC; border: none;"));
    wl->addWidget(wTitle);

    lanToggleCheck_ = new QCheckBox(
        QStringLiteral("Activar acceso Wi-Fi en red local (protegido con PIN)"),
        wifiCard);
    lanToggleCheck_->setCursor(Qt::PointingHandCursor);
    connect(lanToggleCheck_, &QCheckBox::toggled, this, [this](bool on) {
        if (server_) server_->setLanAccess(on);
    });
    wl->addWidget(lanToggleCheck_);

    auto *pinRow = new QHBoxLayout();
    pinRow->setSpacing(6);
    pinBadgeLabel_ = new QLabel(wifiCard);
    pinBadgeLabel_->setTextInteractionFlags(Qt::TextSelectableByMouse);
    pinRow->addWidget(pinBadgeLabel_, 1);

    regenPinBtn_ = new QPushButton(QStringLiteral("🔄 Nuevo PIN"), wifiCard);
    regenPinBtn_->setObjectName(QStringLiteral("GhostBtn"));
    regenPinBtn_->setCursor(Qt::PointingHandCursor);
    connect(regenPinBtn_, &QPushButton::clicked, this, [this]() {
        if (server_) server_->regeneratePin();
    });
    pinRow->addWidget(regenPinBtn_);
    wl->addLayout(pinRow);

    lanUrlsBox_ = new QFrame(wifiCard);
    lanUrlsBox_->setStyleSheet(QStringLiteral("QFrame { background: transparent; border: none; }"));
    auto *lanInner = new QVBoxLayout(lanUrlsBox_);
    lanInner->setContentsMargins(0, 2, 0, 0);
    lanInner->setSpacing(6);

    // Caja corta para escribir a mano en Tablet / Smart TV sin equivocarse
    auto *quickTypeFrame = new QFrame(lanUrlsBox_);
    quickTypeFrame->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #0B1525; border: 1px solid #2563EB; border-radius: 8px; }"));
    auto *qtLay = new QVBoxLayout(quickTypeFrame);
    qtLay->setContentsMargins(9, 7, 9, 7);
    qtLay->setSpacing(3);
    auto *qtTitle = new QLabel(QStringLiteral("⌨ PARA ESCRIBIR A MANO EN TABLET / SMART TV:"), quickTypeFrame);
    qtTitle->setStyleSheet(QStringLiteral("font-size: 9.5px; font-weight: 800; color: #93C5FD; border: none;"));
    qtLay->addWidget(qtTitle);
    lanQuickHostLabel_ = new QLabel(quickTypeFrame);
    lanQuickHostLabel_->setTextInteractionFlags(Qt::TextSelectableByMouse);
    lanQuickHostLabel_->setWordWrap(true);
    lanQuickHostLabel_->setStyleSheet(QStringLiteral(
        "font-family: 'Consolas', monospace; font-size: 13px; font-weight: 800; color: #F8FAFC; border: none;"));
    qtLay->addWidget(lanQuickHostLabel_);
    altIpsLabel_ = new QLabel(quickTypeFrame);
    altIpsLabel_->setWordWrap(true);
    altIpsLabel_->setTextInteractionFlags(Qt::TextSelectableByMouse);
    altIpsLabel_->setStyleSheet(QStringLiteral("font-size: 9.5px; color: #94A3B8; border: none;"));
    altIpsLabel_->setVisible(false);
    qtLay->addWidget(altIpsLabel_);
    lanInner->addWidget(quickTypeFrame);

    QPushButton *unusedLan1 = nullptr;
    QPushButton *unusedLan2 = nullptr;
    lanInner->addWidget(createUrlRowCard(
        lanUrlsBox_,
        QStringLiteral("Estudio Visual en Tablet / Otra PC (incluye PIN)"),
        QStringLiteral("Copia y envía este enlace directo (entra sin escribir PIN):"),
        lanStudioUrlEdit_, unusedLan1, lanStudioCopyBtn_, false));

    lanInner->addWidget(createUrlRowCard(
        lanUrlsBox_,
        QStringLiteral("Control Deck en Celular / Tablet (incluye PIN)"),
        QStringLiteral("Ideal para que un operador controle escenas y overlays desde el celular:"),
        lanDeckUrlEdit_, unusedLan2, lanDeckCopyBtn_, false));

    auto *fwTip = new QLabel(
        QStringLiteral("🛡 ¿No carga en la tablet? Verifica que ambos estén en el mismo Wi-Fi y permite OBS Studio en el Firewall de Windows (puerto TCP 4480)."),
        lanUrlsBox_);
    fwTip->setWordWrap(true);
    fwTip->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #1F1910; color: #FDE68A; border: 1px solid #78350F; "
        "border-radius: 6px; padding: 6px 8px; font-size: 10px; }"));
    lanInner->addWidget(fwTip);
    wl->addWidget(lanUrlsBox_);

    linksLay->addWidget(wifiCard);

    assetsBtn_ = new QPushButton(QStringLiteral("📁 Abrir carpeta de logos, fuentes y recursos locales"), linksTab);
    assetsBtn_->setObjectName(QStringLiteral("GhostBtn"));
    assetsBtn_->setCursor(Qt::PointingHandCursor);
    connect(assetsBtn_, &QPushButton::clicked, this, &OverlaysDock::onOpenAssetsFolder);
    linksLay->addWidget(assetsBtn_);
    linksLay->addStretch(1);

    linksScroll->setWidget(linksTab);
    tabs_->addTab(linksScroll, QStringLiteral("🔗 IPs y Enlaces"));

    root->addWidget(tabs_, 1);

    // 3. Pie compacto: Guía + Updates + Marca
    auto *footRow = new QHBoxLayout();
    footRow->setSpacing(5);

    auto *guideBtn = new QPushButton(QStringLiteral("❓ Guía"), this);
    guideBtn->setObjectName(QStringLiteral("GhostBtn"));
    guideBtn->setCursor(Qt::PointingHandCursor);
    connect(guideBtn, &QPushButton::clicked, this, &OverlaysDock::onOpenQuickGuide);
    footRow->addWidget(guideBtn);

    auto *checkUpdBtn = new QPushButton(QStringLiteral("🔄 Updates"), this);
    checkUpdBtn->setObjectName(QStringLiteral("GhostBtn"));
    checkUpdBtn->setCursor(Qt::PointingHandCursor);
    connect(checkUpdBtn, &QPushButton::clicked, this, [this]() {
        if (server_) server_->checkForUpdates(true);
    });
    footRow->addWidget(checkUpdBtn);

    auto *creditLbl = new QLabel(
        QStringLiteral("<a href=\"https://judaservices.com\" style=\"color:#60A5FA;text-decoration:none;font-weight:700;\">JudaServices.com</a>"),
        this);
    creditLbl->setOpenExternalLinks(true);
    creditLbl->setAlignment(Qt::AlignRight | Qt::AlignVCenter);
    creditLbl->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #94A3B8;"));
    footRow->addWidget(creditLbl, 1);
    root->addLayout(footRow);
}

void OverlaysDock::refreshStatus()
{
    if (!server_)
        return;

    const auto items = server_->quickItems();
    int liveCount = 0;
    for (const auto &it : items) {
        if (it.visible) liveCount++;
    }

    lanToggleCheck_->blockSignals(true);
    lanToggleCheck_->setChecked(server_->allowLan());
    lanToggleCheck_->blockSignals(false);

    const bool running = server_->isRunning();
    const bool enabled = server_->isServerEnabled();
    const auto layer = jvera::core::inspectBrowserLayerInObs(kOverlaySourceName, QStringLiteral("/stage"));
    const auto canvas = jvera::core::detectObsCanvasInfo();
    const QString sceneName = layer.currentSceneName.isEmpty() ? QStringLiteral("actual") : layer.currentSceneName;
    lastObsPresenceSignature_ = QStringLiteral("%1|%2|%3|%4")
                                    .arg(static_cast<int>(layer.presence))
                                    .arg(layer.currentSceneName)
                                    .arg(layer.scenesWithLayer)
                                    .arg(layer.totalScenes);

    // Diagnóstico real por escena + visibilidad (ojito) + auto-colapso del Paso 1
    if (layer.presence == jvera::core::ObsLayerPresence::ActiveInCurrentScene) {
        obsLinkBadge_->setText(
            QStringLiteral("✓ Capa activa en \"%1\" (%2/%3 escenas • %4 @ %5fps)  •  %6")
                .arg(sceneName)
                .arg(layer.scenesWithLayer)
                .arg(qMax(1, layer.totalScenes))
                .arg(canvas.label)
                .arg(canvas.fps)
                .arg(server_->stageUrl()));
        obsLinkBadge_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #10251C; color: #86EFAC; border: 1px solid #1E5A3C; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 700; }"));
        step1ExpandedBox_->setVisible(false);
        step1AlertBar_->setVisible(false);
        step1CompactBar_->setVisible(true);
        step1CompactLabel_->setText(QStringLiteral("✓ Conectado en \"%1\" (%2/%3)")
                                        .arg(sceneName)
                                        .arg(layer.scenesWithLayer)
                                        .arg(qMax(1, layer.totalScenes)));
        compactAllScenesBtn_->setVisible(layer.totalScenes > 1 && layer.scenesWithLayer < layer.totalScenes);
    } else if (layer.presence == jvera::core::ObsLayerPresence::HiddenInCurrentScene) {
        obsLinkBadge_->setText(
            QStringLiteral("👁 Capa OCULTA (ojito apagado) en \"%1\" — pulsa 'Activar y Subir' abajo")
                .arg(sceneName));
        obsLinkBadge_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #2B2110; color: #FDE68A; border: 1px solid #D97706; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 700; }"));
        step1ExpandedBox_->setVisible(false);
        step1CompactBar_->setVisible(false);
        step1AlertBar_->setVisible(true);
        step1AlertLabel_->setText(QStringLiteral("👁 La capa está oculta (ojito apagado) en \"%1\".").arg(sceneName));
        step1FixBtn_->setText(QStringLiteral("👁 Activar y Subir Arriba"));
    } else if (layer.presence == jvera::core::ObsLayerPresence::InOtherSceneOnly) {
        obsLinkBadge_->setText(
            QStringLiteral("⚠ Falta en \"%1\" (solo está en %2/%3 escenas) — agrégala con 1 clic")
                .arg(sceneName)
                .arg(layer.scenesWithLayer)
                .arg(qMax(1, layer.totalScenes)));
        obsLinkBadge_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #2B2110; color: #FDE68A; border: 1px solid #D97706; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 700; }"));
        step1ExpandedBox_->setVisible(false);
        step1CompactBar_->setVisible(false);
        step1AlertBar_->setVisible(true);
        step1AlertLabel_->setText(
            QStringLiteral("⚠ La capa no está en \"%1\" (solo en %2/%3 escenas).")
                .arg(sceneName)
                .arg(layer.scenesWithLayer)
                .arg(qMax(1, layer.totalScenes)));
        step1FixBtn_->setText(QStringLiteral("➕ Agregar a \"%1\"").arg(sceneName.left(18)));
    } else {
        obsLinkBadge_->setText(QStringLiteral("⚠ Paso 1 pendiente: pulsa '➕ Escena Actual' para ver los overlays en OBS"));
        obsLinkBadge_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #2B2110; color: #FDE68A; border: 1px solid #B45309; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 700; }"));
        step1ExpandedBox_->setVisible(true);
        step1CompactBar_->setVisible(false);
        step1AlertBar_->setVisible(false);
    }

    // Actualizar todas las cajas de URL en Pestaña 1 y Pestaña 2
    if (running) {
        quickStudioUrlEdit_->setText(server_->studioLocalUrl());
        stageUrlEdit_->setText(server_->stageUrl());
        studioUrlEdit_->setText(server_->studioLocalUrl());
        deckUrlEdit_->setText(server_->deckLocalUrl());
        lanStudioUrlEdit_->setText(server_->studioLanAuthenticatedUrl());
        lanDeckUrlEdit_->setText(server_->deckLanAuthenticatedUrl());
        lanQuickHostLabel_->setText(
            QStringLiteral("%1:%2   •   PIN: %3")
                .arg(server_->lanIpAddress())
                .arg(server_->port())
                .arg(server_->accessPin()));

        const auto allIps = jvera::core::localIpv4Addresses();
        QStringList altIps;
        const QString mainIp = server_->lanIpAddress();
        for (const QString &ip : allIps) {
            if (ip != mainIp) altIps.append(ip + QStringLiteral(":%1").arg(server_->port()));
        }
        altIps.sort();
        if (!altIps.isEmpty()) {
            altIpsLabel_->setText(QStringLiteral("Otras IPs de esta PC (si usas cable + Wi-Fi): %1").arg(altIps.join(QStringLiteral("  ·  "))));
            altIpsLabel_->setVisible(true);
        } else {
            altIpsLabel_->setVisible(false);
        }
    } else {
        const QString offTxt = QStringLiteral("(Servidor detenido — pulsa '▶ Iniciar' arriba)");
        quickStudioUrlEdit_->setText(offTxt);
        stageUrlEdit_->setText(offTxt);
        studioUrlEdit_->setText(offTxt);
        deckUrlEdit_->setText(offTxt);
        lanStudioUrlEdit_->setText(offTxt);
        lanDeckUrlEdit_->setText(offTxt);
        altIpsLabel_->setVisible(false);
    }

    if (running) {
        statusDot_->setStyleSheet(liveCount > 0
                                      ? QStringLiteral("font-size: 14px; color: #22C55E; border: none;")
                                      : QStringLiteral("font-size: 14px; color: #38BDF8; border: none;"));
        statusTitle_->setText(
            liveCount > 0
                ? QStringLiteral("EN AIRE • %1 overlay(s) (:%2)").arg(liveCount).arg(server_->port())
                : QStringLiteral("LISTO • Puerto :%1").arg(server_->port()));
        statusSub_->setText(
            QStringLiteral("%1 • %2 pantalla(s) conectada(s) • 180 plantillas offline")
                .arg(server_->allowLan() ? QStringLiteral("📡 Wi-Fi activo (IP %1)").arg(server_->lanIpAddress()) : QStringLiteral("🔒 Solo esta PC (127.0.0.1)"))
                .arg(server_->connectedSseClients()));

        toggleServerBtn_->setText(QStringLiteral("⏹ Detener"));
        toggleServerBtn_->setStyleSheet(QStringLiteral(
            "QPushButton { background-color: #2B1A1D; color: #FCA5A5; border: 1px solid #991B1B; border-radius: 6px; padding: 4px 8px; font-size: 10.5px; font-weight: 700; }"
            "QPushButton:hover { background-color: #DC2626; color: #FFFFFF; border-color: #EF4444; }"));

        if (server_->allowLan()) {
            pinBadgeLabel_->setText(QStringLiteral("🔐 PIN Wi-Fi: %1  •  IP PC: %2")
                                        .arg(server_->accessPin(), server_->lanIpAddress()));
            pinBadgeLabel_->setStyleSheet(QStringLiteral(
                "QLabel { background-color: #142B22; color: #86EFAC; border: 1px solid #22C55E; "
                "border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 700; }"));
        } else {
            pinBadgeLabel_->setText(QStringLiteral("🔒 Wi-Fi apagado — marca la casilla de arriba para mostrar tus enlaces de tablet"));
            pinBadgeLabel_->setStyleSheet(QStringLiteral(
                "QLabel { background-color: #11151E; color: #94A3B8; border: 1px solid #263044; "
                "border-radius: 6px; padding: 5px 8px; font-size: 10.5px; font-weight: 600; }"));
        }
        lanUrlsBox_->setVisible(server_->allowLan());
    } else {
        statusDot_->setStyleSheet(enabled
                                      ? QStringLiteral("font-size: 14px; color: #EF4444; border: none;")
                                      : QStringLiteral("font-size: 14px; color: #64748B; border: none;"));
        statusTitle_->setText(enabled ? QStringLiteral("ERROR DE PUERTO") : QStringLiteral("DETENIDO (AHORRO RAM)"));
        statusSub_->setText(enabled
                                ? QStringLiteral("No se pudo abrir el puerto local. Pulsa Iniciar para reintentar.")
                                : QStringLiteral("Servidor apagado • Puerto libre • 0 clientes activos."));

        toggleServerBtn_->setText(QStringLiteral("▶ Iniciar"));
        toggleServerBtn_->setStyleSheet(QStringLiteral(
            "QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 6px; padding: 4px 10px; font-size: 10.5px; font-weight: 700; }"
            "QPushButton:hover { background-color: #15803D; }"));

        pinBadgeLabel_->setText(QStringLiteral("💤 Servidor en reposo"));
        pinBadgeLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #11151E; color: #64748B; border: 1px solid #232B3D; "
            "border-radius: 6px; padding: 5px 8px; font-size: 10.5px; }"));
        lanUrlsBox_->setVisible(false);
    }

    lanToggleCheck_->setEnabled(running);
    regenPinBtn_->setEnabled(running && server_->allowLan());
    openStudioBtn_->setEnabled(running);
    deckBtn_->setEnabled(running);
    quickStudioCopyBtn_->setEnabled(running);
    addToObsBtn_->setEnabled(running);
    addToAllScenesBtn_->setEnabled(running);
    testPulseBtn_->setEnabled(running);
    compactAllScenesBtn_->setEnabled(running);
    step1FixBtn_->setEnabled(running);
    step1FixAllBtn_->setEnabled(running);
    stageTestBtn_->setEnabled(running);
    stageCopyBtn_->setEnabled(running);
    studioOpenBtn_->setEnabled(running);
    studioCopyBtn_->setEnabled(running);
    deckOpenBtn_->setEnabled(running);
    deckCopyBtn_->setEnabled(running);
    lanStudioCopyBtn_->setEnabled(running && server_->allowLan());
    lanDeckCopyBtn_->setEnabled(running && server_->allowLan());

    hideAllBtn_->setEnabled(running && liveCount > 0);
    if (scrollArea_) scrollArea_->setEnabled(running);
    refreshUpdateBannerVisibility();
}

void OverlaysDock::onToggleServerRunning()
{
    if (!server_) return;
    if (server_->isRunning()) {
        bool anyLive = false;
        for (const auto &it : server_->quickItems()) {
            if (it.visible) { anyLive = true; break; }
        }
        if (anyLive) {
            const auto ans = QMessageBox::question(
                this,
                QStringLiteral("Detener servidor de Overlays"),
                QStringLiteral("Tienes overlays visibles EN AIRE en este momento.\n\n"
                               "Si detienes el servidor, se liberará el puerto %1 y los gráficos dejarán de mostrarse hasta que pulses '▶ Iniciar'.\n\n"
                               "¿Deseas detener el servidor ahora?").arg(server_->port()),
                QMessageBox::Yes | QMessageBox::No,
                QMessageBox::No);
            if (ans != QMessageBox::Yes) return;
        }
        server_->setServerEnabled(false);
    } else {
        server_->setServerEnabled(true);
    }
}

void OverlaysDock::onUpdateInfoChanged(bool manualRequest)
{
    if (!server_) return;
    const QJsonObject u = server_->updateInfo();
    const bool hasUpd = u.value(QStringLiteral("hasUpdate")).toBool(false);
    const QString latest = u.value(QStringLiteral("latestVersion")).toString();
    const QString cur = u.value(QStringLiteral("currentVersion")).toString();
    const QString err = u.value(QStringLiteral("error")).toString();

    if (hasUpd) {
        updateBannerDismissed_ = false;
        updateBannerLabel_->setText(
            QStringLiteral("✨ Nueva versión disponible: v%1 (tienes v%2)").arg(latest, cur));
    }
    refreshUpdateBannerVisibility();

    if (manualRequest && !obs_frontend_streaming_active()) {
        if (!err.isEmpty()) {
            QMessageBox::warning(this, QStringLiteral("Comprobar actualizaciones"), err);
        } else if (hasUpd) {
            const auto ans = QMessageBox::information(
                this,
                QStringLiteral("Nueva versión disponible — v%1").arg(latest),
                QStringLiteral("Hay una nueva versión de JVERA OBS MultiSuite disponible (v%1).\n\n"
                               "Actualización limpia: cierra OBS y ejecuta el nuevo instalador .exe. "
                               "Conservará tus canales, plantillas propias y Biblias instaladas.\n\n"
                               "¿Deseas abrir la descarga ahora?").arg(latest),
                QMessageBox::Yes | QMessageBox::No,
                QMessageBox::Yes);
            if (ans == QMessageBox::Yes) {
                const QString url = u.value(QStringLiteral("installerDownloadUrl")).toString().isEmpty()
                                        ? u.value(QStringLiteral("releasePageUrl")).toString()
                                        : u.value(QStringLiteral("installerDownloadUrl")).toString();
                if (jvera::core::isSafeExternalGithubUrl(url)) QDesktopServices::openUrl(QUrl(url));
            }
        } else {
            QMessageBox::information(
                this,
                QStringLiteral("Estás al día"),
                QStringLiteral("Ya tienes instalada la versión más reciente de JVERA OBS MultiSuite (v%1).").arg(cur));
        }
    }
}

void OverlaysDock::refreshUpdateBannerVisibility()
{
    if (!updateBanner_ || !server_) return;
    const QJsonObject u = server_->updateInfo();
    const bool hasUpd = u.value(QStringLiteral("hasUpdate")).toBool(false);
    const QString latest = u.value(QStringLiteral("latestVersion")).toString();
    const bool isSkipped = !latest.isEmpty() && latest == server_->skippedUpdateVersion();

    bool anyOverlayLive = false;
    for (const auto &it : server_->quickItems()) {
        if (it.visible) { anyOverlayLive = true; break; }
    }
    const bool obsStreaming = obs_frontend_streaming_active();
    updateBanner_->setVisible(hasUpd && !updateBannerDismissed_ && !isSkipped && !anyOverlayLive && !obsStreaming);
}

void OverlaysDock::rebuildQuickList()
{
    if (!server_) return;

    const auto items = server_->quickItems();
    QString sig;
    sig.reserve(items.size() * 48);
    for (const auto &it : items) {
        sig += it.id + QLatin1Char('|') + it.name + QLatin1Char('|') + it.service + QLatin1Char('|') + (it.visible ? QLatin1Char('1') : QLatin1Char('0')) + QLatin1Char('\n');
    }
    if (sig == lastQuickListSignature_) {
        return;
    }
    lastQuickListSignature_ = sig;

    while (listLayout_->count() > 1) {
        QLayoutItem *item = listLayout_->takeAt(0);
        if (QWidget *w = item->widget()) w->deleteLater();
        delete item;
    }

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
        rl->setContentsMargins(8, 6, 8, 6);
        rl->setSpacing(7);

        auto *tag = new QLabel(QStringLiteral("%1").arg(serviceBadgeLabel(it.service)), row);
        tag->setStyleSheet(QStringLiteral(
            "QLabel { background-color: %1; color: #FFFFFF; border: none; border-radius: 5px; padding: 2px 6px; font-size: 9.5px; font-weight: 800; }")
                               .arg(accent));
        rl->addWidget(tag);

        auto *name = new QLabel(
            i < 9 ? QStringLiteral("[%1] %2").arg(i + 1).arg(it.name) : it.name, row);
        name->setTextFormat(Qt::PlainText);
        name->setStyleSheet(QStringLiteral("font-size: 11.5px; font-weight: 600; color: #F1F5F9; border: none;"));
        rl->addWidget(name, 1);

        auto *btn = new QPushButton(it.visible ? QStringLiteral("● EN AIRE") : QStringLiteral("▶ Mostrar"), row);
        btn->setCursor(Qt::PointingHandCursor);
        btn->setMinimumWidth(76);
        btn->setStyleSheet(
            it.visible
                ? QStringLiteral("QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 700; }"
                                 "QPushButton:hover { background-color: #DC2626; }")
                : QStringLiteral("QPushButton { background-color: #252D3F; color: #E2E8F0; border: 1px solid #394661; border-radius: 6px; padding: 5px 8px; font-size: 11px; font-weight: 600; }"
                                 "QPushButton:hover { background-color: #2563EB; color: #FFFFFF; border-color: #3B82F6; }"));
        connect(btn, &QPushButton::clicked, this, [this, id = it.id]() {
            if (server_) server_->toggleItemVisibility(id);
        });
        rl->addWidget(btn);

        listLayout_->insertWidget(listLayout_->count() - 1, row);
    }
}

void OverlaysDock::onOpenExternalStudio()
{
    if (!server_ || !server_->isRunning()) return;
    QDesktopServices::openUrl(QUrl(server_->studioLocalUrl()));
}

void OverlaysDock::onCopyStageUrl()
{
    if (!server_) return;
    copyToClipboardWithFeedback(server_->stageUrl(), stageCopyBtn_);
}

void OverlaysDock::onCopyLanUrl()
{
    if (!server_ || !server_->allowLan()) return;
    copyToClipboardWithFeedback(server_->studioLanAuthenticatedUrl(), lanStudioCopyBtn_);
}

void OverlaysDock::onOpenAssetsFolder()
{
    if (!server_) return;
    QDesktopServices::openUrl(QUrl::fromLocalFile(server_->assetsDir()));
}

void OverlaysDock::onOpenQuickGuide()
{
    if (!server_) return;
    QMessageBox::information(
        this,
        QStringLiteral("❓ ¿Cómo conectar JVERA Overlays en 3 pasos?"),
        QStringLiteral(
            "PASO 1 — PONER LA CAPA EN OBS (1 clic):\n"
            "• Pulsa '➕ Escena Actual' (o '🌐 Todas las Escenas').\n"
            "• Esto crea automáticamente una Fuente de Navegador en OBS apuntando a:\n"
            "  %1\n\n"
            "PASO 2 — ABRIR EL ESTUDIO PARA CREAR/MOSTRAR GRÁFICOS:\n"
            "• Pulsa '🎨 Abrir Estudio Visual' (se abre en Chrome/Edge en %2).\n"
            "• Cuando pulses '▶ EN AIRE' en cualquier overlay o versículo bíblico, aparecerá al instante en OBS.\n\n"
            "PASO 3 — CONTROL DESDE TABLET O CELULAR (OPCIONAL):\n"
            "• Entra a la pestaña '🔗 IPs y Enlaces' de este panel.\n"
            "• Activa 'Acceso Wi-Fi' y copia el enlace con PIN para abrirlo en tu tablet/celular en el mismo Wi-Fi.")
            .arg(server_->stageUrl(), server_->studioLocalUrl()));
}

void OverlaysDock::onTriggerTestPulse()
{
    if (!server_ || !server_->isRunning()) return;
    server_->triggerVisualTestPulse();
    if (testPulseBtn_) {
        const QString orig = testPulseBtn_->property("origLabel").toString().isEmpty()
                                 ? testPulseBtn_->text()
                                 : testPulseBtn_->property("origLabel").toString();
        testPulseBtn_->setProperty("origLabel", orig);
        testPulseBtn_->setText(QStringLiteral("✓ Enviado"));
        auto *timer = testPulseBtn_->findChild<QTimer *>(QStringLiteral("pulseResetTimer"));
        if (!timer) {
            timer = new QTimer(testPulseBtn_);
            timer->setObjectName(QStringLiteral("pulseResetTimer"));
            timer->setSingleShot(true);
            QPointer<QPushButton> safeBtn(testPulseBtn_);
            connect(timer, &QTimer::timeout, testPulseBtn_, [safeBtn]() {
                if (safeBtn) {
                    const QString restore = safeBtn->property("origLabel").toString();
                    if (!restore.isEmpty()) safeBtn->setText(restore);
                }
            });
        }
        timer->start(1800);
    }
}

void OverlaysDock::onAddBrowserSourceToObs()
{
    if (!server_ || !server_->isRunning()) return;
    // Delega en jvera::core::attachBrowserLayerToObs (configura fps_custom, obs_sceneitem_set_visible, OBS_ORDER_MOVE_TOP y obs_sceneitem_set_locked)
    const QJsonObject res = server_->attachOverlaySourceToObs(false);
    if (!res.value(QStringLiteral("ok")).toBool(false)) {
        QMessageBox::warning(this, QStringLiteral("No se pudo conectar en OBS"),
                             res.value(QStringLiteral("error")).toString());
        return;
    }
    refreshStatus();
    logInfo("Fuente de Navegador 'JVERA Overlays (Capa en Vivo)' conectada y elevada al tope en la escena actual.");
    QMessageBox::information(
        this,
        QStringLiteral("✓ Capa conectada en OBS"),
        QStringLiteral("La fuente '%1' quedó conectada arriba de todo y visible en tu escena actual:\n%2\n\n"
                       "• Resolución automática: %3 @ %4 fps (ojito ON, capa superior y bloqueada)\n"
                       "• Verás un aviso verde de confirmación durante 3 segundos en tu vista previa de OBS.\n\n"
                       "SIGUIENTE PASO: pulsa '🎨 Abrir Estudio Visual' y saca tus gráficos EN AIRE.")
            .arg(QString::fromUtf8(kOverlaySourceName), server_->stageUrl(), res.value(QStringLiteral("resolutionLabel")).toString())
            .arg(res.value(QStringLiteral("fps")).toInt(60)));
}

void OverlaysDock::onAddBrowserSourceToAllScenes()
{
    if (!server_ || !server_->isRunning()) return;
    const QJsonObject res = server_->attachOverlaySourceToObs(true);
    if (!res.value(QStringLiteral("ok")).toBool(false)) {
        QMessageBox::warning(this, QStringLiteral("No se pudo conectar en OBS"),
                             res.value(QStringLiteral("error")).toString());
        return;
    }
    refreshStatus();
    const int updated = res.value(QStringLiteral("updatedScenes")).toInt(0);
    const int added = res.value(QStringLiteral("addedCount")).toInt(0);
    logInfo("Capa global de overlays vinculada en " + std::to_string(updated) + " escena(s).");
    QMessageBox::information(
        this,
        QStringLiteral("🌐 Overlays conectados en TODAS las escenas"),
        QStringLiteral("Se vinculó '%1' en %2 escena(s) (%3 nuevas) apuntando a:\n%4\n\n"
                       "• Resolución automática: %5 @ %6 fps (ojito ON, capa superior y bloqueada)\n"
                       "• Verás un aviso verde de confirmación durante 3 segundos en OBS.\n\n"
                       "Ahora puedes cambiar de cámara sin perder tus overlays ni versículos.")
            .arg(QString::fromUtf8(kOverlaySourceName))
            .arg(updated)
            .arg(added)
            .arg(server_->stageUrl(), res.value(QStringLiteral("resolutionLabel")).toString())
            .arg(res.value(QStringLiteral("fps")).toInt(60)));
}

} // namespace jvera::overlays::ui
