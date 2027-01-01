#include "ui/multi-rtmp-dock.hpp"
#include "platform-presets.hpp"
#include "remote.hpp"
#include <QComboBox>
#include <QSlider>
#include <QDesktopServices>
#include "plugin-macros.hpp"
#include "ui/info-guide-dialog.hpp"
#include "ui/stream-card-widget.hpp"
#include "ui/target-wizard-dialog.hpp"
#include "ui/theme-styles.hpp"

#include <jvera/core/http-security.hpp>
#include <jvera/core/qr-code.hpp>
#include <jvera/core/suite-backup.hpp>
#include <obs-frontend-api.h>

#include <QClipboard>
#include <QDesktopServices>
#include <QDialog>
#include <QFileDialog>
#include <QFileInfo>
#include <QGuiApplication>
#include <QHBoxLayout>
#include <QInputDialog>
#include <QLineEdit>
#include <QMenu>
#include <QMessageBox>
#include <QTimer>
#include <QUrl>
#include <algorithm>

namespace iglesia::ui {

MultiRtmpDock::MultiRtmpDock(StreamManager *manager, QWidget *parent)
    : QWidget(parent), manager_(manager)
{
    setObjectName(QStringLiteral("IglesiaMultiRtmpDock"));
    setMinimumWidth(256);
    setStyleSheet(dockStyleSheet());

    buildUi();
    refreshSettings();
    rebuildCards();
    refreshHeader();

    connect(manager_, &StreamManager::targetsChanged, this, &MultiRtmpDock::rebuildCards);
    connect(manager_, &StreamManager::summaryChanged, this, &MultiRtmpDock::refreshHeader);
    connect(manager_, &StreamManager::configSaveFailed, this, [this]() {
        QMessageBox::warning(this, QStringLiteral("Configuración sin guardar"),
            QStringLiteral("Los cambios solo están en memoria. Comprueba el espacio y los permisos de escritura antes de cerrar OBS."));
    }, Qt::QueuedConnection);
    connect(manager_, &StreamManager::settingsChanged, this, &MultiRtmpDock::refreshSettings);

    if (manager_->updateChecker()) {
        connect(manager_->updateChecker(), &UpdateChecker::updateAvailable,
                this, &MultiRtmpDock::onUpdateAvailable);
    }
}

void MultiRtmpDock::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(6, 6, 6, 6);
    root->setSpacing(5);

    // 0. Cabecera unificada ultra-compacta: Marca JV + Estado + Reloj + Wi-Fi + Info
    auto *brandStrip = new QFrame(this);
    brandStrip->setObjectName(QStringLiteral("BrandStrip"));
    auto *bsOuter = new QVBoxLayout(brandStrip);
    bsOuter->setContentsMargins(8, 6, 8, 6);
    bsOuter->setSpacing(4);

    auto *bsL = new QHBoxLayout();
    bsL->setSpacing(6);

    auto *brandLogo = new QLabel(brandStrip);
    brandLogo->setPixmap(loadJveraBrandPixmap(20));
    brandLogo->setFixedSize(20, 20);
    bsL->addWidget(brandLogo);

    auto *brandTitle = new QLabel(QStringLiteral("JVERA Multi-RTMP"), brandStrip);
    brandTitle->setStyleSheet(QStringLiteral("font-size: 11.5px; font-weight: 800; color: #F8FAFC; border: none;"));
    brandTitle->setToolTip(QStringLiteral("JVERA OBS MultiSuite v%1 • Juan Vera · JudaServices.com")
                               .arg(QString::fromUtf8(IGLESIA_PLUGIN_VERSION)));
    bsL->addWidget(brandTitle, 1);

    auto *monitor = new QPushButton(QStringLiteral("📡 Wi-Fi"), brandStrip);
    monitor->setObjectName(QStringLiteral("BtnGhost"));
    monitor->setCursor(Qt::PointingHandCursor);
    monitor->setToolTip(QStringLiteral("Monitor de encuadre remoto por Wi-Fi (tablet/móvil)"));
    bsL->addWidget(monitor);

    auto *aboutQuickBtn = new QPushButton(QStringLiteral("ℹ"), brandStrip);
    aboutQuickBtn->setFixedSize(22, 22);
    aboutQuickBtn->setCursor(Qt::PointingHandCursor);
    aboutQuickBtn->setToolTip(QStringLiteral("Guía, calculadora de internet y Acerca de JVERA OBS MultiSuite"));
    aboutQuickBtn->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #1F2A42; color: #93C5FD; border: 1px solid #334A75; border-radius: 11px; font-weight: 800; font-size: 11px; }"
        "QPushButton:hover { background-color: #2563EB; color: #FFFFFF; border-color: #38BDF8; }"));
    connect(aboutQuickBtn, &QPushButton::clicked, this, [this]() {
        onOpenInfoGuide(InfoGuideDialog::TabAbout);
    });
    bsL->addWidget(aboutQuickBtn);
    bsOuter->addLayout(bsL);

    auto *remote = new Remote(manager_->portrait(), [mgr = manager_] {
        return mgr ? mgr->targets() : QList<StreamTarget *>{};
    }, this);
    connect(manager_, &StreamManager::shuttingDown, remote, &Remote::stop);
    auto *dialog = new QDialog(this);
    dialog->setWindowTitle(QStringLiteral("JVERA · Monitor Wi-Fi (QR + PIN)"));
    dialog->setMinimumWidth(380);
    dialog->setStyleSheet(QStringLiteral(
        "QDialog { background-color: #111520; color: #F1F5F9; font-family: 'Segoe UI', sans-serif; }"
        "QLabel { color: #CBD5E1; }"
        "QComboBox { background-color: #0C1018; color: #F8FAFC; border: 1px solid #334155; border-radius: 7px; padding: 6px 9px; font-weight: 600; }"
        "QPushButton { background-color: #1E2536; color: #F8FAFC; border: 1px solid #334155; border-radius: 7px; padding: 7px 12px; font-weight: 700; }"
        "QPushButton:hover { background-color: #2A344B; }"));
    auto *layout = new QVBoxLayout(dialog);
    layout->setContentsMargins(16, 14, 16, 14);
    layout->setSpacing(10);
    auto *intro = new QLabel(QStringLiteral("Elige la red del equipo y activa el monitor. Escanea el QR desde tu móvil o tablet en el mismo Wi-Fi e introduce el PIN."), dialog);
    intro->setWordWrap(true);
    layout->addWidget(intro);
    auto *network = new QComboBox(dialog);
    layout->addWidget(network);

    // Código QR nativo directo dentro del panel (sin necesidad de abrir el navegador!)
    auto *qrFrame = new QFrame(dialog);
    qrFrame->setStyleSheet(QStringLiteral("QFrame { background-color: #0B101C; border: 1px solid #26344E; border-radius: 10px; }"));
    auto *qrBox = new QVBoxLayout(qrFrame);
    qrBox->setContentsMargins(12, 12, 12, 12);
    qrBox->setSpacing(8);
    qrBox->setAlignment(Qt::AlignCenter);

    auto *qrLabel = new QLabel(qrFrame);
    qrLabel->setAlignment(Qt::AlignCenter);
    qrLabel->setStyleSheet(QStringLiteral("QLabel { background-color: #FFFFFF; border-radius: 10px; padding: 6px; border: none; }"));
    qrBox->addWidget(qrLabel, 0, Qt::AlignCenter);

    auto *address = new QLabel(qrFrame);
    address->setAlignment(Qt::AlignCenter);
    address->setTextInteractionFlags(Qt::TextSelectableByMouse);
    address->setStyleSheet(QStringLiteral("font-family: 'Consolas', monospace; font-size: 13px; font-weight: 700; color: #7DD3FC; border: none;"));
    qrBox->addWidget(address);

    auto *pinPill = new QLabel(qrFrame);
    pinPill->setAlignment(Qt::AlignCenter);
    pinPill->setTextInteractionFlags(Qt::TextSelectableByMouse);
    pinPill->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #2B2110; color: #FDE68A; border: 1px solid #D97706; border-radius: 8px; padding: 5px 14px; font-family: 'Consolas', monospace; font-size: 17px; font-weight: 800; letter-spacing: 3px; }"));
    qrBox->addWidget(pinPill, 0, Qt::AlignCenter);

    auto *copyUrlBtn = new QPushButton(QStringLiteral("📋 Copiar dirección"), qrFrame);
    copyUrlBtn->setCursor(Qt::PointingHandCursor);
    connect(copyUrlBtn, &QPushButton::clicked, dialog, [remote, copyUrlBtn] {
        if (!remote->active()) return;
        if (auto *cb = QGuiApplication::clipboard()) cb->setText(remote->url());
        copyUrlBtn->setText(QStringLiteral("✓ Copiado"));
        QTimer::singleShot(1400, copyUrlBtn, [copyUrlBtn] { copyUrlBtn->setText(QStringLiteral("📋 Copiar dirección")); });
    });
    qrBox->addWidget(copyUrlBtn);
    qrFrame->setVisible(false);
    layout->addWidget(qrFrame);

    auto *open = new QPushButton(QStringLiteral("↗ Abrir monitor en este PC"), dialog);
    open->setCursor(Qt::PointingHandCursor);
    layout->addWidget(open);
    auto *renew = new QPushButton(QStringLiteral("🔄 Renovar PIN y desconectar a todos"), dialog);
    renew->setCursor(Qt::PointingHandCursor);
    layout->addWidget(renew);
    auto *toggle = new QPushButton(dialog);
    toggle->setCursor(Qt::PointingHandCursor);
    layout->addWidget(toggle);
    auto *note = new QLabel(QStringLiteral("Usa una red privada de confianza. Cerrar esta ventana mantiene el acceso activo; desactívalo para invalidar el PIN y las sesiones."), dialog);
    note->setWordWrap(true);
    note->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #94A3B8;"));
    layout->addWidget(note);
    auto refresh = [=] {
        const bool active = remote->active();
        if (!active) {
            network->clear();
            const auto preferred = jvera::core::preferredLanIpv4();
            for (const auto &ip : jvera::core::localIpv4Addresses()) {
                const auto n = QHostAddress(ip).toIPv4Address();
                if (n >> 24 == 10 || n >> 20 == 0xac1 || n >> 16 == 0xc0a8)
                    network->addItem(ip, ip);
            }
            network->addItem(QStringLiteral("Solo este PC"), QStringLiteral("127.0.0.1"));
            network->setCurrentIndex(std::max(0, network->findData(preferred)));
        }
        monitor->setText(active ? QStringLiteral("📡 Wi-Fi ●") : QStringLiteral("📡 Wi-Fi"));
        network->setEnabled(!active);
        toggle->setText(active ? QStringLiteral("⏹ Desactivar monitor Wi-Fi") : QStringLiteral("▶ Activar monitor Wi-Fi"));
        toggle->setStyleSheet(active
                                  ? QStringLiteral("QPushButton { background-color: #DC2626; color: #FFFFFF; border: none; border-radius: 7px; padding: 8px 12px; font-weight: 700; } QPushButton:hover { background-color: #B91C1C; }")
                                  : QStringLiteral("QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 7px; padding: 8px 12px; font-weight: 700; } QPushButton:hover { background-color: #15803D; }"));
        qrFrame->setVisible(active);
        open->setVisible(active);
        renew->setVisible(active);
        if (active) {
            const QString u = remote->url();
            const bool isLoopbackOnly = u.contains(QStringLiteral("127.0.0.1"));
            address->setText(isLoopbackOnly
                                 ? u + QStringLiteral("\n(Solo este PC — elige tu IP Wi-Fi para escanear desde el móvil)")
                                 : u);
            pinPill->setText(QStringLiteral("PIN: ") + remote->pin());
            qrLabel->setVisible(!isLoopbackOnly);
            if (!isLoopbackOnly) {
                qrLabel->setPixmap(jvera::core::renderQrPixmap(u, 172));
            }
        }
    };
    connect(manager_, &StreamManager::replacingChannels, dialog, [=] {
        if (!remote->active()) return;
        remote->stop();
        refresh();
    });
    connect(renew, &QPushButton::clicked, dialog, [=] {
        remote->renewPin();
        refresh();
    });
    connect(toggle, &QPushButton::clicked, dialog, [=] {
        if (remote->active()) remote->stop();
        else if (!remote->start(QHostAddress(network->currentData().toString()))) {
            QMessageBox::warning(dialog, QStringLiteral("No se pudo abrir el puerto 4500"), remote->error());
            return;
        }
        refresh();
    });
    connect(open, &QPushButton::clicked, dialog, [=] {
        if (remote->active()) QDesktopServices::openUrl(QUrl(remote->url()));
    });
    connect(monitor, &QPushButton::clicked, dialog, [=] {
        refresh();
        dialog->show();
        dialog->raise();
        dialog->activateWindow();
    });

    // Línea de estado integrada dentro de la misma cabecera compacta
    auto *topLine = new QHBoxLayout();
    topLine->setSpacing(5);

    statusDotLabel_ = new QLabel(QStringLiteral("●"), brandStrip);
    statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 12px; color: #64748B; border: none;"));
    topLine->addWidget(statusDotLabel_);

    headerTitleLabel_ = new QLabel(brandStrip);
    headerTitleLabel_->setObjectName(QStringLiteral("HeaderTitle"));
    headerTitleLabel_->setStyleSheet(QStringLiteral("border: none;"));
    topLine->addWidget(headerTitleLabel_, 1);

    headerClockLabel_ = new QLabel(QStringLiteral("00:00"), brandStrip);
    headerClockLabel_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #121620; color: #CBD5E1; border: 1px solid #2A3245; "
        "border-radius: 5px; padding: 1px 6px; font-weight: 700; font-size: 10px; }"));
    topLine->addWidget(headerClockLabel_);
    bsOuter->addLayout(topLine);

    headerSubLabel_ = new QLabel(brandStrip);
    headerSubLabel_->setObjectName(QStringLiteral("HeaderSub"));
    headerSubLabel_->setStyleSheet(QStringLiteral("border: none;"));
    bsOuter->addWidget(headerSubLabel_);

    uploadMeterBar_ = new QProgressBar(brandStrip);
    uploadMeterBar_->setObjectName(QStringLiteral("UploadMeter"));
    uploadMeterBar_->setRange(0, 25000); // Escala visual 0 - 25 Mbps
    uploadMeterBar_->setValue(0);
    uploadMeterBar_->setTextVisible(false);
    bsOuter->addWidget(uploadMeterBar_);

    root->addWidget(brandStrip);

    // 1b. Banner discreto de actualizacion disponible (se oculta automaticamente en vivo)
    updateBanner_ = new QFrame(this);
    updateBanner_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #162921; border: 1px solid #22C55E; border-radius: 9px; }"));
    auto *ubLayout = new QVBoxLayout(updateBanner_);
    ubLayout->setContentsMargins(10, 8, 10, 8);
    ubLayout->setSpacing(6);

    auto *ubTop = new QHBoxLayout();
    updateBannerLabel_ = new QLabel(updateBanner_);
    updateBannerLabel_->setStyleSheet(QStringLiteral("font-size: 11.5px; font-weight: 700; color: #86EFAC; border: none;"));
    updateBannerLabel_->setWordWrap(true);
    ubTop->addWidget(updateBannerLabel_, 1);

    updateDismissBtn_ = new QPushButton(QStringLiteral("✕"), updateBanner_);
    updateDismissBtn_->setCursor(Qt::PointingHandCursor);
    updateDismissBtn_->setFixedSize(22, 22);
    updateDismissBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background: transparent; color: #86EFAC; border: none; font-weight: 700; }"
        "QPushButton:hover { color: #FFFFFF; }"));
    connect(updateDismissBtn_, &QPushButton::clicked, this, [this]() {
        updateBannerDismissed_ = true;
        refreshUpdateBannerVisibility();
    });
    ubTop->addWidget(updateDismissBtn_);
    ubLayout->addLayout(ubTop);

    auto *ubActions = new QHBoxLayout();
    ubActions->setSpacing(6);
    updateViewBtn_ = new QPushButton(QStringLiteral("Ver novedades"), updateBanner_);
    updateViewBtn_->setCursor(Qt::PointingHandCursor);
    updateViewBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #1F3F31; color: #D1FAE5; border: 1px solid #22C55E; border-radius: 6px; padding: 4px 9px; font-size: 11px; font-weight: 600; }"
        "QPushButton:hover { background-color: #27523F; }"));
    connect(updateViewBtn_, &QPushButton::clicked, this, [this]() {
        onOpenInfoGuide(InfoGuideDialog::TabUpdates);
    });

    updateDownloadBtn_ = new QPushButton(QStringLiteral("⬇ Descargar"), updateBanner_);
    updateDownloadBtn_->setCursor(Qt::PointingHandCursor);
    updateDownloadBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 6px; padding: 4px 10px; font-size: 11px; font-weight: 700; }"
        "QPushButton:hover { background-color: #15803D; }"));
    connect(updateDownloadBtn_, &QPushButton::clicked, this, [this]() {
        const QString url = pendingUpdate_.installerDownloadUrl.isEmpty()
                                ? pendingUpdate_.releasePageUrl
                                : pendingUpdate_.installerDownloadUrl;
        if (jvera::core::isSafeExternalGithubUrl(url)) {
            QDesktopServices::openUrl(QUrl(url));
        } else if (manager_ && manager_->updateChecker()) {
            QDesktopServices::openUrl(QUrl(manager_->updateChecker()->releasesPageUrl()));
        }
    });

    ubActions->addWidget(updateViewBtn_);
    ubActions->addWidget(updateDownloadBtn_);
    ubActions->addStretch(1);
    ubLayout->addLayout(ubActions);

    updateBanner_->setVisible(false);
    root->addWidget(updateBanner_);

    // 2. Botones maestros compactos
    auto *masterRow = new QHBoxLayout();
    masterRow->setSpacing(5);

    startAllBtn_ = new QPushButton(QStringLiteral("▶ Iniciar todos"), this);
    startAllBtn_->setObjectName(QStringLiteral("BtnStartAll"));
    startAllBtn_->setCursor(Qt::PointingHandCursor);
    startAllBtn_->setMinimumHeight(28);
    startAllBtn_->setToolTip(QStringLiteral("Inicia todos los canales configurados usando la clave de cada destino."));
    connect(startAllBtn_, &QPushButton::clicked, this, &MultiRtmpDock::onStartAllClicked);

    stopAllBtn_ = new QPushButton(QStringLiteral("■ Detener todos"), this);
    stopAllBtn_->setObjectName(QStringLiteral("BtnStopAll"));
    stopAllBtn_->setCursor(Qt::PointingHandCursor);
    stopAllBtn_->setMinimumHeight(28);
    stopAllBtn_->setToolTip(QStringLiteral("Detiene solo los canales de este panel Multi-RTMP."));
    connect(stopAllBtn_, &QPushButton::clicked, this, &MultiRtmpDock::onStopAllClicked);

    masterRow->addWidget(startAllBtn_, 1);
    masterRow->addWidget(stopAllBtn_, 1);
    root->addLayout(masterRow);

    // 3. Switch compacto de sincronización con OBS
    globalSyncCheck_ = new QCheckBox(
        QStringLiteral("Sincronizar con OBS"),
        this);
    globalSyncCheck_->setObjectName(QStringLiteral("SyncCheck"));
    globalSyncCheck_->setCursor(Qt::PointingHandCursor);
    connect(globalSyncCheck_, &QCheckBox::toggled, this, [this](bool checked) {
        if (manager_)
            manager_->setGlobalSyncWithObs(checked);
    });
    globalSyncCheck_->setToolTip(QStringLiteral("Al iniciar la transmisión principal de OBS se activan los canales marcados. Detener aquí solo afecta a este panel."));
    root->addWidget(globalSyncCheck_);

    panBar_ = new QWidget(this);
    auto *panRow = new QHBoxLayout(panBar_);
    panRow->setContentsMargins(0, 0, 0, 0);
    panRow->setSpacing(5);
    auto *pan = new QSlider(Qt::Horizontal, panBar_);
    pan->setRange(0, 100);
    auto *portrait = &manager_->portrait();
    pan->setValue(portrait->pan());
    pan->setAccessibleName(QStringLiteral("Encuadre compartido de todos los canales verticales"));
    pan->setToolTip(QStringLiteral("Mueve todos los destinos verticales 9:16 a la vez. La señal horizontal se mantiene completa."));
    auto *center = new QPushButton(QStringLiteral("Centrar"), panBar_);
    center->setObjectName(QStringLiteral("BtnGhost"));
    center->setCursor(Qt::PointingHandCursor);
    auto *panLbl = new QLabel(QStringLiteral("9:16"), panBar_);
    panLbl->setStyleSheet(QStringLiteral("font-size: 10.5px; font-weight: 700; color: #94A3B8;"));
    panLbl->setToolTip(QStringLiteral("Encuadre Vertical 9:16"));
    panRow->addWidget(panLbl);
    panRow->addWidget(pan, 1);
    panRow->addWidget(center);
    connect(pan, &QSlider::valueChanged, portrait, &PortraitOutput::setPan);
    connect(portrait, &PortraitOutput::panChanged, pan, &QSlider::setValue);
    connect(center, &QPushButton::clicked, pan, [pan] { pan->setValue(50); });
    root->addWidget(panBar_);

    // 4. Estado vacío compacto (primera vez)
    emptyStateCard_ = new QFrame(this);
    emptyStateCard_->setObjectName(QStringLiteral("EmptyStateCard"));
    auto *emptyLayout = new QVBoxLayout(emptyStateCard_);
    emptyLayout->setContentsMargins(12, 16, 12, 16);
    emptyLayout->setSpacing(8);
    emptyLayout->setAlignment(Qt::AlignCenter);

    auto *emptyIcon = new QLabel(emptyStateCard_);
    emptyIcon->setPixmap(loadJveraBrandPixmap(42));
    emptyIcon->setAlignment(Qt::AlignCenter);
    emptyLayout->addWidget(emptyIcon);

    auto *emptyTitle = new QLabel(QStringLiteral("Aún no tienes canales"), emptyStateCard_);
    emptyTitle->setAlignment(Qt::AlignCenter);
    emptyTitle->setStyleSheet(QStringLiteral("font-size: 13px; font-weight: 700; color: #F8FAFC;"));
    emptyLayout->addWidget(emptyTitle);

    auto *emptyBody = new QLabel(
        QStringLiteral("Agrega YouTube, Facebook, Instagram, TikTok o RTMP y transmite en simultáneo."),
        emptyStateCard_);
    emptyBody->setAlignment(Qt::AlignCenter);
    emptyBody->setWordWrap(true);
    emptyBody->setStyleSheet(QStringLiteral("font-size: 11px; color: #94A3B8;"));
    emptyLayout->addWidget(emptyBody);

    auto *emptyAddBtn = new QPushButton(QStringLiteral("+ Agregar mi primer canal"), emptyStateCard_);
    emptyAddBtn->setObjectName(QStringLiteral("BtnPrimary"));
    emptyAddBtn->setCursor(Qt::PointingHandCursor);
    emptyAddBtn->setMinimumHeight(32);
    connect(emptyAddBtn, &QPushButton::clicked, this, &MultiRtmpDock::onAddChannelClicked);
    emptyLayout->addWidget(emptyAddBtn);

    root->addWidget(emptyStateCard_, 1);

    // 5. Lista scrollable de tarjetas de canales
    scrollArea_ = new QScrollArea(this);
    scrollArea_->setObjectName(QStringLiteral("CardScrollArea"));
    scrollArea_->setWidgetResizable(true);
    scrollArea_->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);

    cardsContainer_ = new QWidget(scrollArea_);
    cardsContainer_->setObjectName(QStringLiteral("CardScrollContent"));
    cardsLayout_ = new QVBoxLayout(cardsContainer_);
    cardsLayout_->setContentsMargins(0, 0, 2, 0);
    cardsLayout_->setSpacing(5);
    cardsLayout_->addStretch(1);

    scrollArea_->setWidget(cardsContainer_);
    root->addWidget(scrollArea_, 1);

    // 6. Barra inferior compacta de utilidades (encaja desde 256px de ancho)
    auto *footerRow = new QHBoxLayout();
    footerRow->setSpacing(4);

    addBtn_ = new QPushButton(QStringLiteral("+ Canal"), this);
    addBtn_->setObjectName(QStringLiteral("BtnPrimary"));
    addBtn_->setCursor(Qt::PointingHandCursor);
    addBtn_->setToolTip(QStringLiteral("Agregar un nuevo destino de transmisión"));
    connect(addBtn_, &QPushButton::clicked, this, &MultiRtmpDock::onAddChannelClicked);
    footerRow->addWidget(addBtn_, 1);

    safeModeBtn_ = new QPushButton(QStringLiteral("🔒 Seguro"), this);
    safeModeBtn_->setObjectName(QStringLiteral("BtnGhost"));
    safeModeBtn_->setCheckable(true);
    safeModeBtn_->setCursor(Qt::PointingHandCursor);
    safeModeBtn_->setToolTip(QStringLiteral(
        "Modo Seguro para Voluntarios: pide confirmación antes de detener un canal en vivo."));
    connect(safeModeBtn_, &QPushButton::toggled, this, [this](bool on) {
        if (manager_)
            manager_->setSafeModeEnabled(on);
    });
    footerRow->addWidget(safeModeBtn_);

    backupMenuBtn_ = new QPushButton(QStringLiteral("Respaldar ▾"), this);
    backupMenuBtn_->setObjectName(QStringLiteral("BtnGhost"));
    backupMenuBtn_->setCursor(Qt::PointingHandCursor);

    auto *menu = new QMenu(backupMenuBtn_);
    menu->setStyleSheet(QStringLiteral(
        "QMenu { background-color: #1E2330; color: #F1F5F9; border: 1px solid #334155; padding: 4px; }"
        "QMenu::item { padding: 7px 14px; border-radius: 5px; }"
        "QMenu::item:selected { background-color: #2563EB; }"));
    menu->addAction(QStringLiteral("Exportar respaldo completo (con claves)"), this, [this]() {
        onExportBackup(true);
    });
    menu->addAction(QStringLiteral("Exportar plantilla sin claves (compartir)"), this, [this]() {
        onExportBackup(false);
    });
    menu->addSeparator();
    menu->addAction(QStringLiteral("Importar respaldo Multi-RTMP..."), this, &MultiRtmpDock::onImportBackup);
    menu->addSeparator();
    menu->addAction(QStringLiteral("📦 Respaldo TOTAL de la Suite (.jverabackup)..."), this, [this]() {
        const auto includeChoice = QMessageBox::question(
            this,
            QStringLiteral("¿Incluir claves RTMP cifradas?"),
            QStringLiteral("¿Deseas incluir tus claves de transmisión RTMP dentro del respaldo?\n\n"
                           "• SÍ: el archivo se cifrará con contraseña (AES-256-GCM) para poder llevarlo seguro a otra PC.\n"
                           "• NO: se exportarán todos tus canales, plantillas, Biblia, mensajes y canciones SIN claves ni PINs Wi-Fi."),
            QMessageBox::Yes | QMessageBox::No | QMessageBox::Cancel,
            QMessageBox::No);
        if (includeChoice == QMessageBox::Cancel) return;
        const bool includeKeys = (includeChoice == QMessageBox::Yes);

        QString passphrase;
        if (includeKeys) {
            bool ok1 = false;
            passphrase = QInputDialog::getText(
                this,
                QStringLiteral("Contraseña de cifrado AES-256-GCM"),
                QStringLiteral("Crea una contraseña (mínimo 8 caracteres) para proteger tus claves RTMP:"),
                QLineEdit::Password,
                QString(),
                &ok1);
            if (!ok1) return;
            if (passphrase.trimmed().size() < 8) {
                QMessageBox::warning(this, QStringLiteral("Contraseña muy corta"),
                                     QStringLiteral("La contraseña debe tener al menos 8 caracteres."));
                return;
            }
            bool ok2 = false;
            const QString confirm = QInputDialog::getText(
                this,
                QStringLiteral("Confirmar contraseña"),
                QStringLiteral("Repite la contraseña para confirmar:"),
                QLineEdit::Password,
                QString(),
                &ok2);
            if (!ok2) return;
            if (confirm != passphrase) {
                QMessageBox::warning(this, QStringLiteral("No coinciden"),
                                     QStringLiteral("Las contraseñas introducidas no coinciden."));
                return;
            }
        }

        const QString p = QFileDialog::getSaveFileName(
            this, QStringLiteral("Respaldo total JVERA OBS MultiSuite"),
            QStringLiteral("jvera-multisuite-total.jverabackup"),
            QStringLiteral("Respaldo JVERA (*.jverabackup)"));
        if (p.isEmpty()) return;

        const QString modCfgDir = QFileInfo(ConfigStore::defaultConfigFilePath()).absolutePath();
        QString err;
        if (jvera::core::exportFullSuiteBackup(p, includeKeys, err, passphrase, modCfgDir)) {
            QMessageBox::information(
                this,
                QStringLiteral("Respaldo Total guardado"),
                includeKeys
                    ? QStringLiteral("Respaldo cifrado (AES-256-GCM) guardado con todos los módulos en:\n%1\n\nNota: los PINs Wi-Fi nunca se exportan por seguridad.").arg(p)
                    : QStringLiteral("Respaldo portable (sin claves ni PINs Wi-Fi) guardado en:\n%1").arg(p));
        } else {
            QMessageBox::critical(this, QStringLiteral("Error al respaldar"), err);
        }
    });
    menu->addAction(QStringLiteral("📂 Restaurar Respaldo TOTAL (.jverabackup)..."), this, [this]() {
        if (!manager_) return;
        if (manager_->hasAnyActiveStream()) {
            QMessageBox::warning(this, QStringLiteral("Transmisión en curso"),
                                 QStringLiteral("Detén primero tus canales antes de restaurar."));
            return;
        }
        const QString p = QFileDialog::getOpenFileName(
            this, QStringLiteral("Restaurar respaldo total JVERA OBS MultiSuite"),
            QString(), QStringLiteral("Respaldo JVERA (*.jverabackup *.json)"));
        if (p.isEmpty()) return;

        QString passphrase;
        if (jvera::core::isEncryptedSuiteBackupFile(p)) {
            bool ok = false;
            passphrase = QInputDialog::getText(
                this,
                QStringLiteral("Respaldo cifrado"),
                QStringLiteral("Introduce la contraseña con la que protegiste este respaldo:"),
                QLineEdit::Password,
                QString(),
                &ok);
            if (!ok || passphrase.isEmpty()) return;
        }

        const QString modCfgDir = QFileInfo(ConfigStore::defaultConfigFilePath()).absolutePath();
        if (!manager_ || manager_->hasAnyActiveStream()) {
            QMessageBox::warning(this, QStringLiteral("Canales activos"),
                                 QStringLiteral("Se canceló la restauración porque comenzó una transmisión."));
            return;
        }
        int cnt = 0;
        QString err;
        if (jvera::core::importFullSuiteBackup(p, cnt, err, passphrase, modCfgDir)) {
            if (manager_) {
                manager_->loadConfig();
            }
            QMessageBox::information(
                this,
                QStringLiteral("Respaldo restaurado"),
                QStringLiteral("Se restauraron %1 archivos de la suite (Multi-RTMP recargado al instante).\n\n"
                               "Reinicia OBS Studio para recargar Overlays y Letras con el respaldo restaurado.\n"
                               "(Por seguridad, el control Wi-Fi se mantiene desactivado hasta que lo habilites tú).").arg(cnt));
        } else {
            QMessageBox::critical(this, QStringLiteral("Error al restaurar"), err);
        }
    });
    backupMenuBtn_->setMenu(menu);

    footerRow->addWidget(backupMenuBtn_);

    infoBtn_ = new QPushButton(QStringLiteral("?"), this);
    infoBtn_->setObjectName(QStringLiteral("BtnGhost"));
    infoBtn_->setFixedWidth(26);
    infoBtn_->setCursor(Qt::PointingHandCursor);
    infoBtn_->setToolTip(QStringLiteral("Guía: plataformas soportadas, calculadora de internet, atajos OBS y actualizaciones."));
    connect(infoBtn_, &QPushButton::clicked, this, [this]() {
        onOpenInfoGuide(InfoGuideDialog::TabPlatforms);
    });
    footerRow->addWidget(infoBtn_);

    root->addLayout(footerRow);


}

void MultiRtmpDock::rebuildCards()
{
    // Limpiar tarjetas existentes conservando el stretch final
    while (cardsLayout_->count() > 1) {
        QLayoutItem *item = cardsLayout_->takeAt(0);
        if (QWidget *w = item->widget()) {
            w->deleteLater();
        }
        delete item;
    }

    const auto &targets = manager_->targets();
    const bool hasTargets = !targets.isEmpty();

    emptyStateCard_->setVisible(!hasTargets);
    scrollArea_->setVisible(hasTargets);

    for (int i = 0; i < targets.size(); ++i) {
        auto *target = targets[i];
        auto *card = new StreamCardWidget(target, i > 0, i + 1 < targets.size(), cardsContainer_);
        connect(card, &StreamCardWidget::startRequested, this, &MultiRtmpDock::onStartChannel);
        connect(card, &StreamCardWidget::stopRequested, this, &MultiRtmpDock::onStopChannel);
        connect(card, &StreamCardWidget::quickKeyRequested, this, &MultiRtmpDock::onQuickKeyChannel);
        connect(card, &StreamCardWidget::moveUpRequested, this, &MultiRtmpDock::onMoveChannelUp);
        connect(card, &StreamCardWidget::moveDownRequested, this, &MultiRtmpDock::onMoveChannelDown);
        connect(card, &StreamCardWidget::editRequested, this, &MultiRtmpDock::onEditChannel);
        connect(card, &StreamCardWidget::duplicateRequested, this, &MultiRtmpDock::onDuplicateChannel);
        connect(card, &StreamCardWidget::deleteRequested, this, &MultiRtmpDock::onDeleteChannel);
        cardsLayout_->insertWidget(cardsLayout_->count() - 1, card);
    }

    refreshHeader();
}

void MultiRtmpDock::refreshHeader()
{
    if (!manager_) return;
    const BroadcastSummary s = manager_->summary();

    if (s.liveCount > 0) {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 12px; color: #22C55E; border: none;"));
        headerTitleLabel_->setText(
            QStringLiteral("EN VIVO · %1/%2")
                .arg(s.liveCount)
                .arg(s.totalCount));
        headerSubLabel_->setText(
            QStringLiteral("Subida: %1 Mbps%2")
                .arg(QString::number(s.totalBitrateKbps / 1000.0, 'f', 1))
                .arg(s.errorCount > 0
                         ? QStringLiteral(" · ⚠ %1 revisar").arg(s.errorCount)
                         : QStringLiteral(" · Señal estable")));
        headerClockLabel_->setText(formatUptime(s.maxUptimeSeconds));
        headerClockLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #143B28; color: #4ADE80; border: 1px solid #22C55E; "
            "border-radius: 5px; padding: 1px 6px; font-weight: 700; font-size: 10px; }"));
    } else if (s.connectingCount > 0) {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 12px; color: #F59E0B; border: none;"));
        headerTitleLabel_->setText(QStringLiteral("CONECTANDO..."));
        headerSubLabel_->setText(QStringLiteral("Enlazando %1 destino(s).").arg(s.connectingCount));
        headerClockLabel_->setText(QStringLiteral("00:00"));
    } else if (s.stoppingCount > 0) {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 12px; color: #94A3B8; border: none;"));
        headerTitleLabel_->setText(QStringLiteral("DETENIENDO..."));
        headerSubLabel_->setText(QStringLiteral("Cerrando %1 transmisión(es).").arg(s.stoppingCount));
        headerClockLabel_->setText(QStringLiteral("00:00"));
    } else if (s.errorCount > 0) {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 12px; color: #EF4444; border: none;"));
        headerTitleLabel_->setText(QStringLiteral("REVISAR CANAL"));
        headerSubLabel_->setText(QStringLiteral("%1 canal con aviso abajo.").arg(s.errorCount));
        headerClockLabel_->setText(QStringLiteral("00:00"));
    } else {
        const int missingKeys = manager_->missingKeyCount();
        statusDotLabel_->setStyleSheet(missingKeys > 0
                                           ? QStringLiteral("font-size: 12px; color: #F59E0B; border: none;")
                                           : QStringLiteral("font-size: 12px; color: #38BDF8; border: none;"));
        headerTitleLabel_->setText(missingKeys ? QStringLiteral("FALTAN CLAVES")
                                              : s.totalCount ? QStringLiteral("LISTO · %1 %2")
                                                                   .arg(s.totalCount)
                                                                   .arg(s.totalCount == 1 ? QStringLiteral("canal") : QStringLiteral("canales"))
                                                             : QStringLiteral("SIN CANALES"));
        if (s.totalCount == 0) {
            headerSubLabel_->setText(QStringLiteral("Agrega tu primer canal abajo."));
        } else if (missingKeys > 0) {
            headerSubLabel_->setText(
                QStringLiteral("~%1 Mbps est. · ⚠ %2 sin clave")
                    .arg(QString::number(manager_->totalEstimatedUploadMbps(), 'f', 1))
                    .arg(missingKeys));
        } else {
            headerSubLabel_->setText(
                QStringLiteral("~%1 Mbps subida est.")
                    .arg(QString::number(manager_->totalEstimatedUploadMbps(), 'f', 1)));
        }
        headerClockLabel_->setText(QStringLiteral("00:00"));
        headerClockLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #121620; color: #94A3B8; border: 1px solid #2A3245; "
            "border-radius: 5px; padding: 1px 6px; font-weight: 700; font-size: 10px; }"));
    }

    uploadMeterBar_->setValue(std::clamp(static_cast<int>(s.totalBitrateKbps), 0, 25000));

    const auto &channels = manager_->targets();
    panBar_->setVisible(std::any_of(channels.begin(), channels.end(),
                                    [](const auto *t) { return t->config().isVertical(); }));
    const int runningTotal = s.liveCount + s.connectingCount + s.stoppingCount;
    const bool anyRunning = runningTotal > 0;
    const bool anyStopped = (s.totalCount > runningTotal);

    startAllBtn_->setVisible(s.totalCount > 1);
    const bool pending = manager_->syncPending();
    stopAllBtn_->setVisible(s.totalCount > 1 || pending);
    globalSyncCheck_->setVisible(s.totalCount > 0);
    addBtn_->setVisible(s.totalCount > 0);
    uploadMeterBar_->setVisible(anyRunning);
    startAllBtn_->setEnabled(s.totalCount > 0 && anyStopped);
    const bool closing = s.stoppingCount > 0 && !s.liveCount && !s.connectingCount;
    stopAllBtn_->setText(pending && !anyRunning ? QStringLiteral("Cancelar")
                        : closing ? QStringLiteral("Forzar cierre") : QStringLiteral("■ Detener todos"));
    stopAllBtn_->setEnabled(anyRunning || pending);
    refreshUpdateBannerVisibility();
}

void MultiRtmpDock::refreshSettings()
{
    globalSyncCheck_->blockSignals(true);
    globalSyncCheck_->setChecked(manager_->globalSyncWithObs());
    globalSyncCheck_->blockSignals(false);

    safeModeBtn_->blockSignals(true);
    safeModeBtn_->setChecked(manager_->safeModeEnabled());
    safeModeBtn_->setText(manager_->safeModeEnabled() ? QStringLiteral("🔒 Seguro")
                                                      : QStringLiteral("🔓 Libre"));
    safeModeBtn_->blockSignals(false);
}

void MultiRtmpDock::onAddChannelClicked()
{
    TargetWizardDialog dlg(nullptr, this);
    if (dlg.exec() == QDialog::Accepted) {
        manager_->addTarget(dlg.resultConfig());
    }
}

void MultiRtmpDock::onQuickKeyChannel(QString id)
{
    StreamTarget *t = manager_->findById(id);
    if (!t || t->isRunning())
        return;

    const auto &cfg = t->config();
    const auto preset = findPlatformPreset(cfg.platformId);

    QDialog dlg(this);
    dlg.setWindowTitle(QStringLiteral("🔑 Clave rápida — %1").arg(cfg.name));
    dlg.setMinimumWidth(460);
    dlg.setStyleSheet(wizardStyleSheet());

    auto *vl = new QVBoxLayout(&dlg);
    vl->setContentsMargins(16, 14, 16, 14);
    vl->setSpacing(10);

    auto *top = new QHBoxLayout();
    top->setSpacing(10);
    auto *ico = new QLabel(&dlg);
    ico->setPixmap(createPlatformBadgePixmap(cfg.platformId, 34));
    ico->setFixedSize(34, 34);
    auto *ttl = new QLabel(QStringLiteral("<b>%1</b><br><span style='color:#94A3B8;font-size:11px;'>%2 • %3</span>")
                               .arg(cfg.name.toHtmlEscaped(), preset.name.toHtmlEscaped(), preset.keyTypeLabel.toHtmlEscaped()),
                           &dlg);
    top->addWidget(ico);
    top->addWidget(ttl, 1);
    vl->addLayout(top);

    auto *keyRow = new QHBoxLayout();
    keyRow->setSpacing(6);
    auto *keyEdit = new QLineEdit(cfg.streamKey, &dlg);
    keyEdit->setEchoMode(QLineEdit::Password);
    keyEdit->setPlaceholderText(QStringLiteral("Pega aquí la clave de transmisión..."));
    keyRow->addWidget(keyEdit, 1);

    auto *visBtn = new QPushButton(QStringLiteral("Mostrar"), &dlg);
    visBtn->setObjectName(QStringLiteral("WizardSecondaryBtn"));
    visBtn->setCheckable(true);
    connect(visBtn, &QPushButton::toggled, &dlg, [keyEdit, visBtn](bool on) {
        keyEdit->setEchoMode(on ? QLineEdit::Normal : QLineEdit::Password);
        visBtn->setText(on ? QStringLiteral("Ocultar") : QStringLiteral("Mostrar"));
    });
    keyRow->addWidget(visBtn);

    auto *pasteBtn = new QPushButton(QStringLiteral("Pegar"), &dlg);
    pasteBtn->setObjectName(QStringLiteral("WizardSecondaryBtn"));
    connect(pasteBtn, &QPushButton::clicked, &dlg, [keyEdit]() {
        if (auto *cb = QGuiApplication::clipboard()) {
            const QString txt = cb->text().trimmed();
            if (!txt.isEmpty())
                keyEdit->setText(txt);
        }
    });
    keyRow->addWidget(pasteBtn);
    vl->addLayout(keyRow);

    auto *tip = new QLabel(preset.keyHelpSteps, &dlg);
    tip->setWordWrap(true);
    tip->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #15243D; color: #DBEAFE; border: 1px solid #284C80; border-radius: 8px; padding: 8px 10px; font-size: 11px; }"));
    vl->addWidget(tip);

    auto *btnRow = new QHBoxLayout();
    btnRow->addStretch(1);
    auto *cancelBtn = new QPushButton(QStringLiteral("Cancelar"), &dlg);
    cancelBtn->setObjectName(QStringLiteral("WizardSecondaryBtn"));
    connect(cancelBtn, &QPushButton::clicked, &dlg, &QDialog::reject);
    auto *saveBtn = new QPushButton(QStringLiteral("✓ Guardar clave"), &dlg);
    saveBtn->setObjectName(QStringLiteral("WizardSuccessBtn"));
    connect(saveBtn, &QPushButton::clicked, &dlg, &QDialog::accept);
    btnRow->addWidget(cancelBtn);
    btnRow->addWidget(saveBtn);
    vl->addLayout(btnRow);

    if (dlg.exec() == QDialog::Accepted && manager_ && !manager_->updateStreamKey(id, keyEdit->text())) {
        QMessageBox::warning(this, QStringLiteral("Clave sin guardar"),
                             QStringLiteral("Se conservó la clave anterior. Comprueba que el canal esté detenido y que OBS pueda guardar la configuración."));
    }
}

void MultiRtmpDock::onMoveChannelUp(const QString &id)
{
    manager_->moveTarget(id, -1);
}

void MultiRtmpDock::onMoveChannelDown(const QString &id)
{
    manager_->moveTarget(id, +1);
}

void MultiRtmpDock::onEditChannel(QString id)
{
    if (!manager_) return;
    StreamTarget *t = manager_->findById(id);
    if (!t || t->isRunning())
        return;

    const StreamTargetConfig snapshot = t->config();
    TargetWizardDialog dlg(&snapshot, this);
    if (dlg.exec() == QDialog::Accepted && manager_) {
        StreamTarget *fresh = manager_->findById(id);
        if (!fresh) return;
        if (fresh->isRunning()) {
            QMessageBox::warning(this, QStringLiteral("Canal en transmisión"),
                                 QStringLiteral("Este canal comenzó a transmitir mientras lo editabas. Detén el canal para guardar cambios."));
            return;
        }
        manager_->updateTarget(id, dlg.resultConfig());
    }
}

void MultiRtmpDock::onDuplicateChannel(const QString &id)
{
    if (manager_) manager_->duplicateTarget(id);
}

void MultiRtmpDock::onDeleteChannel(QString id)
{
    if (!manager_) return;
    StreamTarget *t = manager_->findById(id);
    if (!t || t->isRunning())
        return;

    const QString nameCopy = t->config().name;
    const auto reply = QMessageBox::question(
        this,
        QStringLiteral("Eliminar canal"),
        QStringLiteral("¿Deseas eliminar el canal '%1' de tu lista?").arg(nameCopy),
        QMessageBox::Yes | QMessageBox::No,
        QMessageBox::No);

    if (reply == QMessageBox::Yes && manager_) {
        StreamTarget *fresh = manager_->findById(id);
        if (!fresh) return;
        if (fresh->isRunning()) {
            QMessageBox::warning(this, QStringLiteral("Canal en transmisión"),
                                 QStringLiteral("Este canal comenzó a transmitir. Detén el canal primero antes de eliminarlo."));
            return;
        }
        manager_->removeTarget(id);
    }
}

void MultiRtmpDock::onStartChannel(const QString &id)
{
    if (!manager_) return;
    if (StreamTarget *t = manager_->findById(id)) {
        t->start();
    }
}

void MultiRtmpDock::onStopChannel(QString id)
{
    if (!manager_) return;
    StreamTarget *t = manager_->findById(id);
    if (!t || !t->isRunning())
        return;

    const bool forceNow = (t->state() == StreamState::Stopping);
    const QString nameCopy = t->config().name;

    if (!forceNow && manager_->safeModeEnabled()) {
        const bool ok = confirmStopAction(
            QStringLiteral("Confirmar corte de transmisión"),
            QStringLiteral("¿Seguro que deseas detener '%1'?\n\nLa transmisión en vivo se cortará inmediatamente.")
                .arg(nameCopy));
        if (!ok || !manager_)
            return;
    }

    // Re-obtener puntero tras el diálogo modal para evitar Use-After-Free
    StreamTarget *fresh = manager_->findById(id);
    if (fresh && fresh->isRunning()) {
        fresh->stop(forceNow);
    }
}

void MultiRtmpDock::onStartAllClicked()
{
    if (!manager_) return;
    manager_->startAll();
}

void MultiRtmpDock::onStopAllClicked()
{
    if (!manager_) return;
    const BroadcastSummary s = manager_->summary();
    const int activeTotal = s.liveCount + s.connectingCount + s.stoppingCount;
    if (activeTotal == 0) {
        if (manager_->syncPending()) manager_->stopAll();
        return;
    }

    const bool forceOnlyStopping = (s.liveCount == 0 && s.connectingCount == 0 && s.stoppingCount > 0);
    if (!forceOnlyStopping && manager_->safeModeEnabled()) {
        const bool ok = confirmStopAction(
            QStringLiteral("Detener todas las transmisiones"),
            QStringLiteral("Hay %1 canal(es) transmitiendo en este momento.\n\n"
                           "¿Seguro que deseas detener TODOS los canales ahora?")
                .arg(activeTotal));
        if (!ok || !manager_)
            return;
    }

    manager_->stopAll(forceOnlyStopping);
}

bool MultiRtmpDock::confirmStopAction(const QString &title, const QString &message)
{
    QMessageBox box(this);
    box.setIcon(QMessageBox::Warning);
    box.setWindowTitle(title);
    box.setText(message);
    QPushButton *stopBtn = box.addButton(QStringLiteral("Sí, detener ahora"), QMessageBox::DestructiveRole);
    QPushButton *keepBtn = box.addButton(QStringLiteral("Cancelar (seguir en vivo)"), QMessageBox::RejectRole);
    box.setDefaultButton(keepBtn);
    box.exec();
    return box.clickedButton() == stopBtn;
}

void MultiRtmpDock::onExportBackup(bool includeKeys)
{
    const QString suggested = includeKeys
                                  ? QStringLiteral("jvera-multirtmp-respaldo.json")
                                  : QStringLiteral("jvera-multirtmp-plantilla.json");
    const QString path = QFileDialog::getSaveFileName(
        this,
        QStringLiteral("Guardar configuración de canales"),
        suggested,
        QStringLiteral("Configuración JSON (*.json)"));
    if (path.isEmpty())
        return;

    if (manager_->exportConfig(path, includeKeys)) {
        QMessageBox::information(
            this,
            QStringLiteral("Respaldo guardado"),
            includeKeys
                ? QStringLiteral("Configuración guardada con éxito. Protege este archivo porque incluye tus claves de transmisión.")
                : QStringLiteral("Plantilla guardada sin claves. Puedes compartirla de forma segura con otros voluntarios."));
    } else {
        QMessageBox::critical(this, QStringLiteral("Error al guardar"), QStringLiteral("No se pudo escribir el archivo en esa ubicación."));
    }
}

void MultiRtmpDock::onImportBackup()
{
    if (!manager_ || manager_->hasAnyActiveStream()) {
        QMessageBox::warning(
            this,
            QStringLiteral("Transmisión en curso"),
            QStringLiteral("Detén primero los canales en vivo antes de importar una configuración nueva."));
        return;
    }

    const QString path = QFileDialog::getOpenFileName(
        this,
        QStringLiteral("Importar respaldo de canales"),
        QString(),
        QStringLiteral("Configuración JSON (*.json)"));
    if (path.isEmpty())
        return;

    QString err;
    if (!manager_) return;
    if (manager_->importConfig(path, err)) {
        QMessageBox::information(
            this,
            QStringLiteral("Respaldo restaurado"),
            QStringLiteral("Se cargaron %1 canal(es) correctamente.").arg(manager_->targets().size()));
    } else {
        QMessageBox::critical(this, QStringLiteral("Error al importar"), err);
    }
}

void MultiRtmpDock::onOpenInfoGuide(int initialTab)
{
    InfoGuideDialog dlg(manager_, static_cast<InfoGuideDialog::TabIndex>(initialTab), this);
    if (pendingUpdate_.hasUpdate) {
        dlg.showUpdateInfo(pendingUpdate_);
    }
    dlg.exec();
    refreshUpdateBannerVisibility();
}

void MultiRtmpDock::onUpdateAvailable(const UpdateInfo &info, bool manualRequest)
{
    pendingUpdate_ = info;
    updateBannerDismissed_ = false;
    updateBannerLabel_->setText(
        QStringLiteral("✨ Nueva versión disponible: v%1 (tienes v%2)")
            .arg(info.latestVersion, info.currentVersion));
    refreshUpdateBannerVisibility();

    if (manualRequest && !manager_->hasAnyActiveStream()) {
        onOpenInfoGuide(InfoGuideDialog::TabUpdates);
    }
}

void MultiRtmpDock::refreshUpdateBannerVisibility()
{
    if (!updateBanner_ || !manager_)
        return;

    const bool isSkipped = !pendingUpdate_.latestVersion.isEmpty() &&
                           pendingUpdate_.latestVersion == manager_->skippedUpdateVersion();
    const bool liveNow = manager_->hasAnyActiveStream();

    // Nunca mostramos banners de actualizacion durante un culto en vivo
    const bool show = pendingUpdate_.hasUpdate && !updateBannerDismissed_ && !isSkipped && !liveNow;
    updateBanner_->setVisible(show);
}

} // namespace iglesia::ui
