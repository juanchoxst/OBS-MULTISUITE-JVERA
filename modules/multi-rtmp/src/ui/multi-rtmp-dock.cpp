#include "ui/multi-rtmp-dock.hpp"
#include "ui/info-guide-dialog.hpp"
#include "ui/stream-card-widget.hpp"
#include "ui/target-wizard-dialog.hpp"
#include "ui/theme-styles.hpp"

#include <QDesktopServices>
#include <QFileDialog>
#include <QHBoxLayout>
#include <QMenu>
#include <QMessageBox>
#include <QUrl>
#include <algorithm>

namespace iglesia::ui {

MultiRtmpDock::MultiRtmpDock(StreamManager *manager, QWidget *parent)
    : QWidget(parent), manager_(manager)
{
    setObjectName(QStringLiteral("IglesiaMultiRtmpDock"));
    setMinimumWidth(315);
    setStyleSheet(dockStyleSheet());

    buildUi();
    refreshSettings();
    rebuildCards();
    refreshHeader();

    connect(manager_, &StreamManager::targetsChanged, this, &MultiRtmpDock::rebuildCards);
    connect(manager_, &StreamManager::summaryChanged, this, &MultiRtmpDock::refreshHeader);
    connect(manager_, &StreamManager::settingsChanged, this, &MultiRtmpDock::refreshSettings);

    if (manager_->updateChecker()) {
        connect(manager_->updateChecker(), &UpdateChecker::updateAvailable,
                this, &MultiRtmpDock::onUpdateAvailable);
    }
}

void MultiRtmpDock::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(10, 10, 10, 10);
    root->setSpacing(10);

    // 1. Cabecera visual de estado general
    auto *headerCard = new QFrame(this);
    headerCard->setObjectName(QStringLiteral("BroadcastHeaderCard"));
    auto *hLayout = new QVBoxLayout(headerCard);
    hLayout->setContentsMargins(12, 10, 12, 10);
    hLayout->setSpacing(6);

    auto *topLine = new QHBoxLayout();
    topLine->setSpacing(8);

    statusDotLabel_ = new QLabel(QStringLiteral("●"), headerCard);
    statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 16px; color: #64748B;"));
    topLine->addWidget(statusDotLabel_);

    headerTitleLabel_ = new QLabel(QStringLiteral("LISTO PARA TRANSMITIR"), headerCard);
    headerTitleLabel_->setObjectName(QStringLiteral("HeaderTitle"));
    topLine->addWidget(headerTitleLabel_, 1);

    headerClockLabel_ = new QLabel(QStringLiteral("00:00"), headerCard);
    headerClockLabel_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #121620; color: #CBD5E1; border: 1px solid #2A3245; "
        "border-radius: 6px; padding: 2px 7px; font-weight: 700; font-size: 11px; }"));
    topLine->addWidget(headerClockLabel_);
    hLayout->addLayout(topLine);

    headerSubLabel_ = new QLabel(headerCard);
    headerSubLabel_->setObjectName(QStringLiteral("HeaderSub"));
    hLayout->addWidget(headerSubLabel_);

    uploadMeterBar_ = new QProgressBar(headerCard);
    uploadMeterBar_->setObjectName(QStringLiteral("UploadMeter"));
    uploadMeterBar_->setRange(0, 25000); // Escala visual 0 - 25 Mbps
    uploadMeterBar_->setValue(0);
    uploadMeterBar_->setTextVisible(false);
    hLayout->addWidget(uploadMeterBar_);

    root->addWidget(headerCard);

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
        QDesktopServices::openUrl(QUrl(url));
    });

    ubActions->addWidget(updateViewBtn_);
    ubActions->addWidget(updateDownloadBtn_);
    ubActions->addStretch(1);
    ubLayout->addLayout(ubActions);

    updateBanner_->setVisible(false);
    root->addWidget(updateBanner_);

    // 2. Botones maestros grandes
    auto *masterRow = new QHBoxLayout();
    masterRow->setSpacing(8);

    startAllBtn_ = new QPushButton(QStringLiteral("▶  INICIAR TODOS"), this);
    startAllBtn_->setObjectName(QStringLiteral("BtnStartAll"));
    startAllBtn_->setCursor(Qt::PointingHandCursor);
    startAllBtn_->setMinimumHeight(38);
    connect(startAllBtn_, &QPushButton::clicked, this, &MultiRtmpDock::onStartAllClicked);

    stopAllBtn_ = new QPushButton(QStringLiteral("■  DETENER TODOS"), this);
    stopAllBtn_->setObjectName(QStringLiteral("BtnStopAll"));
    stopAllBtn_->setCursor(Qt::PointingHandCursor);
    stopAllBtn_->setMinimumHeight(38);
    connect(stopAllBtn_, &QPushButton::clicked, this, &MultiRtmpDock::onStopAllClicked);

    masterRow->addWidget(startAllBtn_, 1);
    masterRow->addWidget(stopAllBtn_, 1);
    root->addLayout(masterRow);

    // 3. Switch de sincronizacion con OBS
    globalSyncCheck_ = new QCheckBox(
        QStringLiteral("Activar canales al pulsar 'Iniciar transmision' en OBS"),
        this);
    globalSyncCheck_->setObjectName(QStringLiteral("SyncCheck"));
    globalSyncCheck_->setCursor(Qt::PointingHandCursor);
    connect(globalSyncCheck_, &QCheckBox::toggled, this, [this](bool checked) {
        if (manager_)
            manager_->setGlobalSyncWithObs(checked);
    });
    root->addWidget(globalSyncCheck_);

    // 4. Estado vacio amigable (primera vez)
    emptyStateCard_ = new QFrame(this);
    emptyStateCard_->setObjectName(QStringLiteral("EmptyStateCard"));
    auto *emptyLayout = new QVBoxLayout(emptyStateCard_);
    emptyLayout->setContentsMargins(18, 26, 18, 26);
    emptyLayout->setSpacing(10);
    emptyLayout->setAlignment(Qt::AlignCenter);

    auto *emptyIcon = new QLabel(emptyStateCard_);
    emptyIcon->setPixmap(createPlatformBadgePixmap(QStringLiteral("church_web"), 52));
    emptyIcon->setAlignment(Qt::AlignCenter);
    emptyLayout->addWidget(emptyIcon);

    auto *emptyTitle = new QLabel(QStringLiteral("Aun no tienes canales"), emptyStateCard_);
    emptyTitle->setAlignment(Qt::AlignCenter);
    emptyTitle->setStyleSheet(QStringLiteral("font-size: 14px; font-weight: 700; color: #F8FAFC;"));
    emptyLayout->addWidget(emptyTitle);

    auto *emptyBody = new QLabel(
        QStringLiteral("Agrega YouTube, Facebook, Instagram o el servidor de tu iglesia "
                       "en 3 pasos faciles y transmite a todos a la vez."),
        emptyStateCard_);
    emptyBody->setAlignment(Qt::AlignCenter);
    emptyBody->setWordWrap(true);
    emptyBody->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #94A3B8;"));
    emptyLayout->addWidget(emptyBody);

    auto *emptyAddBtn = new QPushButton(QStringLiteral("+ Agregar mi primer canal"), emptyStateCard_);
    emptyAddBtn->setObjectName(QStringLiteral("BtnPrimary"));
    emptyAddBtn->setCursor(Qt::PointingHandCursor);
    emptyAddBtn->setMinimumHeight(38);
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
    cardsLayout_->setSpacing(9);
    cardsLayout_->addStretch(1);

    scrollArea_->setWidget(cardsContainer_);
    root->addWidget(scrollArea_, 1);

    // 6. Barra inferior de utilidades
    auto *footerRow = new QHBoxLayout();
    footerRow->setSpacing(6);

    addBtn_ = new QPushButton(QStringLiteral("+ Nuevo canal"), this);
    addBtn_->setObjectName(QStringLiteral("BtnPrimary"));
    addBtn_->setCursor(Qt::PointingHandCursor);
    connect(addBtn_, &QPushButton::clicked, this, &MultiRtmpDock::onAddChannelClicked);
    footerRow->addWidget(addBtn_, 2);

    safeModeBtn_ = new QPushButton(QStringLiteral("🔒 Seguro"), this);
    safeModeBtn_->setObjectName(QStringLiteral("BtnGhost"));
    safeModeBtn_->setCheckable(true);
    safeModeBtn_->setCursor(Qt::PointingHandCursor);
    safeModeBtn_->setToolTip(QStringLiteral(
        "Modo Seguro para Voluntarios: pide confirmacion antes de detener un canal en vivo."));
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
    menu->addAction(QStringLiteral("Importar respaldo desde archivo..."), this, &MultiRtmpDock::onImportBackup);
    backupMenuBtn_->setMenu(menu);

    footerRow->addWidget(backupMenuBtn_);

    infoBtn_ = new QPushButton(QStringLiteral("? Guia"), this);
    infoBtn_->setObjectName(QStringLiteral("BtnGhost"));
    infoBtn_->setCursor(Qt::PointingHandCursor);
    infoBtn_->setToolTip(QStringLiteral("Ver plataformas soportadas, calculadora de internet y actualizaciones."));
    connect(infoBtn_, &QPushButton::clicked, this, [this]() {
        onOpenInfoGuide(InfoGuideDialog::TabPlatforms);
    });
    footerRow->addWidget(infoBtn_);

    root->addLayout(footerRow);

    auto *creditLbl = new QLabel(
        QStringLiteral("Desarrollado por <a href=\"https://judaservices.com\" style=\"color:#60A5FA;text-decoration:none;font-weight:700;\">Juan Vera · JudaServices.com</a>"),
        this);
    creditLbl->setOpenExternalLinks(true);
    creditLbl->setAlignment(Qt::AlignRight);
    creditLbl->setStyleSheet(QStringLiteral("font-size: 10px; color: #94A3B8; padding-right: 2px;"));
    root->addWidget(creditLbl);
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

    for (auto *target : targets) {
        auto *card = new StreamCardWidget(target, cardsContainer_);
        connect(card, &StreamCardWidget::startRequested, this, &MultiRtmpDock::onStartChannel);
        connect(card, &StreamCardWidget::stopRequested, this, &MultiRtmpDock::onStopChannel);
        connect(card, &StreamCardWidget::editRequested, this, &MultiRtmpDock::onEditChannel);
        connect(card, &StreamCardWidget::duplicateRequested, this, &MultiRtmpDock::onDuplicateChannel);
        connect(card, &StreamCardWidget::deleteRequested, this, &MultiRtmpDock::onDeleteChannel);
        cardsLayout_->insertWidget(cardsLayout_->count() - 1, card);
    }

    refreshHeader();
}

void MultiRtmpDock::refreshHeader()
{
    const BroadcastSummary s = manager_->summary();

    if (s.liveCount > 0) {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 16px; color: #22C55E;"));
        headerTitleLabel_->setText(
            QStringLiteral("EN VIVO • %1 de %2 %3")
                .arg(s.liveCount)
                .arg(s.totalCount)
                .arg(s.totalCount == 1 ? QStringLiteral("canal") : QStringLiteral("canales")));
        headerSubLabel_->setText(
            QStringLiteral("Subida total: %1 Mbps  •  %2")
                .arg(QString::number(s.totalBitrateKbps / 1000.0, 'f', 1))
                .arg(s.errorCount > 0
                         ? QStringLiteral("%1 canal necesita revision").arg(s.errorCount)
                         : QStringLiteral("Senal transmitiendo correctamente")));
        headerClockLabel_->setText(formatUptime(s.maxUptimeSeconds));
        headerClockLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #143B28; color: #4ADE80; border: 1px solid #22C55E; "
            "border-radius: 6px; padding: 2px 7px; font-weight: 700; font-size: 11px; }"));
    } else if (s.connectingCount > 0) {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 16px; color: #F59E0B;"));
        headerTitleLabel_->setText(QStringLiteral("CONECTANDO CANALES..."));
        headerSubLabel_->setText(QStringLiteral("Estableciendo enlace con %1 destino(s).").arg(s.connectingCount));
        headerClockLabel_->setText(QStringLiteral("00:00"));
    } else if (s.errorCount > 0) {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 16px; color: #EF4444;"));
        headerTitleLabel_->setText(QStringLiteral("ATENCION • REVISAR CANAL"));
        headerSubLabel_->setText(QStringLiteral("%1 canal mostro un aviso. Revisa la tarjeta roja abajo.").arg(s.errorCount));
        headerClockLabel_->setText(QStringLiteral("00:00"));
    } else {
        statusDotLabel_->setStyleSheet(QStringLiteral("font-size: 16px; color: #64748B;"));
        headerTitleLabel_->setText(QStringLiteral("LISTO PARA TRANSMITIR"));
        headerSubLabel_->setText(
            s.totalCount == 0
                ? QStringLiteral("Agrega tus plataformas para transmitir en simultaneo.")
                : QStringLiteral("%1 %2 listo(s) para iniciar el culto.")
                      .arg(s.totalCount)
                      .arg(s.totalCount == 1 ? QStringLiteral("canal") : QStringLiteral("canales")));
        headerClockLabel_->setText(QStringLiteral("00:00"));
        headerClockLabel_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: #121620; color: #94A3B8; border: 1px solid #2A3245; "
            "border-radius: 6px; padding: 2px 7px; font-weight: 700; font-size: 11px; }"));
    }

    uploadMeterBar_->setValue(std::clamp(static_cast<int>(s.totalBitrateKbps), 0, 25000));

    const bool anyRunning = (s.liveCount + s.connectingCount) > 0;
    const bool anyStopped = (s.totalCount > (s.liveCount + s.connectingCount));

    startAllBtn_->setEnabled(s.totalCount > 0 && anyStopped);
    stopAllBtn_->setEnabled(anyRunning);
    refreshUpdateBannerVisibility();
}

void MultiRtmpDock::refreshSettings()
{
    globalSyncCheck_->blockSignals(true);
    globalSyncCheck_->setChecked(manager_->globalSyncWithObs());
    globalSyncCheck_->blockSignals(false);

    safeModeBtn_->blockSignals(true);
    safeModeBtn_->setChecked(manager_->safeModeEnabled());
    safeModeBtn_->setText(manager_->safeModeEnabled() ? QStringLiteral("🔒 Seguro: ON")
                                                      : QStringLiteral("🔓 Seguro: OFF"));
    safeModeBtn_->blockSignals(false);
}

void MultiRtmpDock::onAddChannelClicked()
{
    TargetWizardDialog dlg(nullptr, this);
    if (dlg.exec() == QDialog::Accepted) {
        manager_->addTarget(dlg.resultConfig());
    }
}

void MultiRtmpDock::onEditChannel(const QString &id)
{
    StreamTarget *t = manager_->findById(id);
    if (!t || t->isRunning())
        return;

    TargetWizardDialog dlg(&t->config(), this);
    if (dlg.exec() == QDialog::Accepted) {
        manager_->updateTarget(id, dlg.resultConfig());
    }
}

void MultiRtmpDock::onDuplicateChannel(const QString &id)
{
    manager_->duplicateTarget(id);
}

void MultiRtmpDock::onDeleteChannel(const QString &id)
{
    StreamTarget *t = manager_->findById(id);
    if (!t || t->isRunning())
        return;

    const auto reply = QMessageBox::question(
        this,
        QStringLiteral("Eliminar canal"),
        QStringLiteral("¿Deseas eliminar el canal '%1' de tu lista?").arg(t->config().name),
        QMessageBox::Yes | QMessageBox::No,
        QMessageBox::No);

    if (reply == QMessageBox::Yes) {
        manager_->removeTarget(id);
    }
}

void MultiRtmpDock::onStartChannel(const QString &id)
{
    if (StreamTarget *t = manager_->findById(id)) {
        t->start();
    }
}

void MultiRtmpDock::onStopChannel(const QString &id)
{
    StreamTarget *t = manager_->findById(id);
    if (!t || !t->isRunning())
        return;

    if (manager_->safeModeEnabled()) {
        const bool ok = confirmStopAction(
            QStringLiteral("Confirmar corte de transmision"),
            QStringLiteral("¿Seguro que deseas detener '%1'?\n\nLa transmision en vivo se cortara inmediatamente.")
                .arg(t->config().name));
        if (!ok)
            return;
    }

    t->stop(false);
}

void MultiRtmpDock::onStartAllClicked()
{
    manager_->startAll();
}

void MultiRtmpDock::onStopAllClicked()
{
    const BroadcastSummary s = manager_->summary();
    if (s.liveCount + s.connectingCount == 0)
        return;

    if (manager_->safeModeEnabled()) {
        const bool ok = confirmStopAction(
            QStringLiteral("Detener todas las transmisiones"),
            QStringLiteral("Hay %1 canal(es) transmitiendo en este momento.\n\n"
                           "¿Seguro que deseas detener TODOS los canales ahora?")
                .arg(s.liveCount + s.connectingCount));
        if (!ok)
            return;
    }

    manager_->stopAll(false);
}

bool MultiRtmpDock::confirmStopAction(const QString &title, const QString &message)
{
    QMessageBox box(this);
    box.setIcon(QMessageBox::Warning);
    box.setWindowTitle(title);
    box.setText(message);
    QPushButton *stopBtn = box.addButton(QStringLiteral("Si, detener ahora"), QMessageBox::DestructiveRole);
    QPushButton *keepBtn = box.addButton(QStringLiteral("Cancelar (seguir en vivo)"), QMessageBox::RejectRole);
    box.setDefaultButton(keepBtn);
    box.exec();
    return box.clickedButton() == stopBtn;
}

void MultiRtmpDock::onExportBackup(bool includeKeys)
{
    const QString suggested = includeKeys
                                  ? QStringLiteral("iglesia-multirtmp-respaldo.json")
                                  : QStringLiteral("iglesia-multirtmp-plantilla.json");
    const QString path = QFileDialog::getSaveFileName(
        this,
        QStringLiteral("Guardar configuracion de canales"),
        suggested,
        QStringLiteral("Configuracion JSON (*.json)"));
    if (path.isEmpty())
        return;

    if (manager_->exportConfig(path, includeKeys)) {
        QMessageBox::information(
            this,
            QStringLiteral("Respaldo guardado"),
            includeKeys
                ? QStringLiteral("Configuracion guardada con exito. Protege este archivo porque incluye tus claves de transmision.")
                : QStringLiteral("Plantilla guardada sin claves. Puedes compartirla de forma segura con otros voluntarios."));
    } else {
        QMessageBox::critical(this, QStringLiteral("Error al guardar"), QStringLiteral("No se pudo escribir el archivo en esa ubicacion."));
    }
}

void MultiRtmpDock::onImportBackup()
{
    const BroadcastSummary s = manager_->summary();
    if (s.liveCount + s.connectingCount > 0) {
        QMessageBox::warning(
            this,
            QStringLiteral("Transmision en curso"),
            QStringLiteral("Deten primero los canales en vivo antes de importar una configuracion nueva."));
        return;
    }

    const QString path = QFileDialog::getOpenFileName(
        this,
        QStringLiteral("Importar respaldo de canales"),
        QString(),
        QStringLiteral("Configuracion JSON (*.json)"));
    if (path.isEmpty())
        return;

    QString err;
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
        QStringLiteral("✨ Nueva version disponible: v%1 (tienes v%2)")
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
