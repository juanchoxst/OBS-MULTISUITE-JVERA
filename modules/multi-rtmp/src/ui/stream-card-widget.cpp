#include "ui/stream-card-widget.hpp"
#include "platform-presets.hpp"
#include "ui/theme-styles.hpp"

#include <QHBoxLayout>
#include <QMenu>
#include <QVBoxLayout>

namespace iglesia::ui {

StreamCardWidget::StreamCardWidget(StreamTarget *target,
                                   bool canMoveUp,
                                   bool canMoveDown,
                                   QWidget *parent)
    : QFrame(parent), target_(target), canMoveUp_(canMoveUp), canMoveDown_(canMoveDown)
{
    setObjectName(QStringLiteral("StreamCard"));
    buildUi();
    refreshFromTarget();

    connect(target_, &StreamTarget::configChanged, this, &StreamCardWidget::refreshFromTarget);
    connect(target_, &StreamTarget::stateChanged, this, [this](StreamState) { refreshFromTarget(); });
    connect(target_, &StreamTarget::telemetryUpdated, this, &StreamCardWidget::refreshFromTarget);
}

void StreamCardWidget::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(8, 6, 8, 6);
    root->setSpacing(5);

    // 1. Fila superior compacta: Icono plataforma + Nombre + Subtítulo + Semáforo de estado
    auto *topRow = new QHBoxLayout();
    topRow->setSpacing(7);

    iconLabel_ = new QLabel(this);
    iconLabel_->setFixedSize(26, 26);
    topRow->addWidget(iconLabel_, 0, Qt::AlignVCenter);

    auto *titleCol = new QVBoxLayout();
    titleCol->setSpacing(0);

    nameLabel_ = new QLabel(this);
    nameLabel_->setStyleSheet(QStringLiteral("font-size: 12px; font-weight: 700; color: #F8FAFC;"));
    nameLabel_->setWordWrap(false);
    titleCol->addWidget(nameLabel_);

    subtitleLabel_ = new QLabel(this);
    subtitleLabel_->setStyleSheet(QStringLiteral("font-size: 10px; color: #94A3B8;"));
    subtitleLabel_->setWordWrap(false);
    titleCol->addWidget(subtitleLabel_);

    topRow->addLayout(titleCol, 1);

    statusPill_ = new QLabel(this);
    statusPill_->setAlignment(Qt::AlignCenter);
    topRow->addWidget(statusPill_, 0, Qt::AlignVCenter);

    root->addLayout(topRow);

    // 2. Gráfica en tiempo real (visible solo cuando está EN VIVO)
    sparkline_ = new SparklineWidget(this);
    sparkline_->setMaximumHeight(32);
    root->addWidget(sparkline_);

    // 3. Métricas en vivo (se oculta cuando el canal está detenido para ahorrar espacio)
    metricsRowWidget_ = new QWidget(this);
    auto *metricsRow = new QHBoxLayout(metricsRowWidget_);
    metricsRow->setContentsMargins(0, 0, 0, 0);
    metricsRow->setSpacing(6);

    auto makeMetric = [this]() {
        auto *lbl = new QLabel(metricsRowWidget_);
        lbl->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #CBD5E1;"));
        return lbl;
    };

    bitrateLabel_ = makeMetric();
    fpsLabel_ = makeMetric();
    uptimeLabel_ = makeMetric();
    healthLabel_ = makeMetric();
    healthLabel_->setAlignment(Qt::AlignRight | Qt::AlignVCenter);

    metricsRow->addWidget(bitrateLabel_);
    metricsRow->addWidget(fpsLabel_);
    metricsRow->addWidget(uptimeLabel_);
    metricsRow->addStretch(1);
    metricsRow->addWidget(healthLabel_);
    metricsRowWidget_->setVisible(false);
    root->addWidget(metricsRowWidget_);

    // 4. Banner de diagnóstico humano (solo visible en error)
    errorBanner_ = new QFrame(this);
    errorBanner_->setStyleSheet(QStringLiteral(
        "QFrame { background-color: #2B171D; border: 1px solid #7F1D1D; border-radius: 8px; }"));
    auto *errLayout = new QVBoxLayout(errorBanner_);
    errLayout->setContentsMargins(10, 8, 10, 8);
    errLayout->setSpacing(5);

    errorTitleLabel_ = new QLabel(errorBanner_);
    errorTitleLabel_->setStyleSheet(QStringLiteral("font-size: 11.5px; font-weight: 700; color: #FCA5A5; border: none;"));
    errorTitleLabel_->setWordWrap(true);
    errLayout->addWidget(errorTitleLabel_);

    errorDetailLabel_ = new QLabel(errorBanner_);
    errorDetailLabel_->setStyleSheet(QStringLiteral("font-size: 11px; color: #FECACA; border: none;"));
    errorDetailLabel_->setWordWrap(true);
    errLayout->addWidget(errorDetailLabel_);

    auto *errBtnRow = new QHBoxLayout();
    errBtnRow->setSpacing(6);
    retryBtn_ = new QPushButton(QStringLiteral("Reintentar"), errorBanner_);
    retryBtn_->setCursor(Qt::PointingHandCursor);
    retryBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #DC2626; color: white; border: none; border-radius: 6px; padding: 5px 10px; font-weight: 700; font-size: 11px; }"
        "QPushButton:hover { background-color: #B91C1C; }"));
    fixBtn_ = new QPushButton(QStringLiteral("Revisar configuración"), errorBanner_);
    fixBtn_->setCursor(Qt::PointingHandCursor);
    fixBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #3F1F27; color: #FECACA; border: 1px solid #991B1B; border-radius: 6px; padding: 5px 10px; font-weight: 600; font-size: 11px; }"
        "QPushButton:hover { background-color: #542632; }"));
    errBtnRow->addWidget(retryBtn_);
    errBtnRow->addWidget(fixBtn_);
    errBtnRow->addStretch(1);
    errLayout->addLayout(errBtnRow);

    errorBanner_->setVisible(false);
    root->addWidget(errorBanner_);

    // 5. Botones de acción compactos para docks pequeños
    auto *actionRow = new QHBoxLayout();
    actionRow->setSpacing(4);

    toggleStreamBtn_ = new QPushButton(this);
    toggleStreamBtn_->setMinimumHeight(26);
    toggleStreamBtn_->setCursor(Qt::PointingHandCursor);
    actionRow->addWidget(toggleStreamBtn_, 2);

    const QString secStyle = QStringLiteral(
        "QPushButton { background-color: #212838; color: #CBD5E1; border: 1px solid #323D54; border-radius: 6px; padding: 3px 6px; font-size: 10.5px; font-weight: 600; }"
        "QPushButton:hover { background-color: #2B354A; color: #FFFFFF; }"
        "QPushButton:disabled { background-color: #161B26; color: #475569; border-color: #222938; }");

    quickKeyBtn_ = new QPushButton(QStringLiteral("🔑 Clave"), this);
    quickKeyBtn_->setStyleSheet(secStyle);
    quickKeyBtn_->setMinimumHeight(26);
    quickKeyBtn_->setCursor(Qt::PointingHandCursor);
    quickKeyBtn_->setToolTip(QStringLiteral("Pegar o actualizar rápidamente la clave de transmisión (ideal para Instagram/TikTok)"));

    editBtn_ = new QPushButton(QStringLiteral("Editar"), this);
    editBtn_->setStyleSheet(secStyle);
    editBtn_->setMinimumHeight(26);
    editBtn_->setCursor(Qt::PointingHandCursor);

    auto *more = new QPushButton(QStringLiteral("⋯"), this);
    more->setMinimumHeight(26);
    more->setFixedWidth(28);
    more->setCursor(Qt::PointingHandCursor);
    more->setToolTip(QStringLiteral("Más opciones: subir, bajar, duplicar o eliminar canal"));
    more->setStyleSheet(secStyle + QStringLiteral("QPushButton::menu-indicator { image: none; width: 0px; }"));
    auto *menu = new QMenu(more);
    moveUpBtn_ = menu->addAction(QStringLiteral("Subir canal"));
    moveDownBtn_ = menu->addAction(QStringLiteral("Bajar canal"));
    duplicateBtn_ = menu->addAction(QStringLiteral("Duplicar canal"));
    menu->addSeparator();
    deleteBtn_ = menu->addAction(QStringLiteral("Eliminar canal"));
    more->setMenu(menu);
    actionRow->addWidget(quickKeyBtn_);
    actionRow->addWidget(editBtn_);
    actionRow->addWidget(more);

    root->addLayout(actionRow);

    // Conexiones
    connect(toggleStreamBtn_, &QPushButton::clicked, this, [this]() {
        if (!target_)
            return;
        if (target_->isRunning()) {
            emit stopRequested(target_->config().id);
        } else {
            emit startRequested(target_->config().id);
        }
    });
    connect(retryBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit startRequested(target_->config().id);
    });
    connect(fixBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit editRequested(target_->config().id);
    });
    connect(quickKeyBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit quickKeyRequested(target_->config().id);
    });
    connect(moveUpBtn_, &QAction::triggered, this, [this]() {
        if (target_)
            emit moveUpRequested(target_->config().id);
    });
    connect(moveDownBtn_, &QAction::triggered, this, [this]() {
        if (target_)
            emit moveDownRequested(target_->config().id);
    });
    connect(editBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit editRequested(target_->config().id);
    });
    connect(duplicateBtn_, &QAction::triggered, this, [this]() {
        if (target_)
            emit duplicateRequested(target_->config().id);
    });
    connect(deleteBtn_, &QAction::triggered, this, [this]() {
        if (target_)
            emit deleteRequested(target_->config().id);
    });
}

void StreamCardWidget::applyPlatformAccent()
{
    if (!target_)
        return;
    const QString platId = target_->config().platformId;
    const auto &tel = target_->telemetry();
    int accentState = 0; // 0=idle, 1=live-ok, 2=warn/reconnecting, 3=critical/error
    if (tel.state == StreamState::Live) {
        accentState = (tel.healthScore >= 2) ? 1 : (tel.healthScore == 1 ? 2 : 3);
    } else if (tel.state == StreamState::Reconnecting || tel.state == StreamState::Connecting) {
        accentState = 2;
    } else if (tel.state == StreamState::Error) {
        accentState = 3;
    }
    if (cachedPlatformId_ == platId && cachedAccentLive_ == accentState) {
        return;
    }

    const QString borderCol = (accentState == 1) ? QStringLiteral("#22C55E")
                            : (accentState == 2) ? QStringLiteral("#F59E0B")
                            : (accentState == 3) ? QStringLiteral("#EF4444")
                                                 : QStringLiteral("#2A344B");
    setStyleSheet(QStringLiteral(
        "QFrame#StreamCard {"
        "  background-color: #181E2C;"
        "  border: 1px solid %1;"
        "  border-radius: 8px;"
        "}")
                      .arg(borderCol));
    if (cachedPlatformId_ != platId) {
        iconLabel_->setPixmap(createPlatformBadgePixmap(platId, 26));
        cachedPlatformId_ = platId;
    }
    cachedAccentLive_ = accentState;
}

void StreamCardWidget::refreshFromTarget()
{
    if (!target_)
        return;

    const auto &cfg = target_->config();
    const auto &tel = target_->telemetry();
    const auto preset = findPlatformPreset(cfg.platformId);
    const bool live = (tel.state == StreamState::Live);
    const bool keyEmpty = cfg.streamKey.trimmed().isEmpty() && cfg.platformId != QStringLiteral("church_web");

    applyPlatformAccent();
    nameLabel_->setTextFormat(Qt::PlainText);
    nameLabel_->setText(cfg.name);

    QString sub = cfg.humanQualitySummary();
    if (target_->isRunning()) {
        if (target_->usesSharedObsEncoders()) sub = QStringLiteral("Señal compartida");
        sub += target_->startedByObs() ? QStringLiteral(" · OBS") : QStringLiteral(" · Manual");
    } else if (keyEmpty) {
        sub = QStringLiteral("⚠ Falta clave · ") + sub;
    } else if (!preset.keyIsReusable) {
        sub += QStringLiteral(" · 🔑 Sesión");
    } else {
        sub += QStringLiteral(" · ~%1M").arg(QString::number(cfg.estimatedUploadMbps(), 'f', 1));
    }
    if (!target_->isRunning() && cfg.syncWithObs) {
        sub += QStringLiteral(" · 🔗 Auto");
    }
    subtitleLabel_->setText(sub);
    subtitleLabel_->setStyleSheet((!target_->isRunning() && keyEmpty)
                                      ? QStringLiteral("font-size: 10px; font-weight: 700; color: #FBBF24;")
                                      : QStringLiteral("font-size: 10px; color: #94A3B8;"));

    // Semáforo de estado compacto
    QString pillText;
    QString pillBg;
    QString pillFg;
    switch (tel.state) {
    case StreamState::Stopped:
        pillText = QStringLiteral("● Listo");
        pillBg = QStringLiteral("#232B3D");
        pillFg = QStringLiteral("#94A3B8");
        break;
    case StreamState::Connecting:
        pillText = QStringLiteral("● Conect...");
        pillBg = QStringLiteral("#422E0D");
        pillFg = QStringLiteral("#FCD34D");
        break;
    case StreamState::Live:
        pillText = QStringLiteral("● VIVO");
        pillBg = QStringLiteral("#143B28");
        pillFg = QStringLiteral("#4ADE80");
        break;
    case StreamState::Reconnecting:
        pillText = (tel.nextReconnectSec > 0)
                       ? QStringLiteral("● Reint. %1 (%2s)").arg(tel.reconnectAttempt).arg(tel.nextReconnectSec)
                       : QStringLiteral("● Reint. %1").arg(tel.reconnectAttempt);
        pillBg = QStringLiteral("#43240C");
        pillFg = QStringLiteral("#FB923C");
        break;
    case StreamState::Stopping:
        pillText = QStringLiteral("● Cerrando");
        pillBg = QStringLiteral("#2B2638");
        pillFg = QStringLiteral("#CBD5E1");
        break;
    case StreamState::Error:
        pillText = QStringLiteral("● Revisar");
        pillBg = QStringLiteral("#451820");
        pillFg = QStringLiteral("#FCA5A5");
        break;
    }

    statusPill_->setText(pillText);
    const int stKey = static_cast<int>(tel.state);
    if (cachedStateKey_ != stKey) {
        statusPill_->setStyleSheet(QStringLiteral(
            "QLabel { background-color: %1; color: %2; border-radius: 8px; padding: 2px 7px; font-size: 10px; font-weight: 700; }")
                                       .arg(pillBg, pillFg));
        cachedStateKey_ = stKey;
    }

    // Gráfica y métricas compactas (solo visibles EN VIVO para no desperdiciar altura en reposo)
    sparkline_->setVisible(live);
    metricsRowWidget_->setVisible(live);
    sparkline_->setData(
        tel.bitrateHistory,
        tel.healthScore,
        live,
        tel.state == StreamState::Connecting
            ? QStringLiteral("Estableciendo conexión segura con el servidor...")
            : (tel.state == StreamState::Reconnecting
                   ? QStringLiteral("Intentando recuperar la conexión...")
                   : QStringLiteral("Listo para emitir — gráfica en vivo al iniciar")));

    if (live) {
        bitrateLabel_->setText(QStringLiteral("%1 Mbps")
                                   .arg(QString::number(tel.bitrateKbps / 1000.0, 'f', 1)));
        fpsLabel_->setText(QStringLiteral("%1 fps").arg(static_cast<int>(tel.fps + 0.5)));
        uptimeLabel_->setText(formatUptime(tel.uptimeSeconds));

        QString hColor = QStringLiteral("#4ADE80");
        if (tel.healthScore == 2)
            hColor = QStringLiteral("#A3E635");
        else if (tel.healthScore == 1)
            hColor = QStringLiteral("#FBBF24");
        else if (tel.healthScore == 0)
            hColor = QStringLiteral("#F87171");

        healthLabel_->setText(QStringLiteral("%1 (%2%)")
                                  .arg(tel.healthLabel)
                                  .arg(QString::number(tel.droppedPercent, 'f', 1)));
        healthLabel_->setStyleSheet(QStringLiteral("font-size: 10px; font-weight: 700; color: %1;").arg(hColor));
    }

    // Banner de error humano
    const bool showError = (tel.state == StreamState::Error && !tel.lastErrorTitle.isEmpty());
    toggleStreamBtn_->setVisible(!showError);
    errorBanner_->setVisible(showError);
    if (showError) {
        errorTitleLabel_->setText(QStringLiteral("⚠ ") + tel.lastErrorTitle);
        errorDetailLabel_->setText(tel.lastErrorDetail);
    }

    // Botones principales y bloqueo seguro mientras transmite (con opción Forzar corte si queda en Stopping)
    const bool running = target_->isRunning();
    const int runBtnKey = running ? (tel.state == StreamState::Stopping ? 2 : 1) : 0;
    if (running) {
        toggleStreamBtn_->setText(tel.state == StreamState::Stopping ? QStringLiteral("⚡ Forzar")
                                                                     : QStringLiteral("■ Detener"));
        toggleStreamBtn_->setEnabled(true);
        if (cachedRunBtnKey_ != runBtnKey) {
            toggleStreamBtn_->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: %1; color: #FFFFFF; border: none; border-radius: 6px; padding: 3px 7px; font-weight: 700; font-size: 11px; }"
                "QPushButton:hover { background-color: #B91C1C; }")
                                                .arg(tel.state == StreamState::Stopping ? QStringLiteral("#B45309") : QStringLiteral("#DC2626")));
            cachedRunBtnKey_ = runBtnKey;
        }
    } else {
        toggleStreamBtn_->setText(QStringLiteral("▶ Iniciar"));
        toggleStreamBtn_->setEnabled(true);
        if (cachedRunBtnKey_ != runBtnKey) {
            toggleStreamBtn_->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 6px; padding: 3px 7px; font-weight: 700; font-size: 11px; }"
                "QPushButton:hover { background-color: #15803D; }"));
            cachedRunBtnKey_ = runBtnKey;
        }
    }

    quickKeyBtn_->setVisible(!running);
    editBtn_->setVisible(!showError && !running);
    quickKeyBtn_->setEnabled(!running);
    moveUpBtn_->setEnabled(!running && canMoveUp_);
    moveDownBtn_->setEnabled(!running && canMoveDown_);
    editBtn_->setEnabled(!running);
    deleteBtn_->setEnabled(!running);
}

} // namespace iglesia::ui
