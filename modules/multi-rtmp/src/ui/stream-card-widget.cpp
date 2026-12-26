#include "ui/stream-card-widget.hpp"
#include "platform-presets.hpp"
#include "ui/theme-styles.hpp"

#include <QHBoxLayout>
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
    root->setContentsMargins(12, 11, 12, 11);
    root->setSpacing(8);

    // 1. Fila superior: Icono plataforma + Nombre + Subtítulo + Semáforo de estado + Reordenar
    auto *topRow = new QHBoxLayout();
    topRow->setSpacing(9);

    iconLabel_ = new QLabel(this);
    iconLabel_->setFixedSize(36, 36);
    topRow->addWidget(iconLabel_, 0, Qt::AlignTop);

    auto *titleCol = new QVBoxLayout();
    titleCol->setSpacing(2);

    nameLabel_ = new QLabel(this);
    nameLabel_->setStyleSheet(QStringLiteral("font-size: 13px; font-weight: 700; color: #F8FAFC;"));
    nameLabel_->setWordWrap(false);
    titleCol->addWidget(nameLabel_);

    subtitleLabel_ = new QLabel(this);
    subtitleLabel_->setStyleSheet(QStringLiteral("font-size: 11px; color: #94A3B8;"));
    titleCol->addWidget(subtitleLabel_);

    topRow->addLayout(titleCol, 1);

    statusPill_ = new QLabel(this);
    statusPill_->setAlignment(Qt::AlignCenter);
    statusPill_->setMinimumWidth(84);
    topRow->addWidget(statusPill_, 0, Qt::AlignTop);

    auto *orderCol = new QVBoxLayout();
    orderCol->setSpacing(2);
    const QString orderStyle = QStringLiteral(
        "QPushButton { background-color: #1F2636; color: #94A3B8; border: 1px solid #2F3A52; border-radius: 4px; font-size: 9px; font-weight: 700; padding: 0; }"
        "QPushButton:hover { background-color: #2B3650; color: #FFFFFF; border-color: #38BDF8; }"
        "QPushButton:disabled { background-color: #151923; color: #3B465E; border-color: #202738; }");

    moveUpBtn_ = new QPushButton(QStringLiteral("▲"), this);
    moveUpBtn_->setFixedSize(19, 17);
    moveUpBtn_->setStyleSheet(orderStyle);
    moveUpBtn_->setCursor(Qt::PointingHandCursor);
    moveUpBtn_->setToolTip(QStringLiteral("Subir canal en la lista"));

    moveDownBtn_ = new QPushButton(QStringLiteral("▼"), this);
    moveDownBtn_->setFixedSize(19, 17);
    moveDownBtn_->setStyleSheet(orderStyle);
    moveDownBtn_->setCursor(Qt::PointingHandCursor);
    moveDownBtn_->setToolTip(QStringLiteral("Bajar canal en la lista"));

    orderCol->addWidget(moveUpBtn_);
    orderCol->addWidget(moveDownBtn_);
    topRow->addLayout(orderCol);

    root->addLayout(topRow);

    // 2. Gráfica en tiempo real
    sparkline_ = new SparklineWidget(this);
    root->addWidget(sparkline_);

    // 3. Métricas en español humano
    auto *metricsRow = new QHBoxLayout();
    metricsRow->setSpacing(8);

    auto makeMetric = [this]() {
        auto *lbl = new QLabel(this);
        lbl->setStyleSheet(QStringLiteral("font-size: 11px; color: #CBD5E1;"));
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
    root->addLayout(metricsRow);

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

    // 5. Botones de acción claros
    auto *actionRow = new QHBoxLayout();
    actionRow->setSpacing(5);

    toggleStreamBtn_ = new QPushButton(this);
    toggleStreamBtn_->setMinimumHeight(32);
    toggleStreamBtn_->setCursor(Qt::PointingHandCursor);
    actionRow->addWidget(toggleStreamBtn_, 2);

    const QString secStyle = QStringLiteral(
        "QPushButton { background-color: #212838; color: #CBD5E1; border: 1px solid #323D54; border-radius: 7px; padding: 6px 8px; font-size: 11px; font-weight: 600; }"
        "QPushButton:hover { background-color: #2B354A; color: #FFFFFF; }"
        "QPushButton:disabled { background-color: #161B26; color: #475569; border-color: #222938; }");

    quickKeyBtn_ = new QPushButton(QStringLiteral("🔑 Clave"), this);
    quickKeyBtn_->setStyleSheet(secStyle);
    quickKeyBtn_->setMinimumHeight(32);
    quickKeyBtn_->setCursor(Qt::PointingHandCursor);
    quickKeyBtn_->setToolTip(QStringLiteral("Pegar o actualizar rápidamente la clave de transmisión (ideal para Instagram/TikTok)"));

    editBtn_ = new QPushButton(QStringLiteral("Editar"), this);
    editBtn_->setStyleSheet(secStyle);
    editBtn_->setMinimumHeight(32);
    editBtn_->setCursor(Qt::PointingHandCursor);

    duplicateBtn_ = new QPushButton(QStringLiteral("⎘"), this);
    duplicateBtn_->setStyleSheet(secStyle);
    duplicateBtn_->setMinimumHeight(32);
    duplicateBtn_->setFixedWidth(30);
    duplicateBtn_->setCursor(Qt::PointingHandCursor);
    duplicateBtn_->setToolTip(QStringLiteral("Duplicar canal"));

    deleteBtn_ = new QPushButton(QStringLiteral("✕"), this);
    deleteBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #281E24; color: #FCA5A5; border: 1px solid #4C2631; border-radius: 7px; padding: 6px 8px; font-size: 11px; font-weight: 700; }"
        "QPushButton:hover { background-color: #3D222B; color: #FFFFFF; }"
        "QPushButton:disabled { background-color: #161B26; color: #475569; border-color: #222938; }"));
    deleteBtn_->setMinimumHeight(32);
    deleteBtn_->setFixedWidth(30);
    deleteBtn_->setCursor(Qt::PointingHandCursor);
    deleteBtn_->setToolTip(QStringLiteral("Eliminar canal"));

    actionRow->addWidget(quickKeyBtn_);
    actionRow->addWidget(editBtn_);
    actionRow->addWidget(duplicateBtn_);
    actionRow->addWidget(deleteBtn_);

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
    connect(moveUpBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit moveUpRequested(target_->config().id);
    });
    connect(moveDownBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit moveDownRequested(target_->config().id);
    });
    connect(editBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit editRequested(target_->config().id);
    });
    connect(duplicateBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit duplicateRequested(target_->config().id);
    });
    connect(deleteBtn_, &QPushButton::clicked, this, [this]() {
        if (target_)
            emit deleteRequested(target_->config().id);
    });
}

void StreamCardWidget::applyPlatformAccent()
{
    if (!target_)
        return;
    const QString platId = target_->config().platformId;
    const int isLiveInt = (target_->state() == StreamState::Live) ? 1 : 0;
    if (cachedPlatformId_ == platId && cachedAccentLive_ == isLiveInt) {
        return;
    }
    const auto preset = findPlatformPreset(platId);
    const QString borderCol = isLiveInt ? QStringLiteral("#22C55E") : QStringLiteral("#2A344B");
    setStyleSheet(QStringLiteral(
        "QFrame#StreamCard {"
        "  background-color: #181E2C;"
        "  border: 1px solid %1;"
        "  border-left: 4px solid %2;"
        "  border-radius: 10px;"
        "}")
                      .arg(borderCol, preset.colorHex));
    if (cachedPlatformId_ != platId) {
        iconLabel_->setPixmap(createPlatformBadgePixmap(platId, 36));
        cachedPlatformId_ = platId;
    }
    cachedAccentLive_ = isLiveInt;
}

void StreamCardWidget::refreshFromTarget()
{
    if (!target_)
        return;

    const auto &cfg = target_->config();
    const auto &tel = target_->telemetry();
    const auto preset = findPlatformPreset(cfg.platformId);

    applyPlatformAccent();
    nameLabel_->setTextFormat(Qt::PlainText);
    nameLabel_->setText(cfg.name);

    QString sub = cfg.humanQualitySummary();
    if (cfg.syncWithObs) {
        sub += QStringLiteral("  •  Sync OBS");
    }
    subtitleLabel_->setText(sub);

    // Semáforo de estado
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
        pillText = QStringLiteral("● Conectando");
        pillBg = QStringLiteral("#422E0D");
        pillFg = QStringLiteral("#FCD34D");
        break;
    case StreamState::Live:
        pillText = QStringLiteral("● EN VIVO");
        pillBg = QStringLiteral("#143B28");
        pillFg = QStringLiteral("#4ADE80");
        break;
    case StreamState::Reconnecting:
        pillText = QStringLiteral("● Reconectando (%1)").arg(tel.reconnectAttempt);
        pillBg = QStringLiteral("#43240C");
        pillFg = QStringLiteral("#FB923C");
        break;
    case StreamState::Stopping:
        pillText = QStringLiteral("● Deteniendo");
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
            "QLabel { background-color: %1; color: %2; border-radius: 10px; padding: 3px 9px; font-size: 10.5px; font-weight: 700; }")
                                       .arg(pillBg, pillFg));
        cachedStateKey_ = stKey;
    }

    // Gráfica y métricas
    const bool live = (tel.state == StreamState::Live);
    sparkline_->setData(
        tel.bitrateHistory,
        tel.healthScore,
        live,
        tel.state == StreamState::Connecting
            ? QStringLiteral("Estableciendo conexión segura con el servidor...")
            : (tel.state == StreamState::Reconnecting
                   ? QStringLiteral("Intentando recuperar la conexión...")
                   : QStringLiteral("Listo para emitir — gráfica en vivo al iniciar")));

    const bool keyEmpty = cfg.streamKey.trimmed().isEmpty() && cfg.platformId != QStringLiteral("church_web");

    if (live) {
        bitrateLabel_->setText(QStringLiteral("Subida: %1 Mbps")
                                   .arg(QString::number(tel.bitrateKbps / 1000.0, 'f', 1)));
        fpsLabel_->setText(QStringLiteral("%1 fps").arg(static_cast<int>(tel.fps + 0.5)));
        uptimeLabel_->setText(QStringLiteral("Tiempo: %1").arg(formatUptime(tel.uptimeSeconds)));

        QString hColor = QStringLiteral("#4ADE80");
        if (tel.healthScore == 2)
            hColor = QStringLiteral("#A3E635");
        else if (tel.healthScore == 1)
            hColor = QStringLiteral("#FBBF24");
        else if (tel.healthScore == 0)
            hColor = QStringLiteral("#F87171");

        healthLabel_->setText(QStringLiteral("%1 (%2% perd.)")
                                  .arg(tel.healthLabel)
                                  .arg(QString::number(tel.droppedPercent, 'f', 1)));
        healthLabel_->setStyleSheet(QStringLiteral("font-size: 11px; font-weight: 700; color: %1;").arg(hColor));
    } else {
        bitrateLabel_->setText(QStringLiteral("Subida est.: ~%1 Mbps")
                                   .arg(QString::number(cfg.estimatedUploadMbps(), 'f', 1)));
        fpsLabel_->setText(QString());
        uptimeLabel_->setText(QString());
        if (keyEmpty) {
            healthLabel_->setText(QStringLiteral("⚠ Falta clave"));
            healthLabel_->setStyleSheet(QStringLiteral("font-size: 11px; font-weight: 700; color: #FBBF24;"));
        } else if (!preset.keyIsReusable) {
            healthLabel_->setText(QStringLiteral("🔑 Clave por sesión"));
            healthLabel_->setStyleSheet(QStringLiteral("font-size: 11px; font-weight: 600; color: #F59E0B;"));
        } else {
            healthLabel_->setText(QStringLiteral("✓ Clave lista"));
            healthLabel_->setStyleSheet(QStringLiteral("font-size: 11px; color: #64748B;"));
        }
    }

    // Banner de error humano
    const bool showError = (tel.state == StreamState::Error && !tel.lastErrorTitle.isEmpty());
    errorBanner_->setVisible(showError);
    if (showError) {
        errorTitleLabel_->setText(QStringLiteral("⚠ ") + tel.lastErrorTitle);
        errorDetailLabel_->setText(tel.lastErrorDetail);
    }

    // Botones principales y bloqueo seguro mientras transmite (con opción Forzar corte si queda en Stopping)
    const bool running = target_->isRunning();
    const int runBtnKey = running ? (tel.state == StreamState::Stopping ? 2 : 1) : 0;
    if (running) {
        toggleStreamBtn_->setText(tel.state == StreamState::Stopping ? QStringLiteral("⚡ Forzar corte")
                                                                     : QStringLiteral("■ Detener"));
        toggleStreamBtn_->setEnabled(true);
        if (cachedRunBtnKey_ != runBtnKey) {
            toggleStreamBtn_->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: %1; color: #FFFFFF; border: none; border-radius: 7px; font-weight: 700; font-size: 12px; }"
                "QPushButton:hover { background-color: #B91C1C; }")
                                                .arg(tel.state == StreamState::Stopping ? QStringLiteral("#B45309") : QStringLiteral("#DC2626")));
            cachedRunBtnKey_ = runBtnKey;
        }
    } else {
        toggleStreamBtn_->setText(QStringLiteral("▶ Iniciar canal"));
        toggleStreamBtn_->setEnabled(true);
        if (cachedRunBtnKey_ != runBtnKey) {
            toggleStreamBtn_->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 7px; font-weight: 700; font-size: 12px; }"
                "QPushButton:hover { background-color: #15803D; }"));
            cachedRunBtnKey_ = runBtnKey;
        }
    }

    // Resaltar botón 🔑 Clave en plataformas de clave por sesión (Instagram/TikTok) o cuando falta clave
    const int quickBtnKey = (!running && (keyEmpty || !preset.keyIsReusable)) ? 1 : 0;
    if (cachedQuickBtnKey_ != quickBtnKey) {
        if (quickBtnKey == 1) {
            quickKeyBtn_->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: #3A2910; color: #FDE68A; border: 1px solid #D97706; border-radius: 7px; padding: 6px 8px; font-size: 11px; font-weight: 700; }"
                "QPushButton:hover { background-color: #B45309; color: #FFFFFF; border-color: #F59E0B; }"));
        } else {
            quickKeyBtn_->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: #212838; color: #CBD5E1; border: 1px solid #323D54; border-radius: 7px; padding: 6px 8px; font-size: 11px; font-weight: 600; }"
                "QPushButton:hover { background-color: #2B354A; color: #FFFFFF; }"
                "QPushButton:disabled { background-color: #161B26; color: #475569; border-color: #222938; }"));
        }
        cachedQuickBtnKey_ = quickBtnKey;
    }

    quickKeyBtn_->setEnabled(!running);
    moveUpBtn_->setEnabled(!running && canMoveUp_);
    moveDownBtn_->setEnabled(!running && canMoveDown_);
    editBtn_->setEnabled(!running);
    deleteBtn_->setEnabled(!running);
}

} // namespace iglesia::ui
