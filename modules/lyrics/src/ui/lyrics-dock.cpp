#include "ui/lyrics-dock.hpp"
#include "plugin-macros.hpp"

#include <jvera/core/brand.hpp>
#include <jvera/core/display-manager.hpp>
#include <jvera/core/http-security.hpp>
#include <jvera/core/obs-scene-helper.hpp>
#include <jvera/core/qr-code.hpp>
#include <jvera/core/suite-backup-ui.hpp>
#include <obs-frontend-api.h>
#include <obs-module.h>
#include <util/bmem.h>

#include <QClipboard>
#include <QDesktopServices>
#include <QFrame>
#include <QGuiApplication>
#include <QHBoxLayout>
#include <QMessageBox>
#include <QScrollArea>
#include <QStyle>
#include <QTimer>
#include <QUrl>
#include <QVBoxLayout>

namespace jvera::lyrics::ui {

LyricsDock::LyricsDock(LyricsServer *server, QWidget *parent)
    : QWidget(parent), server_(server)
{
    setObjectName(QStringLiteral("JveraLyricsDock"));
    setMinimumWidth(256);
    setStyleSheet(QStringLiteral(R"(
        QWidget#JveraLyricsDock {
            background-color: #111520;
            color: #F1F5F9;
            font-family: "Segoe UI", "Inter", sans-serif;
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
            padding: 6px 9px;
            margin-right: 4px;
            font-size: 10.5px;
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
            background-color: #2563EB; color: #FFFFFF; border: none;
            border-radius: 8px; padding: 8px 11px; font-weight: 700; font-size: 11.5px;
        }
        QPushButton#PrimaryBtn:hover { background-color: #1D4ED8; }
        QPushButton#PrimaryBtn:disabled { background-color: #1E293B; color: #64748B; }
        QPushButton#GreenBtn {
            background-color: #16A34A; color: #FFFFFF; border: none;
            border-radius: 7px; padding: 7px 10px; font-weight: 700; font-size: 11.5px;
        }
        QPushButton#GreenBtn:hover { background-color: #15803D; }
        QPushButton#GreenBtn:disabled { background-color: #1E293B; color: #64748B; }
        QPushButton#AmberBtn {
            background-color: #D97706; color: #FFFFFF; border: none;
            border-radius: 7px; padding: 7px 10px; font-weight: 700; font-size: 11.5px;
        }
        QPushButton#AmberBtn:hover { background-color: #B45309; }
        QPushButton#AmberBtn:disabled { background-color: #1E293B; color: #64748B; }
        QPushButton#RedBtn {
            background-color: #DC2626; color: #FFFFFF; border: none;
            border-radius: 7px; padding: 7px 10px; font-weight: 700; font-size: 11.5px;
        }
        QPushButton#RedBtn:hover { background-color: #B91C1C; }
        QPushButton#GhostBtn {
            background-color: #1E2536; color: #CBD5E1; border: 1px solid #303C56;
            border-radius: 7px; padding: 5px 9px; font-weight: 600; font-size: 11px;
        }
        QPushButton#GhostBtn:hover { background-color: #29334A; color: #FFFFFF; }
        QPushButton#GhostBtn:disabled { color: #64748B; background-color: #151923; }
        QComboBox {
            background-color: #0D1119; color: #F8FAFC; border: 1px solid #2E3A52;
            border-radius: 6px; padding: 5px 8px; font-size: 11px;
        }
        QCheckBox { color: #E2E8F0; font-size: 11px; font-weight: 600; spacing: 6px; }
        QScrollArea { border: none; background: transparent; }
    )"));

    buildUi();
    refreshSongsCombo();
    refreshMonitorsCombo();
    refreshStatus();

    connect(server_, &LyricsServer::serverStatusChanged, this, &LyricsDock::refreshStatus);
    connect(server_, &LyricsServer::obsSceneChanged, this, &LyricsDock::refreshStatus);
    connect(server_, &LyricsServer::stateUpdated, this, &LyricsDock::refreshStatus);
    connect(server_, &LyricsServer::libraryUpdated, this, [this]() {
        refreshSongsCombo();
        refreshStatus();
    });
    connect(server_, &LyricsServer::clientCountChanged, this, [this](int) { refreshStatus(); });
    connect(server_, &LyricsServer::updateInfoChanged, this, &LyricsDock::onUpdateInfoChanged);
    connect(qGuiApp, &QGuiApplication::screenAdded, this, [this](QScreen *) { refreshMonitorsCombo(); });
    connect(qGuiApp, &QGuiApplication::screenRemoved, this, [this](QScreen *) { refreshMonitorsCombo(); });

    // Sondeo ligero cada 2.5s SOLO cuando el Dock es visible para detectar cambios manuales de ojito/fuente en OBS
    auto *watchTimer = new QTimer(this);
    watchTimer->setInterval(2500);
    connect(watchTimer, &QTimer::timeout, this, &LyricsDock::pollObsPresenceIfVisible);
    watchTimer->start();
}

void LyricsDock::pollObsPresenceIfVisible()
{
    if (!isVisible() || !server_) return;
    const auto st = jvera::core::inspectBrowserLayerInObs("JVERA Letras (Stream)", QStringLiteral("/stream"));
    const QString sig = QStringLiteral("%1|%2|%3|%4")
                            .arg(static_cast<int>(st.presence))
                            .arg(st.currentSceneName)
                            .arg(st.scenesWithLayer)
                            .arg(st.totalScenes);
    if (sig != lastObsPresenceSignature_) {
        refreshStatus();
    }
}

void LyricsDock::copyToClipboardWithFeedback(const QString &text, QPushButton *btn)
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

QFrame *LyricsDock::createUrlRowCard(QWidget *parent,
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

void LyricsDock::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(9, 9, 9, 9);
    root->setSpacing(8);

    // 0. Cinta de marca + botón Detener/Iniciar
    auto *brandStrip = new QFrame(this);
    brandStrip->setObjectName(QStringLiteral("BrandStrip"));
    auto *bsL = new QHBoxLayout(brandStrip);
    bsL->setContentsMargins(9, 7, 9, 7);
    bsL->setSpacing(8);

    auto *logo = new QLabel(brandStrip);
    logo->setFixedSize(28, 28);
    logo->setPixmap(jvera::core::loadBrandPixmap("jvera-icon.png", 28));
    bsL->addWidget(logo);

    auto *col = new QVBoxLayout();
    col->setSpacing(0);
    auto *ttl = new QLabel(QStringLiteral("JVERA Letras & Proyección"), brandStrip);
    ttl->setStyleSheet(QStringLiteral("font-size: 12.5px; font-weight: 800; color: #F8FAFC; border: none;"));
    auto *sub = new QLabel(
        QStringLiteral("v%1 • Juan Vera · JudaServices.com").arg(QString::fromUtf8(JVERA_LYRICS_VERSION)),
        brandStrip);
    sub->setStyleSheet(QStringLiteral("font-size: 10px; font-weight: 600; color: #38BDF8; border: none;"));
    col->addWidget(ttl);
    col->addWidget(sub);
    bsL->addLayout(col, 1);

    toggleServerBtn_ = new QPushButton(QStringLiteral("⏹ Detener"), brandStrip);
    toggleServerBtn_->setCursor(Qt::PointingHandCursor);
    toggleServerBtn_->setToolTip(QStringLiteral("Detiene o inicia el servidor de Letras para ahorrar RAM y liberar el puerto."));
    connect(toggleServerBtn_, &QPushButton::clicked, this, &LyricsDock::onToggleServerRunning);
    bsL->addWidget(toggleServerBtn_);
    root->addWidget(brandStrip);

    // 1. Cabecera de estado + acceso directo a IPs
    auto *hdrCard = new QFrame(this);
    hdrCard->setObjectName(QStringLiteral("Card"));
    auto *hl = new QVBoxLayout(hdrCard);
    hl->setContentsMargins(10, 8, 10, 8);
    hl->setSpacing(4);

    auto *stRow = new QHBoxLayout();
    statusDot_ = new QLabel(QStringLiteral("●"), hdrCard);
    statusDot_->setStyleSheet(QStringLiteral("font-size: 14px; color: #38BDF8; border: none;"));
    statusTitle_ = new QLabel(QStringLiteral("ACTIVO"), hdrCard);
    statusTitle_->setStyleSheet(QStringLiteral("font-size: 12px; font-weight: 800; color: #F8FAFC; border: none;"));
    stRow->addWidget(statusDot_);
    stRow->addWidget(statusTitle_, 1);

    auto *jumpIpsBtn = new QPushButton(QStringLiteral("🔗 Ver IPs"), hdrCard);
    jumpIpsBtn->setObjectName(QStringLiteral("GhostBtn"));
    jumpIpsBtn->setCursor(Qt::PointingHandCursor);
    jumpIpsBtn->setToolTip(QStringLiteral("Ver todas las direcciones (IPs/URLs) para OBS, Proyector, Cantantes y Tablet Wi-Fi"));
    connect(jumpIpsBtn, &QPushButton::clicked, this, [this]() {
        if (tabs_) tabs_->setCurrentIndex(2);
    });
    stRow->addWidget(jumpIpsBtn);
    hl->addLayout(stRow);

    statusSub_ = new QLabel(hdrCard);
    statusSub_->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #94A3B8; border: none;"));
    statusSub_->setWordWrap(true);
    hl->addWidget(statusSub_);

    canvasInfoLabel_ = new QLabel(hdrCard);
    canvasInfoLabel_->setWordWrap(true);
    canvasInfoLabel_->setTextInteractionFlags(Qt::TextSelectableByMouse);
    hl->addWidget(canvasInfoLabel_);
    root->addWidget(hdrCard);

    // 1b. Banner discreto de actualización (oculto automáticamente mientras transmites o hay letras en aire)
    updateBanner_ = new QFrame(this);
    updateBanner_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #162921; border: 1px solid #22C55E; border-radius: 9px; }"));
    auto *ubL = new QVBoxLayout(updateBanner_);
    ubL->setContentsMargins(9, 6, 9, 6);
    ubL->setSpacing(5);
    auto *ubTop = new QHBoxLayout();
    updateBannerLabel_ = new QLabel(updateBanner_);
    updateBannerLabel_->setWordWrap(true);
    updateBannerLabel_->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 700; color: #86EFAC; border: none;"));
    ubTop->addWidget(updateBannerLabel_, 1);
    auto *ubClose = new QPushButton(QStringLiteral("✕"), updateBanner_);
    ubClose->setFixedSize(20, 20);
    ubClose->setCursor(Qt::PointingHandCursor);
    ubClose->setStyleSheet(QStringLiteral("QPushButton { background: transparent; color: #86EFAC; border: none; font-weight: 700; }"));
    connect(ubClose, &QPushButton::clicked, this, [this]() {
        updateBannerDismissed_ = true;
        refreshUpdateBannerVisibility();
    });
    ubTop->addWidget(ubClose);
    ubL->addLayout(ubTop);
    auto *ubDl = new QPushButton(QStringLiteral("⬇ Descargar nueva versión (.exe)"), updateBanner_);
    ubDl->setObjectName(QStringLiteral("GreenBtn"));
    ubDl->setCursor(Qt::PointingHandCursor);
    connect(ubDl, &QPushButton::clicked, this, [this]() {
        if (!server_) return;
        const QJsonObject u = server_->updateInfo();
        const QString url = u.value(QStringLiteral("installerDownloadUrl")).toString().isEmpty()
                                ? u.value(QStringLiteral("releasePageUrl")).toString()
                                : u.value(QStringLiteral("installerDownloadUrl")).toString();
        if (jvera::core::isSafeExternalGithubUrl(url)) QDesktopServices::openUrl(QUrl(url));
    });
    ubL->addWidget(ubDl);
    updateBanner_->setVisible(false);
    root->addWidget(updateBanner_);

    // 2. Pestañas intuitivas: [🎵 En Vivo] | [🖥 Proyector] | [🔗 IPs y Enlaces]
    tabs_ = new QTabWidget(this);

    // --- PESTAÑA 1: EN VIVO (PASO 1 -> PASO 2 + CONTROL RÁPIDO) ---
    auto *liveScroll = new QScrollArea(tabs_);
    liveScroll->setWidgetResizable(true);
    liveScroll->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);

    auto *liveTab = new QWidget(liveScroll);
    auto *liveLay = new QVBoxLayout(liveTab);
    liveLay->setContentsMargins(0, 6, 2, 4);
    liveLay->setSpacing(8);

    // Pasos 1 y 2 (Paso 1 auto-colapsa cuando la capa ya está activa en la escena actual)
    auto *stepsCard = new QFrame(liveTab);
    stepsCard->setObjectName(QStringLiteral("Card"));
    auto *sl = new QVBoxLayout(stepsCard);
    sl->setContentsMargins(10, 9, 10, 9);
    sl->setSpacing(6);

    // 1A) Paso 1 Expandido
    step1ExpandedBox_ = new QWidget(stepsCard);
    auto *s1ExpLay = new QVBoxLayout(step1ExpandedBox_);
    s1ExpLay->setContentsMargins(0, 0, 0, 0);
    s1ExpLay->setSpacing(5);

    auto *s1 = new QLabel(QStringLiteral("PASO 1 · Conectar letras al Stream de OBS"), step1ExpandedBox_);
    s1->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 800; color: #86EFAC; border: none;"));
    s1ExpLay->addWidget(s1);

    auto *obsRow = new QHBoxLayout();
    obsRow->setSpacing(6);
    addObsBtn_ = new QPushButton(QStringLiteral("➕ Escena Actual"), step1ExpandedBox_);
    addObsBtn_->setObjectName(QStringLiteral("GreenBtn"));
    addObsBtn_->setCursor(Qt::PointingHandCursor);
    addObsBtn_->setToolTip(QStringLiteral("Agrega la capa JVERA Letras (Stream) arriba de todo, con ojito ON y bloqueada."));
    connect(addObsBtn_, &QPushButton::clicked, this, &LyricsDock::onAddStreamSourceToObs);

    addAllObsBtn_ = new QPushButton(QStringLiteral("🌐 Todas Escenas"), step1ExpandedBox_);
    addAllObsBtn_->setObjectName(QStringLiteral("GhostBtn"));
    addAllObsBtn_->setCursor(Qt::PointingHandCursor);
    addAllObsBtn_->setToolTip(QStringLiteral("Vincula la capa de Letras en TODAS tus escenas de OBS."));
    connect(addAllObsBtn_, &QPushButton::clicked, this, &LyricsDock::onAddStreamSourceToAllScenes);

    obsRow->addWidget(addObsBtn_, 1);
    obsRow->addWidget(addAllObsBtn_, 1);
    s1ExpLay->addLayout(obsRow);
    sl->addWidget(step1ExpandedBox_);

    // 1B) Paso 1 Compacto (cuando ya está conectada en la escena actual)
    step1CompactBar_ = new QFrame(stepsCard);
    step1CompactBar_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #10251C; border: 1px solid #1E5A3C; border-radius: 7px; }"));
    auto *s1CompLay = new QHBoxLayout(step1CompactBar_);
    s1CompLay->setContentsMargins(8, 5, 6, 5);
    s1CompLay->setSpacing(5);
    step1CompactLabel_ = new QLabel(QStringLiteral("✓ Conectado"), step1CompactBar_);
    step1CompactLabel_->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 700; color: #86EFAC; border: none;"));
    step1CompactLabel_->setWordWrap(true);
    s1CompLay->addWidget(step1CompactLabel_, 1);

    testPulseBtn_ = new QPushButton(QStringLiteral("👁 Probar"), step1CompactBar_);
    testPulseBtn_->setObjectName(QStringLiteral("GhostBtn"));
    testPulseBtn_->setCursor(Qt::PointingHandCursor);
    testPulseBtn_->setToolTip(QStringLiteral("Muestra durante 3 segundos un aviso verde en OBS para confirmar que la capa recibe señal."));
    connect(testPulseBtn_, &QPushButton::clicked, this, &LyricsDock::onTriggerTestPulse);
    s1CompLay->addWidget(testPulseBtn_);

    compactAllObsBtn_ = new QPushButton(QStringLiteral("🌐 Todas"), step1CompactBar_);
    compactAllObsBtn_->setObjectName(QStringLiteral("GhostBtn"));
    compactAllObsBtn_->setCursor(Qt::PointingHandCursor);
    compactAllObsBtn_->setToolTip(QStringLiteral("Sincronizar la capa de Letras en TODAS las escenas de OBS."));
    connect(compactAllObsBtn_, &QPushButton::clicked, this, &LyricsDock::onAddStreamSourceToAllScenes);
    s1CompLay->addWidget(compactAllObsBtn_);
    step1CompactBar_->setVisible(false);
    sl->addWidget(step1CompactBar_);

    // 1C) Paso 1 Alerta (ojito apagado o solo en otra escena)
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

    auto *alertRow = new QHBoxLayout();
    alertRow->setSpacing(5);
    step1FixBtn_ = new QPushButton(QStringLiteral("➕ Conectar Aquí"), step1AlertBar_);
    step1FixBtn_->setObjectName(QStringLiteral("GreenBtn"));
    step1FixBtn_->setCursor(Qt::PointingHandCursor);
    connect(step1FixBtn_, &QPushButton::clicked, this, &LyricsDock::onAddStreamSourceToObs);
    alertRow->addWidget(step1FixBtn_, 1);

    step1FixAllBtn_ = new QPushButton(QStringLiteral("🌐 Todas"), step1AlertBar_);
    step1FixAllBtn_->setObjectName(QStringLiteral("GhostBtn"));
    step1FixAllBtn_->setCursor(Qt::PointingHandCursor);
    connect(step1FixAllBtn_, &QPushButton::clicked, this, &LyricsDock::onAddStreamSourceToAllScenes);
    alertRow->addWidget(step1FixAllBtn_);
    s1AlertLay->addLayout(alertRow);
    step1AlertBar_->setVisible(false);
    sl->addWidget(step1AlertBar_);

    auto *s2 = new QLabel(QStringLiteral("PASO 2 · Estudio de Canciones (o copiar URL para navegador)"), stepsCard);
    s2->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 800; color: #93C5FD; border: none; padding-top: 2px;"));
    sl->addWidget(s2);

    openStudioBtn_ = new QPushButton(QStringLiteral("🎵  Abrir Estudio de Letras (Cancionero + Setlist)"), stepsCard);
    openStudioBtn_->setObjectName(QStringLiteral("PrimaryBtn"));
    openStudioBtn_->setCursor(Qt::PointingHandCursor);
    connect(openStudioBtn_, &QPushButton::clicked, this, [this]() {
        if (server_ && server_->isRunning()) QDesktopServices::openUrl(QUrl(server_->studioLocalUrl()));
    });
    sl->addWidget(openStudioBtn_);

    // URL directa visible en Pestaña 1 para quien prefiera abrirla en Chrome/Edge manualmente
    auto *quickUrlRow = new QHBoxLayout();
    quickUrlRow->setSpacing(5);
    quickStudioUrlEdit_ = new QLineEdit(stepsCard);
    quickStudioUrlEdit_->setObjectName(QStringLiteral("UrlBox"));
    quickStudioUrlEdit_->setReadOnly(true);
    quickStudioUrlEdit_->setToolTip(QStringLiteral("Dirección del Estudio de Letras para abrir en el navegador de esta PC."));
    quickUrlRow->addWidget(quickStudioUrlEdit_, 1);

    quickStudioCopyBtn_ = new QPushButton(QStringLiteral("📋"), stepsCard);
    quickStudioCopyBtn_->setObjectName(QStringLiteral("GhostBtn"));
    quickStudioCopyBtn_->setFixedWidth(34);
    quickStudioCopyBtn_->setCursor(Qt::PointingHandCursor);
    quickStudioCopyBtn_->setToolTip(QStringLiteral("Copiar URL del Estudio de Letras"));
    connect(quickStudioCopyBtn_, &QPushButton::clicked, this, [this]() {
        if (quickStudioUrlEdit_) copyToClipboardWithFeedback(quickStudioUrlEdit_->text().trimmed(), quickStudioCopyBtn_);
    });
    quickUrlRow->addWidget(quickStudioCopyBtn_);
    sl->addLayout(quickUrlRow);

    liveLay->addWidget(stepsCard);

    // Control rápido en vivo
    auto *liveCard = new QFrame(liveTab);
    liveCard->setObjectName(QStringLiteral("Card"));
    auto *ll = new QVBoxLayout(liveCard);
    ll->setContentsMargins(10, 9, 10, 9);
    ll->setSpacing(6);

    auto *liveHdr = new QLabel(QStringLiteral("CONTROL RÁPIDO EN VIVO (o usa Atajos de OBS)"), liveCard);
    liveHdr->setStyleSheet(QStringLiteral("font-size: 10px; font-weight: 800; color: #94A3B8; border: none;"));
    ll->addWidget(liveHdr);

    songCombo_ = new QComboBox(liveCard);
    connect(songCombo_, QOverload<int>::of(&QComboBox::currentIndexChanged), this, [this](int idx) {
        if (server_ && idx >= 0) server_->selectSong(songCombo_->itemData(idx).toString());
    });
    ll->addWidget(songCombo_);

    slidePreviewLabel_ = new QLabel(liveCard);
    slidePreviewLabel_->setWordWrap(true);
    slidePreviewLabel_->setAlignment(Qt::AlignCenter);
    slidePreviewLabel_->setMinimumHeight(64);
    slidePreviewLabel_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #0D1119; color: #F8FAFC; border: 1px solid #2A344B; "
        "border-radius: 8px; padding: 7px; font-size: 11px; font-weight: 600; }"));
    ll->addWidget(slidePreviewLabel_);

    auto *navRow = new QHBoxLayout();
    navRow->setSpacing(5);
    prevBtn_ = new QPushButton(QStringLiteral("◀ Ant"), liveCard);
    prevBtn_->setObjectName(QStringLiteral("GhostBtn"));
    prevBtn_->setCursor(Qt::PointingHandCursor);
    connect(prevBtn_, &QPushButton::clicked, this, [this]() { if (server_) server_->stepSlide(-1); });

    airBtn_ = new QPushButton(QStringLiteral("▶ AL AIRE"), liveCard);
    airBtn_->setObjectName(QStringLiteral("GreenBtn"));
    airBtn_->setCursor(Qt::PointingHandCursor);
    connect(airBtn_, &QPushButton::clicked, this, [this]() { if (server_) server_->toggleLive(); });

    nextBtn_ = new QPushButton(QStringLiteral("Sig ▶"), liveCard);
    nextBtn_->setObjectName(QStringLiteral("GhostBtn"));
    nextBtn_->setCursor(Qt::PointingHandCursor);
    connect(nextBtn_, &QPushButton::clicked, this, [this]() { if (server_) server_->stepSlide(1); });

    navRow->addWidget(prevBtn_);
    navRow->addWidget(airBtn_, 1);
    navRow->addWidget(nextBtn_);
    ll->addLayout(navRow);

    auto *modeRow = new QHBoxLayout();
    modeRow->setSpacing(5);
    clearTextBtn_ = new QPushButton(QStringLiteral("🖼 Fondo"), liveCard);
    clearTextBtn_->setObjectName(QStringLiteral("GhostBtn"));
    clearTextBtn_->setCursor(Qt::PointingHandCursor);
    connect(clearTextBtn_, &QPushButton::clicked, this, [this]() { if (server_) server_->toggleClearText(); });

    logoBtn_ = new QPushButton(QStringLiteral("🏷 Logo"), liveCard);
    logoBtn_->setObjectName(QStringLiteral("GhostBtn"));
    logoBtn_->setCursor(Qt::PointingHandCursor);
    connect(logoBtn_, &QPushButton::clicked, this, [this]() { if (server_) server_->toggleLogo(); });

    blackoutBtn_ = new QPushButton(QStringLiteral("⬛ Negro"), liveCard);
    blackoutBtn_->setObjectName(QStringLiteral("GhostBtn"));
    blackoutBtn_->setCursor(Qt::PointingHandCursor);
    connect(blackoutBtn_, &QPushButton::clicked, this, [this]() { if (server_) server_->toggleBlackout(); });

    modeRow->addWidget(clearTextBtn_, 1);
    modeRow->addWidget(logoBtn_, 1);
    modeRow->addWidget(blackoutBtn_, 1);
    ll->addLayout(modeRow);
    liveLay->addWidget(liveCard);
    liveLay->addStretch(1);

    liveScroll->setWidget(liveTab);
    tabs_->addTab(liveScroll, QStringLiteral("🎵 En Vivo"));

    // --- PESTAÑA 2: PROYECTOR MULTIMONITOR (HDMI / TV / CANTANTES) ---
    auto *monTab = new QWidget(tabs_);
    auto *monTabLay = new QVBoxLayout(monTab);
    monTabLay->setContentsMargins(0, 6, 0, 0);
    monTabLay->setSpacing(8);

    auto *monTip = new QLabel(
        QStringLiteral("🖥 Proyección por cable HDMI (sin abrir navegador manualmente):\n"
                       "1) Conecta tu proyector/TV en Windows con Win+P → 'Extender'.\n"
                       "2) Pulsa '🔎 Identificar' para ver el número en cada pantalla.\n"
                       "3) Elige la pantalla secundaria abajo y pulsa 'Proyectar Aquí'."),
        monTab);
    monTip->setWordWrap(true);
    monTip->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #1F1910; color: #FDE68A; border: 1px solid #92400E; "
        "border-radius: 8px; padding: 8px 9px; font-size: 10.5px; }"));
    monTabLay->addWidget(monTip);

    auto *monCard = new QFrame(monTab);
    monCard->setObjectName(QStringLiteral("Card"));
    auto *ml = new QVBoxLayout(monCard);
    ml->setContentsMargins(10, 9, 10, 9);
    ml->setSpacing(7);

    auto *monTop = new QHBoxLayout();
    auto *monLbl = new QLabel(QStringLiteral("PANTALLA DE DESTINO"), monCard);
    monLbl->setStyleSheet(QStringLiteral("font-size: 10px; font-weight: 800; color: #F59E0B; border: none;"));
    monTop->addWidget(monLbl, 1);

    identifyMonBtn_ = new QPushButton(QStringLiteral("🔎 Identificar"), monCard);
    identifyMonBtn_->setObjectName(QStringLiteral("GhostBtn"));
    identifyMonBtn_->setCursor(Qt::PointingHandCursor);
    connect(identifyMonBtn_, &QPushButton::clicked, this, [this]() {
        refreshMonitorsCombo();
        if (server_) server_->identifyMonitors();
    });
    monTop->addWidget(identifyMonBtn_);
    ml->addLayout(monTop);

    monitorCombo_ = new QComboBox(monCard);
    ml->addWidget(monitorCombo_);

    openStageBtn_ = new QPushButton(QStringLiteral("🖥 Proyectar Templo Aquí (Pantalla Completa)"), monCard);
    openStageBtn_->setObjectName(QStringLiteral("AmberBtn"));
    openStageBtn_->setCursor(Qt::PointingHandCursor);
    connect(openStageBtn_, &QPushButton::clicked, this, &LyricsDock::onLaunchStageOnSelectedMonitor);
    ml->addWidget(openStageBtn_);

    openConfBtn_ = new QPushButton(QStringLiteral("🎤 Abrir Monitor Cantantes Aquí (Pantalla Completa)"), monCard);
    openConfBtn_->setObjectName(QStringLiteral("GhostBtn"));
    openConfBtn_->setCursor(Qt::PointingHandCursor);
    connect(openConfBtn_, &QPushButton::clicked, this, &LyricsDock::onLaunchConfidenceOnSelectedMonitor);
    ml->addWidget(openConfBtn_);

    auto *escNote = new QLabel(QStringLiteral("Tip: Para cerrar el proyector nativo OBS, presiona la tecla ESC sobre esa pantalla."), monCard);
    escNote->setWordWrap(true);
    escNote->setStyleSheet(QStringLiteral("font-size: 10px; color: #94A3B8; border: none;"));
    ml->addWidget(escNote);

    monTabLay->addWidget(monCard);
    monTabLay->addStretch(1);
    tabs_->addTab(monTab, QStringLiteral("🖥 Proyector"));

    // --- PESTAÑA 3: ENLACES / IPs / WI-FI (TODAS LAS URLs VISIBLES Y COPIABLES) ---
    auto *linksScroll = new QScrollArea(tabs_);
    linksScroll->setWidgetResizable(true);
    linksScroll->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);

    auto *linksTab = new QWidget(linksScroll);
    auto *linksLay = new QVBoxLayout(linksTab);
    linksLay->setContentsMargins(0, 6, 2, 4);
    linksLay->setSpacing(8);

    auto *linksTip = new QLabel(
        QStringLiteral("💡 Cada dirección sirve para una pantalla distinta. Usa '↗' para abrirla directo en tu navegador o '📋 Copiar' para pegarla en OBS o en otro dispositivo."),
        linksTab);
    linksTip->setWordWrap(true);
    linksTip->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #0D1628; color: #BAE6FD; border: 1px solid #1E3A5F; "
        "border-radius: 8px; padding: 7px 9px; font-size: 10.5px; }"));
    linksLay->addWidget(linksTip);

    linksLay->addWidget(createUrlRowCard(
        linksTab,
        QStringLiteral("1) 🎵 Estudio de Letras — Control PC (Navegador)"),
        QStringLiteral("Ábrela en Chrome/Edge para elegir canciones, editar letras y pasar estrofas."),
        studioUrlEdit_, studioOpenBtn_, studioCopyBtn_, true));

    QPushButton *unusedStreamOpen = nullptr;
    auto *streamCard = createUrlRowCard(
        linksTab,
        QStringLiteral("2) 📺 Capa Letras para OBS (Fuente de Navegador)"),
        QStringLiteral("Transparente para tu transmisión en vivo (o usa '➕ Escena Actual' en 1 clic)."),
        streamUrlEdit_, unusedStreamOpen, streamCopyBtn_, false);
    streamTestBtn_ = new QPushButton(QStringLiteral("👁 Probar señal en OBS (3 seg)"), streamCard);
    streamTestBtn_->setObjectName(QStringLiteral("GhostBtn"));
    streamTestBtn_->setCursor(Qt::PointingHandCursor);
    connect(streamTestBtn_, &QPushButton::clicked, this, &LyricsDock::onTriggerTestPulse);
    if (auto *v = qobject_cast<QVBoxLayout *>(streamCard->layout())) v->addWidget(streamTestBtn_);
    linksLay->addWidget(streamCard);

    linksLay->addWidget(createUrlRowCard(
        linksTab,
        QStringLiteral("3) 🖥 Proyector del Templo (Navegador / Smart TV)"),
        QStringLiteral("Fondo animado + letras grandes a pantalla completa (doble clic = fullscreen)."),
        stageUrlEdit_, stageOpenBtn_, stageCopyBtn_, true));

    linksLay->addWidget(createUrlRowCard(
        linksTab,
        QStringLiteral("4) 🎤 Monitor Cantantes / Músicos (Escenario)"),
        QStringLiteral("Muestra estrofa actual, siguiente estrofa, reloj y avisos al púlpito."),
        confUrlEdit_, confOpenBtn_, confCopyBtn_, true));

    // Sección Wi-Fi para Tablet / Celular / TV
    auto *wifiCard = new QFrame(linksTab);
    wifiCard->setObjectName(QStringLiteral("Card"));
    auto *wl = new QVBoxLayout(wifiCard);
    wl->setContentsMargins(10, 9, 10, 9);
    wl->setSpacing(6);

    auto *wTitle = new QLabel(QStringLiteral("📱 ENLACES WI-FI PARA TABLET / CELULAR / ESCENARIO"), wifiCard);
    wTitle->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 800; color: #86EFAC; border: none;"));
    wl->addWidget(wTitle);

    lanToggleCheck_ = new QCheckBox(QStringLiteral("Activar acceso Wi-Fi en red local (con PIN)"), wifiCard);
    lanToggleCheck_->setCursor(Qt::PointingHandCursor);
    connect(lanToggleCheck_, &QCheckBox::toggled, this, [this](bool on) {
        if (server_) server_->setLanAccess(on);
    });
    wl->addWidget(lanToggleCheck_);

    auto *pinRow = new QHBoxLayout();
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

    // Código QR Wi-Fi nativo para escaneo instantáneo desde celular / tablet (sin abrir navegador)
    wifiQrLabel_ = new QLabel(lanUrlsBox_);
    wifiQrLabel_->setAlignment(Qt::AlignCenter);
    wifiQrLabel_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #FFFFFF; border-radius: 9px; padding: 6px; border: 2px solid #2563EB; }"));
    wifiQrLabel_->setVisible(false);
    lanInner->addWidget(wifiQrLabel_, 0, Qt::AlignHCenter);

    // Caja corta para escribir a mano en Tablet / Smart TV / iPad en tarima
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

    QPushButton *u1 = nullptr, *u2 = nullptr, *u3 = nullptr;
    lanInner->addWidget(createUrlRowCard(
        lanUrlsBox_,
        QStringLiteral("Controlar Letras desde Tablet (Wi-Fi + PIN)"),
        QStringLiteral("Abre este enlace en el navegador de tu tablet o laptop:"),
        lanStudioUrlEdit_, u1, lanStudioCopyBtn_, false));

    lanInner->addWidget(createUrlRowCard(
        lanUrlsBox_,
        QStringLiteral("Proyector Templo por Wi-Fi (Smart TV / otra PC)"),
        QStringLiteral("Proyecta letras inalámbricamente sin cable HDMI:"),
        lanStageUrlEdit_, u2, lanStageCopyBtn_, false));

    lanInner->addWidget(createUrlRowCard(
        lanUrlsBox_,
        QStringLiteral("Monitor Cantantes por Wi-Fi (iPad / Tablet en tarima)"),
        QStringLiteral("Pon una tablet frente al grupo de alabanza con este enlace:"),
        lanConfUrlEdit_, u3, lanConfCopyBtn_, false));

    auto *fwTip = new QLabel(
        QStringLiteral("🛡 ¿No carga en la tablet o Smart TV? Verifica que estén en el mismo Wi-Fi y permite OBS Studio en el Firewall de Windows (puerto TCP 4490)."),
        lanUrlsBox_);
    fwTip->setWordWrap(true);
    fwTip->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #1F1910; color: #FDE68A; border: 1px solid #78350F; "
        "border-radius: 6px; padding: 6px 8px; font-size: 10px; }"));
    lanInner->addWidget(fwTip);

    wl->addWidget(lanUrlsBox_);
    linksLay->addWidget(wifiCard);
    linksLay->addStretch(1);

    linksScroll->setWidget(linksTab);
    tabs_->addTab(linksScroll, QStringLiteral("🔗 IPs y Enlaces"));

    root->addWidget(tabs_, 1);

    // 3. Pie compacto: Guía + Respaldo Total Suite + JudaServices
    auto *footRow = new QHBoxLayout();
    footRow->setSpacing(4);
    guideBtn_ = new QPushButton(QStringLiteral("?"), this);
    guideBtn_->setObjectName(QStringLiteral("GhostBtn"));
    guideBtn_->setFixedWidth(26);
    guideBtn_->setCursor(Qt::PointingHandCursor);
    guideBtn_->setToolTip(QStringLiteral("Guía rápida de conexión (OBS + Proyector + Wi-Fi)"));
    connect(guideBtn_, &QPushButton::clicked, this, &LyricsDock::onOpenQuickGuide);
    footRow->addWidget(guideBtn_);

    auto *backupBtn = new QPushButton(QStringLiteral("💾"), this);
    backupBtn->setObjectName(QStringLiteral("GhostBtn"));
    backupBtn->setFixedWidth(26);
    backupBtn->setCursor(Qt::PointingHandCursor);
    backupBtn->setToolTip(QStringLiteral("Respaldo / Restauración Total de tu Iglesia (.jverabackup)"));
    connect(backupBtn, &QPushButton::clicked, this, [this]() {
        QString cfgDir;
        if (char *raw = obs_module_config_path("")) {
            cfgDir = QString::fromUtf8(raw);
            bfree(raw);
        }
        jvera::core::showSuiteBackupDialog(this, cfgDir);
    });
    footRow->addWidget(backupBtn);

    auto *checkUpdBtn = new QPushButton(QStringLiteral("🔄"), this);
    checkUpdBtn->setObjectName(QStringLiteral("GhostBtn"));
    checkUpdBtn->setFixedWidth(26);
    checkUpdBtn->setCursor(Qt::PointingHandCursor);
    checkUpdBtn->setToolTip(QStringLiteral("Buscar actualizaciones de JVERA OBS MultiSuite"));
    connect(checkUpdBtn, &QPushButton::clicked, this, [this]() {
        if (server_) server_->checkForUpdates(true);
    });
    footRow->addWidget(checkUpdBtn);

    auto *foot = new QLabel(
        QStringLiteral("v%1 • <a href=\"https://judaservices.com\" style=\"color:#38BDF8;text-decoration:none;font-weight:700;\">JudaServices.com</a>")
            .arg(QString::fromUtf8(JVERA_LYRICS_VERSION)),
        this);
    foot->setOpenExternalLinks(true);
    foot->setAlignment(Qt::AlignRight | Qt::AlignVCenter);
    foot->setStyleSheet(QStringLiteral("font-size: 10px; color: #94A3B8;"));
    footRow->addWidget(foot, 1);
    root->addLayout(footRow);
}

void LyricsDock::refreshMonitorsCombo()
{
    if (!monitorCombo_) return;
    const auto mons = jvera::core::listConnectedMonitors();
    const int saved = server_ ? server_->stageMonitorIndex() : -1;
    monitorCombo_->blockSignals(true);
    monitorCombo_->clear();
    int pick = 0;
    for (int i = 0; i < mons.size(); ++i) {
        monitorCombo_->addItem(mons[i].label, mons[i].index);
        if (saved == mons[i].index) pick = i;
    }
    if (saved < 0 && mons.size() >= 2) pick = 1;
    if (monitorCombo_->count() > 0) monitorCombo_->setCurrentIndex(pick);
    monitorCombo_->blockSignals(false);
}

void LyricsDock::refreshSongsCombo()
{
    if (!server_) return;
    const QString curId = server_->buildLivePayload().value(QStringLiteral("songId")).toString();
    songCombo_->blockSignals(true);
    songCombo_->clear();
    int matchIdx = 0;
    const auto list = server_->quickSongs();
    for (int i = 0; i < list.size(); ++i) {
        const auto &s = list[i];
        songCombo_->addItem(
            s.key.isEmpty() ? QStringLiteral("%1 (%2)").arg(s.title).arg(s.slideCount)
                            : QStringLiteral("%1 [%2] (%3)").arg(s.title, s.key).arg(s.slideCount),
            s.id);
        if (s.id == curId) matchIdx = i;
    }
    if (songCombo_->count() > 0) songCombo_->setCurrentIndex(matchIdx);
    songCombo_->blockSignals(false);
}

void LyricsDock::refreshStatus()
{
    if (!server_) return;
    const bool running = server_->isRunning();
    const bool enabled = server_->isServerEnabled();
    const QJsonObject live = server_->buildLivePayload();
    const QJsonObject obsSt = server_->buildObsStatusJson();
    const bool isAir = live.value(QStringLiteral("live")).toBool(false);
    const bool isBlk = live.value(QStringLiteral("blackout")).toBool(false);
    const bool isClr = live.value(QStringLiteral("clearText")).toBool(false);
    const bool isLogo = live.value(QStringLiteral("showLogo")).toBool(false);

    lanToggleCheck_->blockSignals(true);
    lanToggleCheck_->setChecked(server_->allowLan());
    lanToggleCheck_->blockSignals(false);

    const auto layer = jvera::core::inspectBrowserLayerInObs("JVERA Letras (Stream)", QStringLiteral("/stream"));
    const QString sceneName = layer.currentSceneName.isEmpty() ? QStringLiteral("actual") : layer.currentSceneName;
    const QString canvasLbl = obsSt.value(QStringLiteral("canvasLabel")).toString();
    const int canvasFps = obsSt.value(QStringLiteral("fps")).toInt(60);
    lastObsPresenceSignature_ = QStringLiteral("%1|%2|%3|%4")
                                    .arg(static_cast<int>(layer.presence))
                                    .arg(layer.currentSceneName)
                                    .arg(layer.scenesWithLayer)
                                    .arg(layer.totalScenes);

    if (layer.presence == jvera::core::ObsLayerPresence::ActiveInCurrentScene) {
        canvasInfoLabel_->setText(
            QStringLiteral("✓ Capa activa en \"%1\" (%2/%3 escenas • %4 @ %5fps)  •  %6")
                .arg(sceneName)
                .arg(layer.scenesWithLayer)
                .arg(qMax(1, layer.totalScenes))
                .arg(canvasLbl)
                .arg(canvasFps)
                .arg(server_->streamUrl()));
        canvasInfoLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #10251C; color: #86EFAC; border: 1px solid #1E5A3C; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 700; }"));
        step1ExpandedBox_->setVisible(false);
        step1AlertBar_->setVisible(false);
        step1CompactBar_->setVisible(true);
        step1CompactLabel_->setText(QStringLiteral("✓ Conectado en \"%1\" (%2/%3)")
                                        .arg(sceneName)
                                        .arg(layer.scenesWithLayer)
                                        .arg(qMax(1, layer.totalScenes)));
        compactAllObsBtn_->setVisible(layer.totalScenes > 1 && layer.scenesWithLayer < layer.totalScenes);
    } else if (layer.presence == jvera::core::ObsLayerPresence::HiddenInCurrentScene) {
        canvasInfoLabel_->setText(
            QStringLiteral("👁 Capa OCULTA (ojito apagado) en \"%1\" — pulsa 'Activar y Subir' abajo")
                .arg(sceneName));
        canvasInfoLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #2B2110; color: #FDE68A; border: 1px solid #D97706; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 700; }"));
        step1ExpandedBox_->setVisible(false);
        step1CompactBar_->setVisible(false);
        step1AlertBar_->setVisible(true);
        step1AlertBar_->setStyleSheet(QStringLiteral(
            "QFrame { background-color: #2B2110; border: 1px solid #D97706; border-radius: 7px; }"));
        step1AlertLabel_->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 700; color: #FDE68A; border: none;"));
        step1AlertLabel_->setText(QStringLiteral("👁 La capa de Letras está oculta (ojito apagado) en \"%1\".").arg(sceneName));
        step1FixBtn_->setText(QStringLiteral("👁 Activar y Subir Arriba"));
    } else if (layer.presence == jvera::core::ObsLayerPresence::InOtherSceneOnly) {
        canvasInfoLabel_->setText(
            QStringLiteral("ℹ Escena \"%1\" sin letras (activa en %2/%3 escenas)")
                .arg(sceneName)
                .arg(layer.scenesWithLayer)
                .arg(qMax(1, layer.totalScenes)));
        canvasInfoLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #11192A; color: #93C5FD; border: 1px solid #263B5E; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 600; }"));
        step1ExpandedBox_->setVisible(false);
        step1CompactBar_->setVisible(false);
        step1AlertBar_->setVisible(true);
        step1AlertBar_->setStyleSheet(QStringLiteral(
            "QFrame { background-color: #101A2C; border: 1px solid #2563EB; border-radius: 7px; }"));
        step1AlertLabel_->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 600; color: #BAE6FD; border: none;"));
        step1AlertLabel_->setText(
            QStringLiteral("ℹ Escena \"%1\" sin capa de letras (conectada en %2/%3 escenas).")
                .arg(sceneName)
                .arg(layer.scenesWithLayer)
                .arg(qMax(1, layer.totalScenes)));
        step1FixBtn_->setText(QStringLiteral("➕ Añadir aquí"));
    } else {
        canvasInfoLabel_->setText(
            QStringLiteral("⚠ Paso 1 pendiente: pulsa '➕ Escena Actual' para ver las letras en OBS (%1)")
                .arg(canvasLbl));
        canvasInfoLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #2B2110; color: #FDE68A; border: 1px solid #B45309; "
            "border-radius: 6px; padding: 4px 7px; font-size: 10px; font-weight: 700; }"));
        step1ExpandedBox_->setVisible(true);
        step1CompactBar_->setVisible(false);
        step1AlertBar_->setVisible(false);
    }

    // Actualizar todas las cajas de URL en Pestaña 1 y Pestaña 3
    if (running) {
        const QString lanBase = QStringLiteral("http://%1:%2").arg(server_->lanIpAddress()).arg(server_->port());
        quickStudioUrlEdit_->setText(server_->studioLocalUrl());
        studioUrlEdit_->setText(server_->studioLocalUrl());
        streamUrlEdit_->setText(server_->streamUrl());
        stageUrlEdit_->setText(server_->stageUrl());
        confUrlEdit_->setText(server_->confidenceUrl());
        lanStudioUrlEdit_->setText(server_->studioLanUrl());
        lanStageUrlEdit_->setText(lanBase + QStringLiteral("/stage"));
        lanConfUrlEdit_->setText(lanBase + QStringLiteral("/confidence"));
        lanQuickHostLabel_->setText(
            QStringLiteral("%1:%2   •   PIN: %3")
                .arg(server_->lanIpAddress())
                .arg(server_->port())
                .arg(server_->accessPin()));

        if (wifiQrLabel_) {
            const QString mainIp = server_->lanIpAddress();
            const bool showQr = server_->allowLan() && !mainIp.isEmpty() && mainIp != QStringLiteral("127.0.0.1");
            if (showQr) {
                const QPixmap qrPx = jvera::core::renderQrPixmap(server_->studioLanUrl(), 144);
                wifiQrLabel_->setPixmap(qrPx);
                wifiQrLabel_->setToolTip(QStringLiteral("Escanea para abrir %1 (te pedirá el PIN %2)")
                                             .arg(server_->studioLanUrl(), server_->accessPin()));
                wifiQrLabel_->setVisible(!qrPx.isNull());
            } else {
                wifiQrLabel_->setVisible(false);
            }
        }

        const auto allIps = jvera::core::localIpv4Addresses();
        QStringList altIps;
        const QString mainIp = server_->lanIpAddress();
        for (const QString &ip : allIps) {
            if (ip != mainIp) altIps.append(ip + QStringLiteral(":%1").arg(server_->port()));
        }
        altIps.sort();
        if (!altIps.isEmpty()) {
            altIpsLabel_->setText(QStringLiteral("Otras IPs de esta PC: %1").arg(altIps.join(QStringLiteral("  ·  "))));
            altIpsLabel_->setVisible(true);
        } else {
            altIpsLabel_->setVisible(false);
        }
    } else {
        const QString offTxt = QStringLiteral("(Servidor detenido — pulsa '▶ Iniciar' arriba)");
        quickStudioUrlEdit_->setText(offTxt);
        studioUrlEdit_->setText(offTxt);
        streamUrlEdit_->setText(offTxt);
        stageUrlEdit_->setText(offTxt);
        confUrlEdit_->setText(offTxt);
        lanStudioUrlEdit_->setText(offTxt);
        lanStageUrlEdit_->setText(offTxt);
        lanConfUrlEdit_->setText(offTxt);
        altIpsLabel_->setVisible(false);
    }

    if (running) {
        statusDot_->setStyleSheet(isAir ? QStringLiteral("font-size: 14px; color: #22C55E; border: none;")
                                        : QStringLiteral("font-size: 14px; color: #38BDF8; border: none;"));
        statusTitle_->setText(isAir ? QStringLiteral("EN AIRE • Puerto :%1").arg(server_->port())
                                    : QStringLiteral("LISTO • Puerto :%1").arg(server_->port()));
        statusSub_->setText(QStringLiteral("%1 • %2 pantalla(s) • %3 canciones • %4 monitor(es)")
                                .arg(server_->allowLan() ? QStringLiteral("📡 Wi-Fi (%1)").arg(server_->lanIpAddress()) : QStringLiteral("🔒 Solo esta PC"))
                                .arg(server_->connectedSseClients())
                                .arg(live.value(QStringLiteral("songCount")).toInt(0))
                                .arg(obsSt.value(QStringLiteral("monitorCount")).toInt(1)));
        toggleServerBtn_->setText(QStringLiteral("⏹ Detener"));
        toggleServerBtn_->setStyleSheet(QStringLiteral(
            "QPushButton { background-color: #2B1A1D; color: #FCA5A5; border: 1px solid #991B1B; border-radius: 6px; padding: 4px 8px; font-size: 10.5px; font-weight: 700; }"
            "QPushButton:hover { background-color: #DC2626; color: #FFFFFF; }"));
        pinBadgeLabel_->setText(server_->allowLan()
                                    ? QStringLiteral("🔐 PIN Wi-Fi: %1  •  IP PC: %2").arg(server_->accessPin(), server_->lanIpAddress())
                                    : QStringLiteral("🔒 Wi-Fi apagado — marca la casilla de arriba para mostrar enlaces de tablet/escenario"));
        pinBadgeLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: %1; color: %2; border: 1px solid %3; border-radius: 6px; padding: 5px 8px; font-size: 10.5px; font-weight: 700; }")
                                          .arg(server_->allowLan() ? QStringLiteral("#142B22") : QStringLiteral("#0D1119"),
                                               server_->allowLan() ? QStringLiteral("#86EFAC") : QStringLiteral("#94A3B8"),
                                               server_->allowLan() ? QStringLiteral("#22C55E") : QStringLiteral("#263044")));
        lanUrlsBox_->setVisible(server_->allowLan());
    } else {
        statusDot_->setStyleSheet(enabled ? QStringLiteral("font-size: 14px; color: #EF4444; border: none;")
                                          : QStringLiteral("font-size: 14px; color: #64748B; border: none;"));
        statusTitle_->setText(enabled ? QStringLiteral("ERROR DE PUERTO") : QStringLiteral("DETENIDO (AHORRO RAM)"));
        statusSub_->setText(QStringLiteral("Servidor apagado • Puerto libre • 0 clientes activos."));
        toggleServerBtn_->setText(QStringLiteral("▶ Iniciar"));
        toggleServerBtn_->setStyleSheet(QStringLiteral(
            "QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 6px; padding: 4px 9px; font-size: 10.5px; font-weight: 700; }"));
        pinBadgeLabel_->setText(QStringLiteral("💤 Servidor en reposo"));
        pinBadgeLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #0D1119; color: #64748B; border: 1px solid #232B3D; border-radius: 6px; padding: 5px 8px; font-size: 10.5px; }"));
        lanUrlsBox_->setVisible(false);
    }

    const QString tag = live.value(QStringLiteral("currentTag")).toString();
    const QString txt = live.value(QStringLiteral("currentText")).toString();
    const int idx = live.value(QStringLiteral("slideIndex")).toInt(0) + 1;
    const int tot = live.value(QStringLiteral("totalSlides")).toInt(0);
    slidePreviewLabel_->setText(
        tot > 0 ? QStringLiteral("[%1 • %2/%3]\n%4").arg(tag).arg(idx).arg(tot).arg(txt)
                : QStringLiteral("Abre el Estudio de Letras para añadir canciones."));

    if (lastAirState_ != isAir) {
        lastAirState_ = isAir;
        airBtn_->setText(isAir ? QStringLiteral("■ QUITAR") : QStringLiteral("▶ AL AIRE"));
        airBtn_->setObjectName(isAir ? QStringLiteral("RedBtn") : QStringLiteral("GreenBtn"));
        airBtn_->style()->unpolish(airBtn_);
        airBtn_->style()->polish(airBtn_);
    }

    clearTextBtn_->setText(isClr ? QStringLiteral("🖼 Fondo*") : QStringLiteral("🖼 Fondo"));
    logoBtn_->setText(isLogo ? QStringLiteral("🏷 Logo*") : QStringLiteral("🏷 Logo"));
    blackoutBtn_->setText(isBlk ? QStringLiteral("⬛ Negro*") : QStringLiteral("⬛ Negro"));

    const QString activeId = live.value(QStringLiteral("songId")).toString();
    const int curComboIdx = songCombo_->findData(activeId);
    if (curComboIdx >= 0 && songCombo_->currentIndex() != curComboIdx) {
        songCombo_->blockSignals(true);
        songCombo_->setCurrentIndex(curComboIdx);
        songCombo_->blockSignals(false);
    }

    lanToggleCheck_->setEnabled(running);
    regenPinBtn_->setEnabled(running && server_->allowLan());
    openStudioBtn_->setEnabled(running);
    quickStudioCopyBtn_->setEnabled(running);
    addObsBtn_->setEnabled(running);
    addAllObsBtn_->setEnabled(running);
    testPulseBtn_->setEnabled(running);
    compactAllObsBtn_->setEnabled(running);
    step1FixBtn_->setEnabled(running);
    step1FixAllBtn_->setEnabled(running);
    streamTestBtn_->setEnabled(running);
    openStageBtn_->setEnabled(running);
    openConfBtn_->setEnabled(running);
    prevBtn_->setEnabled(running);
    airBtn_->setEnabled(running);
    nextBtn_->setEnabled(running);
    clearTextBtn_->setEnabled(running);
    logoBtn_->setEnabled(running);
    blackoutBtn_->setEnabled(running);

    studioOpenBtn_->setEnabled(running);
    studioCopyBtn_->setEnabled(running);
    streamCopyBtn_->setEnabled(running);
    stageOpenBtn_->setEnabled(running);
    stageCopyBtn_->setEnabled(running);
    confOpenBtn_->setEnabled(running);
    confCopyBtn_->setEnabled(running);
    lanStudioCopyBtn_->setEnabled(running && server_->allowLan());
    lanStageCopyBtn_->setEnabled(running && server_->allowLan());
    lanConfCopyBtn_->setEnabled(running && server_->allowLan());
    refreshUpdateBannerVisibility();
}

void LyricsDock::refreshUpdateBannerVisibility()
{
    if (!updateBanner_ || !server_) return;
    const QJsonObject u = server_->updateInfo();
    const bool hasUpd = u.value(QStringLiteral("hasUpdate")).toBool(false);
    const bool liveNow = server_->buildLivePayload().value(QStringLiteral("live")).toBool(false);
    const bool streaming = obs_frontend_streaming_active();
    const bool show = hasUpd && !updateBannerDismissed_ && !liveNow && !streaming;
    if (show && updateBannerLabel_) {
        updateBannerLabel_->setText(
            QStringLiteral("✨ Nueva versión disponible: v%1 (tienes v%2)")
                .arg(u.value(QStringLiteral("latestVersion")).toString(),
                     u.value(QStringLiteral("currentVersion")).toString()));
    }
    updateBanner_->setVisible(show);
}

void LyricsDock::onUpdateInfoChanged(bool manualRequest)
{
    refreshUpdateBannerVisibility();
    if (!manualRequest || !server_) return;
    const QJsonObject u = server_->updateInfo();
    const QString err = u.value(QStringLiteral("error")).toString();
    if (!err.isEmpty()) {
        QMessageBox::warning(this, QStringLiteral("Actualizaciones"), err);
        return;
    }
    if (u.value(QStringLiteral("hasUpdate")).toBool(false)) {
        updateBannerDismissed_ = false;
        refreshUpdateBannerVisibility();
    } else {
        QMessageBox::information(
            this,
            QStringLiteral("JVERA OBS MultiSuite al día"),
            QStringLiteral("Ya tienes instalada la versión más reciente (v%1).")
                .arg(u.value(QStringLiteral("currentVersion")).toString()));
    }
}

void LyricsDock::onToggleServerRunning()
{
    if (!server_) return;
    server_->setServerEnabled(!server_->isRunning());
}

void LyricsDock::onTriggerTestPulse()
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

void LyricsDock::onAddStreamSourceToObs()
{
    if (!server_) return;
    const QJsonObject res = server_->attachStreamSourceToObs(false, QStringLiteral("auto"));
    if (!res.value(QStringLiteral("ok")).toBool(false)) {
        QMessageBox::warning(this, QStringLiteral("Error"), res.value(QStringLiteral("error")).toString());
        return;
    }
    refreshStatus();
    QMessageBox::information(
        this,
        QStringLiteral("🎵 ¡Paso 1 listo! Letras conectadas en OBS"),
        QStringLiteral("Fuente 'JVERA Letras (Stream)' vinculada arriba de todo y visible:\n%1\n\n"
                       "• Resolución: %2 @ %3 fps (ojito ON, capa superior y bloqueada)\n"
                       "• Verás un aviso verde de confirmación durante 3 segundos en OBS.\n\n"
                       "SIGUIENTE PASO: pulsa '🎵 Abrir Estudio de Letras' o usa '▶ AL AIRE' aquí mismo.")
            .arg(server_->streamUrl(), res.value(QStringLiteral("resolutionLabel")).toString())
            .arg(res.value(QStringLiteral("fps")).toInt(60)));
}

void LyricsDock::onAddStreamSourceToAllScenes()
{
    if (!server_) return;
    const QJsonObject res = server_->attachStreamSourceToObs(true, QStringLiteral("auto"));
    if (!res.value(QStringLiteral("ok")).toBool(false)) {
        QMessageBox::warning(this, QStringLiteral("Error"), res.value(QStringLiteral("error")).toString());
        return;
    }
    refreshStatus();
    QMessageBox::information(
        this,
        QStringLiteral("🌐 Letras vinculadas en TODAS las escenas"),
        QStringLiteral("Se sincronizó 'JVERA Letras (Stream)' en %1 escena(s) (%2 nuevas) apuntando a:\n%3\n\n"
                       "• Resolución automática: %4 @ %5 fps (ojito ON, capa superior y bloqueada)\n"
                       "• Verás un aviso verde de confirmación durante 3 segundos en OBS.\n\n"
                       "Ahora puedes cambiar de cámara en OBS sin que desaparezcan las letras.")
            .arg(res.value(QStringLiteral("updatedScenes")).toInt(0))
            .arg(res.value(QStringLiteral("addedCount")).toInt(0))
            .arg(server_->streamUrl(), res.value(QStringLiteral("resolutionLabel")).toString())
            .arg(res.value(QStringLiteral("fps")).toInt(60)));
}

void LyricsDock::onLaunchStageOnSelectedMonitor()
{
    if (!server_) return;
    const int monIdx = monitorCombo_->currentData().toInt();
    const QJsonObject res = server_->launchMonitorOutput(QStringLiteral("stage"), monIdx, QStringLiteral("obs-projector"));
    if (!res.value(QStringLiteral("ok")).toBool(false)) {
        QMessageBox::warning(this, QStringLiteral("Error"), res.value(QStringLiteral("error")).toString());
    }
}

void LyricsDock::onLaunchConfidenceOnSelectedMonitor()
{
    if (!server_) return;
    const int monIdx = monitorCombo_->currentData().toInt();
    const QJsonObject res = server_->launchMonitorOutput(QStringLiteral("confidence"), monIdx, QStringLiteral("obs-projector"));
    if (!res.value(QStringLiteral("ok")).toBool(false)) {
        QMessageBox::warning(this, QStringLiteral("Error"), res.value(QStringLiteral("error")).toString());
    }
}

void LyricsDock::onOpenQuickGuide()
{
    if (!server_) return;
    QMessageBox::information(
        this,
        QStringLiteral("❓ ¿Cómo conectar JVERA Letras en 3 pasos?"),
        QStringLiteral(
            "PASO 1 — STREAM EN OBS (1 clic):\n"
            "• En la pestaña '🎵 En Vivo', pulsa '➕ Escena Actual' (o '🌐 Todas Escenas').\n"
            "• Conecta automáticamente la capa transparente %1 a la resolución exacta de OBS.\n\n"
            "PASO 2 — CONTROLAR CANCIONES:\n"
            "• Pulsa '🎵 Abrir Estudio de Letras' (abre %2 en tu navegador) o controla las estrofas directo desde este panel.\n\n"
            "PASO 3 — PROYECTOR DEL TEMPLO / CANTANTES / TABLET:\n"
            "• Con cable HDMI: entra a la pestaña '🖥 Proyector', pulsa '🔎 Identificar' y luego 'Proyectar Templo Aquí'.\n"
            "• Por navegador o Wi-Fi: entra a la pestaña '🔗 IPs y Enlaces' para ver y copiar cada dirección (Proyector %3, Cantantes %4 y enlaces Wi-Fi con PIN).")
            .arg(server_->streamUrl(), server_->studioLocalUrl(), server_->stageUrl(), server_->confidenceUrl()));
}

} // namespace jvera::lyrics::ui
