#include "ui/info-guide-dialog.hpp"
#include "platform-presets.hpp"
#include "plugin-macros.hpp"
#include "ui/theme-styles.hpp"

#include <jvera/core/http-security.hpp>

#include <QDesktopServices>
#include <QGridLayout>
#include <QHBoxLayout>
#include <QScrollArea>
#include <QUrl>
#include <QVBoxLayout>
#include <cmath>

namespace iglesia::ui {

InfoGuideDialog::InfoGuideDialog(StreamManager *manager,
                                 TabIndex initialTab,
                                 QWidget *parent)
    : QDialog(parent), manager_(manager)
{
    setWindowTitle(QStringLiteral("JVERA OBS MultiSuite • Multi-RTMP — Guía, Plataformas y Acerca de"));
    setMinimumSize(700, 590);
    resize(740, 645);
    setStyleSheet(QStringLiteral(R"(
        QDialog {
            background-color: #111520;
            color: #F1F5F9;
            font-family: "Segoe UI", "Inter", sans-serif;
            font-size: 12px;
        }
        QTabWidget::pane {
            border: 1px solid #2A344B;
            border-radius: 10px;
            background-color: #161B27;
            padding: 6px;
        }
        QTabBar::tab {
            background-color: #19202F;
            color: #94A3B8;
            border: 1px solid #2A344B;
            border-bottom: none;
            border-top-left-radius: 8px;
            border-top-right-radius: 8px;
            padding: 9px 15px;
            margin-right: 4px;
            font-weight: 600;
        }
        QTabBar::tab:selected {
            background-color: #2563EB;
            color: #FFFFFF;
            border-color: #38BDF8;
        }
        QFrame#CardBox {
            background-color: #1B2232;
            border: 1px solid #2B3650;
            border-radius: 10px;
        }
        QFrame#BrandHeroCard {
            background-color: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #17233B, stop:1 #1A2033);
            border: 1px solid #2D4573;
            border-radius: 12px;
        }
        QPushButton#PrimaryBtn {
            background-color: #2563EB;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 8px 14px;
            font-weight: 700;
        }
        QPushButton#PrimaryBtn:hover { background-color: #1D4ED8; }
        QPushButton#GreenBtn {
            background-color: #16A34A;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 9px 16px;
            font-weight: 700;
        }
        QPushButton#GreenBtn:hover { background-color: #15803D; }
        QPushButton#GhostBtn {
            background-color: #232938;
            color: #CBD5E1;
            border: 1px solid #334155;
            border-radius: 8px;
            padding: 8px 12px;
            font-weight: 600;
        }
        QPushButton#GhostBtn:hover { background-color: #2D3548; color: #FFFFFF; }
        QPlainTextEdit {
            background-color: #10141D;
            color: #E2E8F0;
            border: 1px solid #2B3448;
            border-radius: 8px;
            padding: 8px;
            font-size: 11.5px;
        }
    )"));

    buildUi();
    selectTab(initialTab);

    if (manager_ && manager_->updateChecker()) {
        auto *uc = manager_->updateChecker();
        currentUpdateInfo_ = uc->lastResult();
        refreshUpdateUi();
        if (uc->isChecking()) {
            checkNowBtn_->setEnabled(false);
            checkNowBtn_->setText(QStringLiteral("Comprobando..."));
        }

        connect(uc, &UpdateChecker::checkingStateChanged, this, [this](bool busy) {
            checkNowBtn_->setEnabled(!busy);
            checkNowBtn_->setText(busy ? QStringLiteral("Comprobando...")
                                       : QStringLiteral("🔄 Buscar actualizaciones ahora"));
        });
        connect(uc, &UpdateChecker::updateAvailable, this, [this](const UpdateInfo &info, bool) {
            showUpdateInfo(info);
        });
        connect(uc, &UpdateChecker::upToDate, this, [this](const QString &ver, bool) {
            currentUpdateInfo_.hasUpdate = false;
            updateStatusBadge_->setText(QStringLiteral("✓ Al día (v%1)").arg(ver));
            updateStatusBadge_->setStyleSheet(QStringLiteral(
                "QLabel { background-color: #143B28; color: #4ADE80; border-radius: 10px; padding: 4px 10px; font-weight: 700; }"));
            updateStatusMsg_->setText(QStringLiteral("Estás usando la versión más reciente de JVERA OBS MultiSuite."));
            releaseCard_->setVisible(false);
        });
        connect(uc, &UpdateChecker::checkFailed, this, [this](const QString &msg, bool) {
            updateStatusBadge_->setText(QStringLiteral("Aviso"));
            updateStatusBadge_->setStyleSheet(QStringLiteral(
                "QLabel { background-color: #422E0D; color: #FCD34D; border-radius: 10px; padding: 4px 10px; font-weight: 700; }"));
            updateStatusMsg_->setText(msg);
        });
    }
}

void InfoGuideDialog::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(16, 14, 16, 14);
    root->setSpacing(12);

    // Cabecera oficial JVERA OBS MultiSuite
    auto *hdrRow = new QHBoxLayout();
    hdrRow->setSpacing(12);
    auto *logo = new QLabel(this);
    logo->setPixmap(loadJveraBrandPixmap(44));
    logo->setFixedSize(44, 44);
    hdrRow->addWidget(logo);

    auto *titleCol = new QVBoxLayout();
    titleCol->setSpacing(2);
    auto *t = new QLabel(QStringLiteral("JVERA OBS MultiSuite — Multi-RTMP v%1").arg(QString::fromUtf8(IGLESIA_PLUGIN_VERSION)), this);
    t->setStyleSheet(QStringLiteral("font-size: 16.5px; font-weight: 800; color: #FFFFFF;"));
    auto *s = new QLabel(QStringLiteral("Por Juan Vera · JudaServices.com — Guía de plataformas, internet, atajos OBS y actualizaciones."), this);
    s->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #94A3B8;"));
    titleCol->addWidget(t);
    titleCol->addWidget(s);
    hdrRow->addLayout(titleCol, 1);
    root->addLayout(hdrRow);

    // Pestañas
    tabs_ = new QTabWidget(this);
    tabs_->addTab(buildPlatformsTab(), QStringLiteral("🌐 Plataformas Soportadas"));
    tabs_->addTab(buildCompatibilityTab(), QStringLiteral("💻 Compatibilidad e Internet"));
    tabs_->addTab(buildUpdatesTab(), QStringLiteral("🔄 Actualizaciones"));
    tabs_->addTab(buildAboutTab(), QStringLiteral("👨‍💻 Juan Vera · Juda Services"));
    root->addWidget(tabs_, 1);

    // Pie
    auto *footer = new QHBoxLayout();
    footer->addStretch(1);
    auto *closeBtn = new QPushButton(QStringLiteral("Cerrar"), this);
    closeBtn->setObjectName(QStringLiteral("GhostBtn"));
    connect(closeBtn, &QPushButton::clicked, this, &QDialog::accept);
    footer->addWidget(closeBtn);
    root->addLayout(footer);
}

QWidget *InfoGuideDialog::buildPlatformsTab()
{
    auto *scroll = new QScrollArea(this);
    scroll->setWidgetResizable(true);
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setStyleSheet(QStringLiteral("QScrollArea { background: transparent; }"));

    auto *container = new QWidget();
    container->setStyleSheet(QStringLiteral("background: transparent;"));
    auto *layout = new QVBoxLayout(container);
    layout->setContentsMargins(6, 6, 8, 6);
    layout->setSpacing(9);

    auto *intro = new QLabel(
        QStringLiteral("JVERA Multi-RTMP soporta cualquier plataforma compatible con RTMP o RTMPS cifrado. "
                       "Estas 9 plataformas ya vienen preconfiguradas con guías paso a paso en español:"),
        container);
    intro->setWordWrap(true);
    intro->setStyleSheet(QStringLiteral("color: #CBD5E1; font-size: 11.5px; margin-bottom: 4px;"));
    layout->addWidget(intro);

    for (const auto &p : getPlatformPresets()) {
        auto *card = new QFrame(container);
        card->setStyleSheet(QStringLiteral(
            "QFrame { background-color: #1E2433; border: 1px solid #2E374B; border-left: 4px solid %1; border-radius: 9px; }")
                                .arg(p.colorHex));
        auto *cl = new QVBoxLayout(card);
        cl->setContentsMargins(11, 9, 11, 9);
        cl->setSpacing(6);

        auto *top = new QHBoxLayout();
        top->setSpacing(9);
        auto *ico = new QLabel(card);
        ico->setPixmap(createPlatformBadgePixmap(p.id, 32));
        ico->setFixedSize(32, 32);
        top->addWidget(ico);

        auto *nameCol = new QVBoxLayout();
        nameCol->setSpacing(1);
        auto *nm = new QLabel(p.name, card);
        nm->setStyleSheet(QStringLiteral("font-size: 13px; font-weight: 700; color: #FFFFFF; border: none;"));
        auto *sub = new QLabel(p.subtitle, card);
        sub->setStyleSheet(QStringLiteral("font-size: 11px; color: #94A3B8; border: none;"));
        nameCol->addWidget(nm);
        nameCol->addWidget(sub);
        top->addLayout(nameCol, 1);

        auto *keyPill = new QLabel(
            p.keyIsReusable ? QStringLiteral("🔑 ") + p.keyTypeLabel
                            : QStringLiteral("⚠ ") + p.keyTypeLabel,
            card);
        keyPill->setStyleSheet(
            p.keyIsReusable
                ? QStringLiteral("background-color: #143B28; color: #6EE7B7; border: none; border-radius: 9px; padding: 3px 8px; font-size: 10.5px; font-weight: 700;")
                : QStringLiteral("background-color: #422E0D; color: #FCD34D; border: none; border-radius: 9px; padding: 3px 8px; font-size: 10.5px; font-weight: 700;"));
        top->addWidget(keyPill, 0, Qt::AlignTop);
        cl->addLayout(top);

        // Ficha tecnica compacta
        auto *specs = new QLabel(
            QStringLiteral("<b>Protocolo:</b> %1  •  <b>Ideal:</b> %2  •  <b>Bitrate:</b> %3")
                .arg(p.protocolLabel, p.recommendedResFps, p.bitrateRangeLabel),
            card);
        specs->setWordWrap(true);
        specs->setStyleSheet(QStringLiteral("font-size: 11px; color: #E2E8F0; border: none;"));
        cl->addWidget(specs);

        auto *tip = new QLabel(p.tipBanner, card);
        tip->setWordWrap(true);
        tip->setStyleSheet(QStringLiteral("font-size: 11px; color: #94A3B8; border: none;"));
        cl->addWidget(tip);

        layout->addWidget(card);
    }

    layout->addStretch(1);
    scroll->setWidget(container);
    return scroll;
}

QWidget *InfoGuideDialog::buildCompatibilityTab()
{
    auto *page = new QWidget(this);
    auto *layout = new QVBoxLayout(page);
    layout->setContentsMargins(10, 10, 10, 10);
    layout->setSpacing(10);

    // 1. Calculadora de subida segun canales actuales
    auto *calcCard = new QFrame(page);
    calcCard->setObjectName(QStringLiteral("CardBox"));
    auto *calcLayout = new QVBoxLayout(calcCard);
    calcLayout->setContentsMargins(14, 12, 14, 12);
    calcLayout->setSpacing(5);

    auto *calcTitle = new QLabel(QStringLiteral("📶 Calculadora de internet para tu iglesia"), calcCard);
    calcTitle->setStyleSheet(QStringLiteral("font-size: 13px; font-weight: 700; color: #FFFFFF;"));
    calcLayout->addWidget(calcTitle);

    const int count = manager_ ? manager_->targets().size() : 0;
    const double sumMbps = manager_ ? manager_->totalEstimatedUploadMbps() : 0.0;
    const double safeIspMbps = std::ceil(sumMbps * 1.5);

    QString calcText;
    if (count == 0) {
        calcText = QStringLiteral(
            "Cuando agregues tus canales, aquí calcularemos automáticamente cuánta velocidad de subida necesitas.\n"
            "Regla práctica: suma los Mbps de cada plataforma (ej. YouTube 4.5 + Facebook 3.5 = 8 Mbps) "
            "y asegura al menos un 50% extra de margen en tu proveedor de internet.");
    } else {
        calcText = QStringLiteral(
            "Con tus <b>%1 canal(es)</b> configurados, necesitarás aprox. <b>%2 Mbps</b> de subida simultánea "
            "(si además usas la transmisión principal de OBS, súmala también).\n"
            "Velocidad de subida recomendada en tu prueba de velocidad (Speedtest): <b>al menos %3 Mbps estables</b> (preferiblemente por cable Ethernet).")
                       .arg(count)
                       .arg(QString::number(sumMbps, 'f', 1))
                       .arg(QString::number(safeIspMbps, 'f', 0));
    }

    auto *calcBody = new QLabel(calcText, calcCard);
    calcBody->setWordWrap(true);
    calcBody->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #CBD5E1; line-height: 1.4;"));
    calcLayout->addWidget(calcBody);
    layout->addWidget(calcCard);

    // 2. Matriz de compatibilidad tecnica
    auto *compatCard = new QFrame(page);
    compatCard->setObjectName(QStringLiteral("CardBox"));
    auto *grid = new QGridLayout(compatCard);
    grid->setContentsMargins(14, 12, 14, 12);
    grid->setSpacing(8);

    auto addRow = [&](int row, const QString &k, const QString &v) {
        auto *kl = new QLabel(k, compatCard);
        kl->setStyleSheet(QStringLiteral("font-weight: 700; color: #93C5FD;"));
        auto *vl = new QLabel(v, compatCard);
        vl->setWordWrap(true);
        vl->setStyleSheet(QStringLiteral("color: #E2E8F0;"));
        grid->addWidget(kl, row, 0, Qt::AlignTop);
        grid->addWidget(vl, row, 1);
    };

    addRow(0, QStringLiteral("OBS Studio:"), QStringLiteral("Compatible con OBS Studio 30.x, 31.x y 32.x (64-bit)."));
    addRow(1, QStringLiteral("Sistemas:"), QStringLiteral("Windows 10 / 11 (x64) con instalador gráfico .exe oficial. Compilable en Linux/macOS."));
    addRow(2, QStringLiteral("Protocolos:"), QStringLiteral("RTMP y RTMPS (TLS cifrado), con autenticación opcional por usuario/contraseña."));
    addRow(3, QStringLiteral("Codificadores:"), QStringLiteral("Iniciar canal emite sin iniciar OBS. Detener todos solo afecta a Multi-RTMP. Elige Vertical 9:16 para compartir el encuadre del panel con los demás destinos verticales."));
    addRow(4, QStringLiteral("Audio y Atajos:"), QStringLiteral("AAC (128 / 160 / 192 kbps), pistas de audio OBS 1–6 y atajos globales nativos en Ajustes → Atajos de OBS."));
    addRow(5, QStringLiteral("Seguridad:"), QStringLiteral("100% local sin servidores intermedios ni anuncios. Tus claves se guardan únicamente en tu equipo."));
    addRow(6, QStringLiteral("Desinstalación:"), QStringLiteral("Instalación aislada (C:\\Program Files\\JVERA OBS MultiSuite) y desinstalador propio sin residuos. Nunca toca OBS."));

    layout->addWidget(compatCard);
    layout->addStretch(1);
    return page;
}

QWidget *InfoGuideDialog::buildUpdatesTab()
{
    auto *page = new QWidget(this);
    auto *layout = new QVBoxLayout(page);
    layout->setContentsMargins(10, 10, 10, 10);
    layout->setSpacing(10);

    // Estado actual y boton de comprobacion
    auto *statusCard = new QFrame(page);
    statusCard->setObjectName(QStringLiteral("CardBox"));
    auto *stLayout = new QVBoxLayout(statusCard);
    stLayout->setContentsMargins(14, 12, 14, 12);
    stLayout->setSpacing(8);

    auto *topRow = new QHBoxLayout();
    auto *verLbl = new QLabel(
        QStringLiteral("Versión instalada: <b>v%1</b>").arg(QString::fromUtf8(IGLESIA_PLUGIN_VERSION)),
        statusCard);
    verLbl->setStyleSheet(QStringLiteral("font-size: 13px; color: #FFFFFF;"));
    topRow->addWidget(verLbl, 1);

    updateStatusBadge_ = new QLabel(QStringLiteral("Listo para comprobar"), statusCard);
    updateStatusBadge_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #262D3E; color: #CBD5E1; border-radius: 10px; padding: 4px 10px; font-weight: 700; font-size: 11px; }"));
    topRow->addWidget(updateStatusBadge_);
    stLayout->addLayout(topRow);

    updateStatusMsg_ = new QLabel(
        QStringLiteral("Las actualizaciones se consultan de forma segura directamente desde GitHub Releases. "
                       "Nunca se instala nada sin tu permiso y jamás interrumpe una transmisión en vivo."),
        statusCard);
    updateStatusMsg_->setWordWrap(true);
    updateStatusMsg_->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #94A3B8;"));
    stLayout->addWidget(updateStatusMsg_);

    autoCheckBox_ = new QCheckBox(
        QStringLiteral("Comprobar automáticamente al iniciar OBS (solo avisa cuando NO estás en vivo)"),
        statusCard);
    autoCheckBox_->setStyleSheet(QStringLiteral("color: #E2E8F0; font-weight: 600;"));
    if (manager_) {
        autoCheckBox_->setChecked(manager_->autoCheckUpdates());
        connect(autoCheckBox_, &QCheckBox::toggled, this, [this](bool on) {
            manager_->setAutoCheckUpdates(on);
        });
    }
    stLayout->addWidget(autoCheckBox_);

    auto *btnRow = new QHBoxLayout();
    checkNowBtn_ = new QPushButton(QStringLiteral("🔄 Buscar actualizaciones ahora"), statusCard);
    checkNowBtn_->setObjectName(QStringLiteral("PrimaryBtn"));
    checkNowBtn_->setCursor(Qt::PointingHandCursor);
    connect(checkNowBtn_, &QPushButton::clicked, this, [this]() {
        if (manager_ && manager_->updateChecker()) {
            manager_->updateChecker()->checkForUpdates(true);
        }
    });
    btnRow->addWidget(checkNowBtn_);

    auto *openRelBtn = new QPushButton(QStringLiteral("Abrir página de Releases ↗"), statusCard);
    openRelBtn->setObjectName(QStringLiteral("GhostBtn"));
    openRelBtn->setCursor(Qt::PointingHandCursor);
    connect(openRelBtn, &QPushButton::clicked, this, [this]() {
        if (manager_ && manager_->updateChecker()) {
            QDesktopServices::openUrl(QUrl(manager_->updateChecker()->releasesPageUrl()));
        }
    });
    btnRow->addWidget(openRelBtn);
    btnRow->addStretch(1);
    stLayout->addLayout(btnRow);

    layout->addWidget(statusCard);

    // Tarjeta de nueva version disponible (oculta hasta detectar una actualizacion)
    releaseCard_ = new QFrame(page);
    releaseCard_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #162821; border: 1px solid #22C55E; border-radius: 10px; }"));
    auto *rcLayout = new QVBoxLayout(releaseCard_);
    rcLayout->setContentsMargins(14, 12, 14, 12);
    rcLayout->setSpacing(7);

    releaseTitleLabel_ = new QLabel(releaseCard_);
    releaseTitleLabel_->setTextFormat(Qt::PlainText);
    releaseTitleLabel_->setStyleSheet(QStringLiteral("font-size: 14px; font-weight: 700; color: #86EFAC; border: none;"));
    rcLayout->addWidget(releaseTitleLabel_);

    releaseMetaLabel_ = new QLabel(releaseCard_);
    releaseMetaLabel_->setTextFormat(Qt::PlainText);
    releaseMetaLabel_->setStyleSheet(QStringLiteral("font-size: 11px; color: #A7F3D0; border: none;"));
    rcLayout->addWidget(releaseMetaLabel_);

    releaseNotesView_ = new QPlainTextEdit(releaseCard_);
    releaseNotesView_->setReadOnly(true);
    releaseNotesView_->setMinimumHeight(140);
    rcLayout->addWidget(releaseNotesView_, 1);

    auto *dlRow = new QHBoxLayout();
    downloadBtn_ = new QPushButton(QStringLiteral("⬇ Descargar instalador (.exe)"), releaseCard_);
    downloadBtn_->setObjectName(QStringLiteral("GreenBtn"));
    downloadBtn_->setCursor(Qt::PointingHandCursor);
    connect(downloadBtn_, &QPushButton::clicked, this, [this]() {
        const QString url = currentUpdateInfo_.installerDownloadUrl.isEmpty()
                                ? currentUpdateInfo_.releasePageUrl
                                : currentUpdateInfo_.installerDownloadUrl;
        if (jvera::core::isSafeExternalGithubUrl(url)) {
            QDesktopServices::openUrl(QUrl(url));
        } else if (manager_ && manager_->updateChecker()) {
            QDesktopServices::openUrl(QUrl(manager_->updateChecker()->releasesPageUrl()));
        }
    });

    openWebBtn_ = new QPushButton(QStringLiteral("Ver notas en GitHub"), releaseCard_);
    openWebBtn_->setObjectName(QStringLiteral("GhostBtn"));
    openWebBtn_->setCursor(Qt::PointingHandCursor);
    connect(openWebBtn_, &QPushButton::clicked, this, [this]() {
        if (jvera::core::isSafeExternalGithubUrl(currentUpdateInfo_.releasePageUrl)) {
            QDesktopServices::openUrl(QUrl(currentUpdateInfo_.releasePageUrl));
        } else if (manager_ && manager_->updateChecker()) {
            QDesktopServices::openUrl(QUrl(manager_->updateChecker()->releasesPageUrl()));
        }
    });

    skipVersionBtn_ = new QPushButton(QStringLiteral("Omitir esta versión"), releaseCard_);
    skipVersionBtn_->setObjectName(QStringLiteral("GhostBtn"));
    skipVersionBtn_->setCursor(Qt::PointingHandCursor);
    connect(skipVersionBtn_, &QPushButton::clicked, this, [this]() {
        if (manager_ && !currentUpdateInfo_.latestVersion.isEmpty()) {
            manager_->setSkippedUpdateVersion(currentUpdateInfo_.latestVersion);
            updateStatusMsg_->setText(
                QStringLiteral("Versión v%1 omitida. No volveremos a avisarte hasta que salga una versión más reciente.")
                    .arg(currentUpdateInfo_.latestVersion));
            releaseCard_->setVisible(false);
        }
    });

    dlRow->addWidget(downloadBtn_);
    dlRow->addWidget(openWebBtn_);
    dlRow->addStretch(1);
    dlRow->addWidget(skipVersionBtn_);
    rcLayout->addLayout(dlRow);

    releaseCard_->setVisible(false);
    layout->addWidget(releaseCard_, 1);
    layout->addStretch(0);
    return page;
}

QWidget *InfoGuideDialog::buildAboutTab()
{
    auto *scroll = new QScrollArea(this);
    scroll->setWidgetResizable(true);
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setStyleSheet(QStringLiteral("QScrollArea { background: transparent; }"));

    auto *page = new QWidget();
    page->setStyleSheet(QStringLiteral("background: transparent;"));
    auto *layout = new QVBoxLayout(page);
    layout->setContentsMargins(10, 10, 10, 10);
    layout->setSpacing(11);

    auto *heroCard = new QFrame(page);
    heroCard->setObjectName(QStringLiteral("BrandHeroCard"));
    auto *hl = new QVBoxLayout(heroCard);
    hl->setContentsMargins(18, 16, 18, 16);
    hl->setSpacing(10);

    auto *brandHdr = new QHBoxLayout();
    brandHdr->setSpacing(12);
    auto *brandLogo = new QLabel(heroCard);
    brandLogo->setPixmap(loadJveraBrandPixmap(52));
    brandLogo->setFixedSize(52, 52);
    brandHdr->addWidget(brandLogo);

    auto *brandTxtCol = new QVBoxLayout();
    brandTxtCol->setSpacing(2);
    auto *title = new QLabel(QStringLiteral("JVERA OBS MultiSuite — por Juan Vera"), heroCard);
    title->setStyleSheet(QStringLiteral("font-size: 16.5px; font-weight: 800; color: #FFFFFF; border: none;"));
    auto *tagline = new QLabel(
        QStringLiteral("Juda Services  •  Broadcast profesional, Multi-RTMP y Overlays 100% offline para OBS Studio"),
        heroCard);
    tagline->setWordWrap(true);
    tagline->setStyleSheet(QStringLiteral("font-size: 11.5px; font-weight: 600; color: #38BDF8; border: none;"));
    brandTxtCol->addWidget(title);
    brandTxtCol->addWidget(tagline);
    brandHdr->addLayout(brandTxtCol, 1);
    hl->addLayout(brandHdr);

    auto *sub = new QLabel(
        QStringLiteral("<b>JVERA OBS MultiSuite</b> es una suite modular de código abierto creada por <b>Juan Vera</b> "
                       "(fundador de <b>Juda Services</b>) para equipar a iglesias, ministerios, creadores y equipos de producción "
                       "con herramientas nativas en C++/Qt6, sin suscripciones ocultas, sin anuncios y 100% locales.<br><br>"
                       "<b>Módulos incluidos en esta suite:</b><br>"
                       "• <b>JVERA Multi-RTMP:</b> Multi-transmisión visual a 9+ plataformas con telemetría y codificación compartida opcional.<br>"
                       "• <b>JVERA Overlays Studio:</b> 180 plantillas broadcast profesionales, motor Bíblico offline, QR SVG y control Wi-Fi."),
        heroCard);
    sub->setWordWrap(true);
    sub->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #CBD5E1; line-height: 1.45; border: none;"));
    hl->addWidget(sub);

    auto *servicesBox = new QFrame(heroCard);
    servicesBox->setStyleSheet(QStringLiteral(
        "QFrame { background-color: rgba(15, 23, 42, 0.72); border: 1px solid #2A3C5E; border-radius: 9px; }"));
    auto *svL = new QVBoxLayout(servicesBox);
    svL->setContentsMargins(12, 10, 12, 10);
    svL->setSpacing(4);
    auto *svTitle = new QLabel(
        QStringLiteral("🚀 Servicios profesionales — Juda Services (judaservices.com)"),
        servicesBox);
    svTitle->setStyleSheet(QStringLiteral("font-size: 12px; font-weight: 800; color: #FBBF24; border: none;"));
    svL->addWidget(svTitle);
    auto *services = new QLabel(
        QStringLiteral("¿Necesitas desarrollo a medida, asesoría audiovisual o automatización para tu iglesia o empresa?<br>"
                       "• <b>Software & Plugins OBS:</b> Plugins nativos C++/Qt6, paneles broadcast y aplicaciones web a medida.<br>"
                       "• <b>Inteligencia Artificial y Automatización:</b> Agentes IA, flujos automáticos e integraciones empresariales.<br>"
                       "• <b>Producción Audiovisual & Digital:</b> Streaming multicámara, diseño web, SEO técnico y marketing digital."),
        servicesBox);
    services->setWordWrap(true);
    services->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #E2E8F0; line-height: 1.5; border: none;"));
    svL->addWidget(services);
    hl->addWidget(servicesBox);

    auto *btnRow = new QHBoxLayout();
    btnRow->setSpacing(8);

    auto *webBtn = new QPushButton(QStringLiteral("🌐 Visitar judaservices.com ↗"), heroCard);
    webBtn->setObjectName(QStringLiteral("PrimaryBtn"));
    webBtn->setCursor(Qt::PointingHandCursor);
    connect(webBtn, &QPushButton::clicked, this, []() {
        QDesktopServices::openUrl(QUrl(QStringLiteral("https://judaservices.com")));
    });

    auto *ghBtn = new QPushButton(QStringLiteral("💻 Repositorio GitHub ↗"), heroCard);
    ghBtn->setObjectName(QStringLiteral("GhostBtn"));
    ghBtn->setCursor(Qt::PointingHandCursor);
    connect(ghBtn, &QPushButton::clicked, this, []() {
        QDesktopServices::openUrl(QUrl(QStringLiteral("https://github.com/juanchoxst/OBS-MULTISUITE-JVERA")));
    });

    btnRow->addWidget(webBtn);
    btnRow->addWidget(ghBtn);
    btnRow->addStretch(1);
    hl->addLayout(btnRow);
    layout->addWidget(heroCard);

    auto *updCard = new QFrame(page);
    updCard->setObjectName(QStringLiteral("CardBox"));
    auto *ul = new QVBoxLayout(updCard);
    ul->setContentsMargins(14, 12, 14, 12);
    ul->setSpacing(5);
    auto *ut = new QLabel(QStringLiteral("🧼 Cómo actualizar a una nueva versión sin dejar basura"), updCard);
    ut->setStyleSheet(QStringLiteral("font-size: 13px; font-weight: 700; color: #86EFAC;"));
    ul->addWidget(ut);
    auto *ub = new QLabel(
        QStringLiteral("1. Cierra OBS Studio.<br>"
                       "2. Ejecuta el nuevo instalador <code>JVERA-OBS-MultiSuite-vX.Y.Z-Windows-x64-Installer.exe</code> encima de tu versión actual (<b>no necesitas desinstalar antes</b>).<br>"
                       "3. El instalador limpia automáticamente los archivos obsoletos de la versión anterior y <b>conserva al 100%</b> tus canales RTMP, claves, plantillas propias, logos y Biblias instaladas."),
        updCard);
    ub->setWordWrap(true);
    ub->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #CBD5E1; line-height: 1.45;"));
    ul->addWidget(ub);
    layout->addWidget(updCard);

    layout->addStretch(1);
    scroll->setWidget(page);
    return scroll;
}

void InfoGuideDialog::selectTab(TabIndex tab)
{
    if (tabs_) {
        tabs_->setCurrentIndex(static_cast<int>(tab));
    }
}

void InfoGuideDialog::showUpdateInfo(const UpdateInfo &info)
{
    currentUpdateInfo_ = info;
    refreshUpdateUi();
}

void InfoGuideDialog::refreshUpdateUi()
{
    if (!currentUpdateInfo_.hasUpdate) {
        releaseCard_->setVisible(false);
        return;
    }

    updateStatusBadge_->setText(QStringLiteral("✨ Nueva: v%1").arg(currentUpdateInfo_.latestVersion));
    updateStatusBadge_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #143B28; color: #4ADE80; border-radius: 10px; padding: 4px 10px; font-weight: 700; }"));
    updateStatusMsg_->setText(QStringLiteral(
        "Hay una nueva versión disponible. Cierra OBS Studio y ejecuta el nuevo instalador: "
        "actualiza limpiamente sin dejar archivos residuales y conserva todos tus canales, claves, plantillas propias y Biblias."));

    releaseTitleLabel_->setText(QStringLiteral("✨ %1").arg(currentUpdateInfo_.releaseTitle));
    releaseMetaLabel_->setText(
        QStringLiteral("Versión nueva: v%1  •  Tu versión: v%2%3")
            .arg(currentUpdateInfo_.latestVersion,
                 currentUpdateInfo_.currentVersion,
                 currentUpdateInfo_.publishedDate.isEmpty()
                     ? QString()
                     : QStringLiteral("  •  Publicada: ") + currentUpdateInfo_.publishedDate));

    releaseNotesView_->setPlainText(
        currentUpdateInfo_.releaseNotes.isEmpty()
            ? QStringLiteral("Mejoras generales de estabilidad y rendimiento.")
            : currentUpdateInfo_.releaseNotes);

    if (!currentUpdateInfo_.installerFileName.isEmpty()) {
        downloadBtn_->setText(QStringLiteral("⬇ Descargar %1").arg(currentUpdateInfo_.installerFileName));
    } else {
        downloadBtn_->setText(QStringLiteral("⬇ Descargar nueva versión"));
    }

    releaseCard_->setVisible(true);
}

} // namespace iglesia::ui
