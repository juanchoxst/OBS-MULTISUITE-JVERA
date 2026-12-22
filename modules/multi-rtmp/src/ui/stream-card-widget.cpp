#include "ui/stream-card-widget.hpp"
#include "platform-presets.hpp"
#include "ui/theme-styles.hpp"

#include <QHBoxLayout>
#include <QVBoxLayout>

namespace iglesia::ui {

StreamCardWidget::StreamCardWidget(StreamTarget *target, QWidget *parent)
    : QFrame(parent), target_(target)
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

    // 1. Fila superior: Icono plataforma + Nombre + Subtitulo + Semaforo de estado
    auto *topRow = new QHBoxLayout();
    topRow->setSpacing(10);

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
    statusPill_->setMinimumWidth(86);
    topRow->addWidget(statusPill_, 0, Qt::AlignTop);

    root->addLayout(topRow);

    // 2. Grafica en tiempo real
    sparkline_ = new SparklineWidget(this);
    root->addWidget(sparkline_);

    // 3. Metricas en espanol humano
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

    // 4. Banner de diagnostico humano (solo visible en error)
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
    retryBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #DC2626; color: white; border: none; border-radius: 6px; padding: 5px 10px; font-weight: 700; font-size: 11px; }"
        "QPushButton:hover { background-color: #B91C1C; }"));
    fixBtn_ = new QPushButton(QStringLiteral("Revisar configuracion"), errorBanner_);
    fixBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #3F1F27; color: #FECACA; border: 1px solid #991B1B; border-radius: 6px; padding: 5px 10px; font-weight: 600; font-size: 11px; }"
        "QPushButton:hover { background-color: #542632; }"));
    errBtnRow->addWidget(retryBtn_);
    errBtnRow->addWidget(fixBtn_);
    errBtnRow->addStretch(1);
    errLayout->addLayout(errBtnRow);

    errorBanner_->setVisible(false);
    root->addWidget(errorBanner_);

    // 5. Botones de accion claros
    auto *actionRow = new QHBoxLayout();
    actionRow->setSpacing(6);

    toggleStreamBtn_ = new QPushButton(this);
    toggleStreamBtn_->setMinimumHeight(32);
    toggleStreamBtn_->setCursor(Qt::PointingHandCursor);
    actionRow->addWidget(toggleStreamBtn_, 2);

    const QString secStyle = QStringLiteral(
        "QPushButton { background-color: #252C3B; color: #CBD5E1; border: 1px solid #354057; border-radius: 7px; padding: 6px 9px; font-size: 11px; font-weight: 600; }"
        "QPushButton:hover { background-color: #2F384C; color: #FFFFFF; }"
        "QPushButton:disabled { background-color: #1A1F2B; color: #475569; border-color: #252C3B; }");

    editBtn_ = new QPushButton(QStringLiteral("Editar"), this);
    editBtn_->setStyleSheet(secStyle);
    editBtn_->setMinimumHeight(32);
    editBtn_->setCursor(Qt::PointingHandCursor);

    duplicateBtn_ = new QPushButton(QStringLiteral("Duplicar"), this);
    duplicateBtn_->setStyleSheet(secStyle);
    duplicateBtn_->setMinimumHeight(32);
    duplicateBtn_->setCursor(Qt::PointingHandCursor);

    deleteBtn_ = new QPushButton(QStringLiteral("Eliminar"), this);
    deleteBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background-color: #281E24; color: #FCA5A5; border: 1px solid #4C2631; border-radius: 7px; padding: 6px 9px; font-size: 11px; font-weight: 600; }"
        "QPushButton:hover { background-color: #3D222B; color: #FFFFFF; }"
        "QPushButton:disabled { background-color: #1A1F2B; color: #475569; border-color: #252C3B; }"));
    deleteBtn_->setMinimumHeight(32);
    deleteBtn_->setCursor(Qt::PointingHandCursor);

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
    const auto preset = findPlatformPreset(target_->config().platformId);
    const bool isLive = target_->state() == StreamState::Live;
    const QString borderCol = isLive ? QStringLiteral("#22C55E") : QStringLiteral("#2E374B");

    setStyleSheet(QStringLiteral(
        "QFrame#StreamCard {"
        "  background-color: #1D222E;"
        "  border: 1px solid %1;"
        "  border-left: 4px solid %2;"
        "  border-radius: 10px;"
        "}")
                      .arg(borderCol, preset.colorHex));
}

void StreamCardWidget::refreshFromTarget()
{
    if (!target_)
        return;

    const auto &cfg = target_->config();
    const auto &tel = target_->telemetry();

    applyPlatformAccent();
    iconLabel_->setPixmap(createPlatformBadgePixmap(cfg.platformId, 36));
    nameLabel_->setText(cfg.name);

    QString sub = cfg.humanQualitySummary();
    if (cfg.syncWithObs) {
        sub += QStringLiteral("  •  Sync OBS");
    }
    subtitleLabel_->setText(sub);

    // Semaforo de estado
    QString pillText;
    QString pillBg;
    QString pillFg;
    switch (tel.state) {
    case StreamState::Stopped:
        pillText = QStringLiteral("● Listo");
        pillBg = QStringLiteral("#262D3E");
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
    statusPill_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: %1; color: %2; border-radius: 10px; padding: 3px 9px; font-size: 10.5px; font-weight: 700; }")
                                   .arg(pillBg, pillFg));

    // Grafica y metricas
    const bool live = (tel.state == StreamState::Live);
    sparkline_->setData(
        tel.bitrateHistory,
        tel.healthScore,
        live,
        tel.state == StreamState::Connecting
            ? QStringLiteral("Estableciendo conexion segura con el servidor...")
            : (tel.state == StreamState::Reconnecting
                   ? QStringLiteral("Intentando recuperar la conexion...")
                   : QStringLiteral("Listo para emitir — grafica en vivo al iniciar")));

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
        healthLabel_->setText(cfg.streamKey.trimmed().isEmpty()
                                  ? QStringLiteral("Falta clave")
                                  : QStringLiteral("Clave configurada"));
        healthLabel_->setStyleSheet(
            cfg.streamKey.trimmed().isEmpty()
                ? QStringLiteral("font-size: 11px; font-weight: 600; color: #FBBF24;")
                : QStringLiteral("font-size: 11px; color: #64748B;"));
    }

    // Banner de error humano
    const bool showError = (tel.state == StreamState::Error && !tel.lastErrorTitle.isEmpty());
    errorBanner_->setVisible(showError);
    if (showError) {
        errorTitleLabel_->setText(QStringLiteral("⚠ ") + tel.lastErrorTitle);
        errorDetailLabel_->setText(tel.lastErrorDetail);
    }

    // Botones principales y bloqueo seguro mientras transmite
    const bool running = target_->isRunning();
    if (running) {
        toggleStreamBtn_->setText(tel.state == StreamState::Stopping ? QStringLiteral("Deteniendo...")
                                                                     : QStringLiteral("■ Detener"));
        toggleStreamBtn_->setEnabled(tel.state != StreamState::Stopping);
        toggleStreamBtn_->setStyleSheet(QStringLiteral(
            "QPushButton { background-color: #DC2626; color: #FFFFFF; border: none; border-radius: 7px; font-weight: 700; font-size: 12px; }"
            "QPushButton:hover { background-color: #B91C1C; }"
            "QPushButton:disabled { background-color: #4A2429; color: #94A3B8; }"));
    } else {
        toggleStreamBtn_->setText(QStringLiteral("▶ Iniciar canal"));
        toggleStreamBtn_->setEnabled(true);
        toggleStreamBtn_->setStyleSheet(QStringLiteral(
            "QPushButton { background-color: #16A34A; color: #FFFFFF; border: none; border-radius: 7px; font-weight: 700; font-size: 12px; }"
            "QPushButton:hover { background-color: #15803D; }"));
    }

    editBtn_->setEnabled(!running);
    deleteBtn_->setEnabled(!running);
}

} // namespace iglesia::ui
