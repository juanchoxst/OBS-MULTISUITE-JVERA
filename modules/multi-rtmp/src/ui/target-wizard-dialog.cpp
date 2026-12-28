#include "ui/target-wizard-dialog.hpp"
#include "platform-presets.hpp"
#include "stream-target.hpp"
#include "ui/theme-styles.hpp"

#include <QClipboard>
#include <QGridLayout>
#include <QGuiApplication>
#include <QHBoxLayout>
#include <QMessageBox>
#include <QScrollArea>
#include <QSize>
#include <QSignalBlocker>
#include <QUrl>
#include <QVBoxLayout>

namespace iglesia::ui {

namespace {

QString platformCardStyle(const QString &accentHex)
{
    return QStringLiteral(
        "QPushButton {"
        "  background-color: #1C212F;"
        "  border: 2px solid #2B3448;"
        "  border-radius: 11px;"
        "  text-align: left;"
        "  padding: 10px;"
        "  color: #F1F5F9;"
        "}"
        "QPushButton:hover {"
        "  background-color: #232A3C;"
        "  border-color: #475569;"
        "}"
        "QPushButton:checked {"
        "  background-color: #20293D;"
        "  border: 2px solid %1;"
        "}")
        .arg(accentHex);
}

QString qualityCardStyle()
{
    return QStringLiteral(
        "QPushButton {"
        "  background-color: #1C212F;"
        "  border: 2px solid #2B3448;"
        "  border-radius: 10px;"
        "  text-align: left;"
        "  padding: 12px 14px;"
        "  color: #F1F5F9;"
        "}"
        "QPushButton:hover {"
        "  background-color: #232A3C;"
        "  border-color: #475569;"
        "}"
        "QPushButton:checked {"
        "  background-color: #17253B;"
        "  border: 2px solid #3B82F6;"
        "}");
}

} // namespace

TargetWizardDialog::TargetWizardDialog(const StreamTargetConfig *existing, QWidget *parent)
    : QDialog(parent), isEditing_(existing != nullptr)
{
    setObjectName(QStringLiteral("TargetWizardDialog"));
    setWindowTitle(isEditing_ ? QStringLiteral("JVERA Multi-RTMP • Editar canal de transmisión")
                              : QStringLiteral("JVERA Multi-RTMP • Agregar canal de transmisión"));
    setMinimumSize(620, 580);
    resize(655, 640);
    setStyleSheet(wizardStyleSheet());

    if (existing) {
        workingConfig_ = *existing;
    } else {
        workingConfig_ = StreamTargetConfig::createDefault(QStringLiteral("youtube"));
    }

    buildUi();
    populateFromConfig(workingConfig_);
    goToStep(isEditing_ ? 1 : 0);
}

void TargetWizardDialog::buildUi()
{
    auto *root = new QVBoxLayout(this);
    root->setContentsMargins(18, 16, 18, 16);
    root->setSpacing(12);

    // Barra visual de marca + 3 pasos
    auto *brandRow = new QHBoxLayout();
    brandRow->setSpacing(9);
    auto *brandIcon = new QLabel(this);
    brandIcon->setPixmap(loadJveraBrandPixmap(26));
    brandIcon->setFixedSize(26, 26);
    auto *brandLbl = new QLabel(
        QStringLiteral("<b>JVERA OBS MultiSuite</b> <span style='color:#64748B;'>• Asistente Multi-RTMP</span>"),
        this);
    brandLbl->setStyleSheet(QStringLiteral("font-size: 12px; color: #E2E8F0;"));
    brandRow->addWidget(brandIcon);
    brandRow->addWidget(brandLbl, 1);
    root->addLayout(brandRow);

    auto *stepBar = new QFrame(this);
    stepBar->setObjectName(QStringLiteral("StepBar"));
    auto *stepLayout = new QHBoxLayout(stepBar);
    stepLayout->setContentsMargins(8, 6, 8, 6);
    stepLayout->setSpacing(8);

    const QString stepNames[3] = {
        QStringLiteral("1. Plataforma"),
        QStringLiteral("2. Conexión"),
        QStringLiteral("3. Calidad")
    };
    for (int i = 0; i < 3; ++i) {
        stepBtn_[i] = new QPushButton(stepNames[i], stepBar);
        stepBtn_[i]->setCursor(Qt::PointingHandCursor);
        stepBtn_[i]->setMinimumHeight(30);
        connect(stepBtn_[i], &QPushButton::clicked, this, [this, i]() {
            if (i <= currentStep_ || isEditing_ || validateStep(currentStep_)) {
                goToStep(i);
            }
        });
        stepLayout->addWidget(stepBtn_[i], 1);
    }
    root->addWidget(stepBar);

    // Encabezado del paso actual
    headingLabel_ = new QLabel(this);
    headingLabel_->setObjectName(QStringLiteral("WizardHeading"));
    root->addWidget(headingLabel_);

    subheadingLabel_ = new QLabel(this);
    subheadingLabel_->setObjectName(QStringLiteral("WizardSubheading"));
    subheadingLabel_->setWordWrap(true);
    root->addWidget(subheadingLabel_);

    // Contenedor de pasos
    stack_ = new QStackedWidget(this);
    stack_->addWidget(buildStep1Platform());
    stack_->addWidget(buildStep2Connection());
    stack_->addWidget(buildStep3Quality());
    root->addWidget(stack_, 1);

    // Mensaje de validacion claro
    inlineErrorLabel_ = new QLabel(this);
    inlineErrorLabel_->setStyleSheet(QStringLiteral(
        "QLabel { background-color: #3B1820; color: #FECACA; border: 1px solid #991B1B; "
        "border-radius: 7px; padding: 7px 10px; font-weight: 600; font-size: 11.5px; }"));
    inlineErrorLabel_->setWordWrap(true);
    inlineErrorLabel_->setVisible(false);
    root->addWidget(inlineErrorLabel_);

    // Pie con navegacion
    auto *footer = new QHBoxLayout();
    footer->setSpacing(8);

    auto *cancelBtn = new QPushButton(QStringLiteral("Cancelar"), this);
    cancelBtn->setObjectName(QStringLiteral("WizardSecondaryBtn"));
    connect(cancelBtn, &QPushButton::clicked, this, &QDialog::reject);
    footer->addWidget(cancelBtn);

    footer->addStretch(1);

    backBtn_ = new QPushButton(QStringLiteral("← Anterior"), this);
    backBtn_->setObjectName(QStringLiteral("WizardSecondaryBtn"));
    connect(backBtn_, &QPushButton::clicked, this, [this]() { goToStep(currentStep_ - 1); });
    footer->addWidget(backBtn_);

    nextBtn_ = new QPushButton(QStringLiteral("Continuar →"), this);
    nextBtn_->setObjectName(QStringLiteral("WizardPrimaryBtn"));
    connect(nextBtn_, &QPushButton::clicked, this, [this]() {
        if (validateStep(currentStep_)) {
            goToStep(currentStep_ + 1);
        }
    });
    footer->addWidget(nextBtn_);

    saveBtn_ = new QPushButton(isEditing_ ? QStringLiteral("✓ Guardar cambios")
                                          : QStringLiteral("✓ Guardar canal"),
                               this);
    saveBtn_->setObjectName(QStringLiteral("WizardSuccessBtn"));
    connect(saveBtn_, &QPushButton::clicked, this, [this]() {
        if (validateStep(1) && validateStep(2)) {
            accept();
        }
    });
    footer->addWidget(saveBtn_);

    root->addLayout(footer);
}

QWidget *TargetWizardDialog::buildStep1Platform()
{
    auto *page = new QWidget(this);
    auto *layout = new QVBoxLayout(page);
    layout->setContentsMargins(0, 4, 0, 0);
    layout->setSpacing(10);

    auto *scroll = new QScrollArea(page);
    scroll->setWidgetResizable(true);
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setStyleSheet(QStringLiteral("QScrollArea { background: transparent; }"));

    auto *gridHost = new QWidget();
    gridHost->setStyleSheet(QStringLiteral("background: transparent;"));
    auto *grid = new QGridLayout(gridHost);
    grid->setContentsMargins(0, 0, 4, 0);
    grid->setSpacing(9);

    platformGroup_ = new QButtonGroup(this);
    platformGroup_->setExclusive(true);

    auto presets = getPlatformPresets();
    for (int i = 0; i < presets.size(); ++i) {
        if (presets[i].id == QStringLiteral("church_web")) {
            presets.move(i, 0);
            break;
        }
    }
    for (int i = 0; i < presets.size(); ++i) {
        const auto &p = presets[i];
        auto *card = new QPushButton(gridHost);
        card->setCheckable(true);
        card->setCursor(Qt::PointingHandCursor);
        card->setMinimumHeight(80);
        card->setProperty("platformId", p.id);
        card->setStyleSheet(platformCardStyle(p.colorHex));

        auto *cardLayout = new QHBoxLayout(card);
        cardLayout->setContentsMargins(10, 8, 10, 8);
        cardLayout->setSpacing(10);

        auto *icon = new QLabel(card);
        icon->setPixmap(createPlatformBadgePixmap(p.id, 38));
        icon->setFixedSize(38, 38);
        icon->setAttribute(Qt::WA_TransparentForMouseEvents);
        cardLayout->addWidget(icon);

        auto *textCol = new QVBoxLayout();
        textCol->setSpacing(2);
        auto *title = new QLabel(p.name, card);
        title->setStyleSheet(QStringLiteral("font-size: 12.5px; font-weight: 700; color: #FFFFFF; background: transparent;"));
        title->setAttribute(Qt::WA_TransparentForMouseEvents);
        auto *sub = new QLabel(p.subtitle, card);
        sub->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #94A3B8; background: transparent;"));
        sub->setWordWrap(true);
        sub->setAttribute(Qt::WA_TransparentForMouseEvents);
        textCol->addWidget(title);
        textCol->addWidget(sub);
        cardLayout->addLayout(textCol, 1);

        platformGroup_->addButton(card, i);
        platformCards_.append(card);
        grid->addWidget(card, i / 2, i % 2);

        connect(card, &QPushButton::clicked, this, [this, id = p.id]() {
            if (id == workingConfig_.platformId) return;
            keyEdit_->clear();
            authUserEdit_->clear();
            authPassEdit_->clear();
            useAuthCheck_->setChecked(false);
            applySelectedPlatform(id, true);
        });
    }

    scroll->setWidget(gridHost);
    layout->addWidget(scroll, 1);

    auto *tipBox = new QFrame(page);
    tipBox->setObjectName(QStringLiteral("TipBox"));
    auto *tipLayout = new QVBoxLayout(tipBox);
    tipLayout->setContentsMargins(12, 9, 12, 9);
    tipLayout->setSpacing(4);

    platformSpecsLabel_ = new QLabel(tipBox);
    platformSpecsLabel_->setStyleSheet(QStringLiteral("font-size: 11px; font-weight: 700; color: #93C5FD;"));
    platformSpecsLabel_->setWordWrap(true);
    tipLayout->addWidget(platformSpecsLabel_);

    platformTipLabel_ = new QLabel(tipBox);
    platformTipLabel_->setStyleSheet(QStringLiteral("font-size: 11.5px; color: #CBD5E1;"));
    platformTipLabel_->setWordWrap(true);
    tipLayout->addWidget(platformTipLabel_);
    layout->addWidget(tipBox);

    return page;
}

QWidget *TargetWizardDialog::buildStep2Connection()
{
    auto *scroll = new QScrollArea(this);
    scroll->setWidgetResizable(true);
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setStyleSheet(QStringLiteral("QScrollArea { background: transparent; }"));

    auto *page = new QWidget();
    page->setStyleSheet(QStringLiteral("background: transparent;"));
    auto *layout = new QVBoxLayout(page);
    layout->setContentsMargins(0, 4, 4, 4);
    layout->setSpacing(10);

    // Chip de plataforma elegida
    auto *platHeader = new QHBoxLayout();
    connPlatformIcon_ = new QLabel(page);
    connPlatformIcon_->setFixedSize(32, 32);
    connPlatformTitle_ = new QLabel(page);
    connPlatformTitle_->setStyleSheet(QStringLiteral("font-size: 13px; font-weight: 700; color: #FFFFFF;"));
    platHeader->addWidget(connPlatformIcon_);
    platHeader->addWidget(connPlatformTitle_, 1);
    layout->addLayout(platHeader);

    // Nombre amigable
    auto *nameLbl = new QLabel(QStringLiteral("Nombre del canal (como lo verán los voluntarios)"), page);
    nameLbl->setStyleSheet(QStringLiteral("font-weight: 600; color: #E2E8F0;"));
    layout->addWidget(nameLbl);

    nameEdit_ = new QLineEdit(page);
    nameEdit_->setPlaceholderText(QStringLiteral("Ej: YouTube — Iglesia Central"));
    connect(nameEdit_, &QLineEdit::textChanged, this, [this]() {
        clearInlineError();
        updateSummaryBox();
    });
    layout->addWidget(nameEdit_);

    // Clave de transmisión + Mostrar + Pegar
    auto *keyLbl = new QLabel(QStringLiteral("Clave de transmisión (Stream Key)"), page);
    keyLbl->setStyleSheet(QStringLiteral("font-weight: 600; color: #E2E8F0;"));
    layout->addWidget(keyLbl);

    auto *keyRow = new QHBoxLayout();
    keyRow->setSpacing(6);
    keyEdit_ = new QLineEdit(page);
    keyEdit_->setEchoMode(QLineEdit::Password);
    keyEdit_->setPlaceholderText(QStringLiteral("Pega aquí tu clave de transmisión..."));
    connect(keyEdit_, &QLineEdit::textChanged, this, &TargetWizardDialog::clearInlineError);
    keyRow->addWidget(keyEdit_, 1);

    toggleKeyVisBtn_ = new QPushButton(QStringLiteral("Mostrar"), page);
    toggleKeyVisBtn_->setObjectName(QStringLiteral("WizardSecondaryBtn"));
    toggleKeyVisBtn_->setCheckable(true);
    connect(toggleKeyVisBtn_, &QPushButton::toggled, this, [this](bool visible) {
        keyEdit_->setEchoMode(visible ? QLineEdit::Normal : QLineEdit::Password);
        toggleKeyVisBtn_->setText(visible ? QStringLiteral("Ocultar") : QStringLiteral("Mostrar"));
    });
    keyRow->addWidget(toggleKeyVisBtn_);

    auto *pasteBtn = new QPushButton(QStringLiteral("Pegar"), page);
    pasteBtn->setObjectName(QStringLiteral("WizardSecondaryBtn"));
    connect(pasteBtn, &QPushButton::clicked, this, [this]() {
        if (auto *cb = QGuiApplication::clipboard()) {
            const QString txt = cb->text().trimmed();
            if (!txt.isEmpty()) {
                keyEdit_->setText(txt);
            }
        }
    });
    keyRow->addWidget(pasteBtn);
    layout->addLayout(keyRow);

    // Caja de ayuda paso a paso
    auto *helpBox = new QFrame(page);
    helpBox->setObjectName(QStringLiteral("HelpBox"));
    auto *helpLayout = new QVBoxLayout(helpBox);
    helpLayout->setContentsMargins(12, 9, 12, 9);
    helpLayout->setSpacing(4);
    helpTitleLabel_ = new QLabel(helpBox);
    helpTitleLabel_->setStyleSheet(QStringLiteral("font-size: 11.5px; font-weight: 700; color: #93C5FD;"));
    helpBodyLabel_ = new QLabel(helpBox);
    helpBodyLabel_->setStyleSheet(QStringLiteral("font-size: 11px; color: #DBEAFE;"));
    helpBodyLabel_->setWordWrap(true);
    helpLayout->addWidget(helpTitleLabel_);
    helpLayout->addWidget(helpBodyLabel_);
    layout->addWidget(helpBox);

    // Opciones de servidor RTMP (abierto en personalizado/TikTok/Kick, plegado en YouTube/Facebook)
    advancedServerToggleBtn_ = new QPushButton(QStringLiteral("▸ Opciones de servidor RTMP y contraseña (avanzado)"), page);
    advancedServerToggleBtn_->setCheckable(true);
    advancedServerToggleBtn_->setCursor(Qt::PointingHandCursor);
    advancedServerToggleBtn_->setStyleSheet(QStringLiteral(
        "QPushButton { background: transparent; border: none; color: #94A3B8; text-align: left; font-weight: 600; padding: 3px 0; }"
        "QPushButton:hover { color: #E2E8F0; }"));
    layout->addWidget(advancedServerToggleBtn_);

    advancedServerBox_ = new QFrame(page);
    advancedServerBox_->setObjectName(QStringLiteral("TipBox"));
    auto *advLayout = new QVBoxLayout(advancedServerBox_);
    advLayout->setContentsMargins(12, 10, 12, 10);
    advLayout->setSpacing(7);

    auto *srvLbl = new QLabel(QStringLiteral("Dirección del servidor (URL RTMP / RTMPS)"), advancedServerBox_);
    srvLbl->setStyleSheet(QStringLiteral("font-weight: 600; color: #CBD5E1;"));
    advLayout->addWidget(srvLbl);

    serverUrlEdit_ = new QLineEdit(advancedServerBox_);
    serverUrlEdit_->setPlaceholderText(QStringLiteral("rtmp://... o rtmps://..."));
    connect(serverUrlEdit_, &QLineEdit::textChanged, this, &TargetWizardDialog::clearInlineError);
    advLayout->addWidget(serverUrlEdit_);

    useAuthCheck_ = new QCheckBox(QStringLiteral("Este servidor requiere usuario y contraseña"), advancedServerBox_);
    useAuthCheck_->setStyleSheet(QStringLiteral("color: #CBD5E1;"));
    advLayout->addWidget(useAuthCheck_);

    auto *authRow = new QHBoxLayout();
    authUserEdit_ = new QLineEdit(advancedServerBox_);
    authUserEdit_->setPlaceholderText(QStringLiteral("Usuario"));
    authPassEdit_ = new QLineEdit(advancedServerBox_);
    authPassEdit_->setPlaceholderText(QStringLiteral("Contraseña"));
    authPassEdit_->setEchoMode(QLineEdit::Password);
    authRow->addWidget(authUserEdit_);
    authRow->addWidget(authPassEdit_);
    advLayout->addLayout(authRow);

    auto updateAuthFields = [this](bool enabled) {
        authUserEdit_->setVisible(enabled);
        authPassEdit_->setVisible(enabled);
    };
    connect(useAuthCheck_, &QCheckBox::toggled, this, updateAuthFields);
    updateAuthFields(false);

    layout->addWidget(advancedServerBox_);

    connect(advancedServerToggleBtn_, &QPushButton::toggled, this, [this](bool open) {
        advancedServerBox_->setVisible(open);
        advancedServerToggleBtn_->setText(
            open ? QStringLiteral("▾ Opciones de servidor RTMP y contraseña")
                 : QStringLiteral("▸ Opciones de servidor RTMP y contraseña (ya configurado automáticamente)"));
    });

    // Comportamiento automático
    syncObsCheck_ = new QCheckBox(
        QStringLiteral("Permitir inicio y parada con OBS si la sincronización del panel está activa"),
        page);
    syncObsCheck_->setStyleSheet(QStringLiteral("color: #E2E8F0; font-weight: 600;"));
    connect(syncObsCheck_, &QCheckBox::toggled, this, &TargetWizardDialog::updateSummaryBox);
    layout->addWidget(syncObsCheck_);

    autoReconnectCheck_ = new QCheckBox(
        QStringLiteral("Reconectar automáticamente si hay un microcorte de internet (Recomendado)"),
        page);
    autoReconnectCheck_->setStyleSheet(QStringLiteral("color: #CBD5E1;"));
    layout->addWidget(autoReconnectCheck_);

    layout->addStretch(1);
    scroll->setWidget(page);
    return scroll;
}

QWidget *TargetWizardDialog::buildStep3Quality()
{
    auto *scroll = new QScrollArea(this);
    scroll->setWidgetResizable(true);
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setStyleSheet(QStringLiteral("QScrollArea { background: transparent; }"));

    auto *page = new QWidget();
    page->setStyleSheet(QStringLiteral("background: transparent;"));
    auto *layout = new QVBoxLayout(page);
    layout->setContentsMargins(0, 4, 4, 4);
    layout->setSpacing(10);

    layout->addWidget(new QLabel(QStringLiteral("Orientación de este destino"), page));
    orientation_ = new QComboBox(page);
    orientation_->addItem(QStringLiteral("Horizontal · Programa completo de OBS"));
    orientation_->addItem(QStringLiteral("Vertical 9:16 · Encuadre compartido"));
    orientation_->setCurrentIndex(-1);
    layout->addWidget(orientation_);

    qualityGroup_ = new QButtonGroup(this);
    qualityGroup_->setExclusive(true);

    struct QOption {
        QString title;
        QString desc;
    };
    const QOption options[3] = {
        {
            QStringLiteral("Automático · Resolución de salida de OBS"),
            QStringLiteral("Iniciar canal usa codificación propia. Si OBS inicia este canal automáticamente, comparte sus codificadores.")
        },
        {
            QStringLiteral("📶 Independiente — Ahorro / Facebook (720p • 3.0 Mbps)"),
            QStringLiteral("Ideal para Facebook Live o conexiones con subida moderada. "
                           "Funciona incluso sin pulsar el botón 'Iniciar transmisión' principal de OBS.")
        },
        {
            QStringLiteral("Personalizada · Resolución, audio y codificador"),
            QStringLiteral("En vertical todos los destinos comparten el recorte del programa completo. Ajusta el marco en Multi-RTMP o en Monitor Wi-Fi.")
        }
    };

    for (int i = 0; i < 3; ++i) {
        auto *card = new QPushButton(page);
        card->setCheckable(true);
        card->setCursor(Qt::PointingHandCursor);
        card->setStyleSheet(qualityCardStyle());

        auto *cl = new QVBoxLayout(card);
        cl->setContentsMargins(6, 4, 6, 4);
        cl->setSpacing(3);
        auto *t = new QLabel(options[i].title, card);
        t->setStyleSheet(QStringLiteral("font-size: 12.5px; font-weight: 700; color: #FFFFFF; background: transparent;"));
        t->setAttribute(Qt::WA_TransparentForMouseEvents);
        auto *d = new QLabel(options[i].desc, card);
        d->setStyleSheet(QStringLiteral("font-size: 11px; color: #94A3B8; background: transparent;"));
        d->setWordWrap(true);
        d->setAttribute(Qt::WA_TransparentForMouseEvents);
        cl->addWidget(t);
        cl->addWidget(d);

        qualityGroup_->addButton(card, i);
        qualityCard_[i] = card;
        layout->addWidget(card);

        connect(card, &QPushButton::clicked, this, [this, i]() { selectQualityOption(i); });
    }

    // Panel de ajustes personalizados (solo visible si elige opcion 3)
    customQualityBox_ = new QFrame(page);
    customQualityBox_->setObjectName(QStringLiteral("TipBox"));
    auto *custLayout = new QGridLayout(customQualityBox_);
    custLayout->setContentsMargins(12, 10, 12, 10);
    custLayout->setSpacing(8);

    custLayout->addWidget(new QLabel(QStringLiteral("Resolución:"), customQualityBox_), 0, 0);
    resolutionCombo_ = new QComboBox(customQualityBox_);
    connect(orientation_, &QComboBox::currentIndexChanged, this, [this](int index) {
        const bool vertical = index == 1;
        const QSize previous = resolutionCombo_->currentData().toSize();
        const bool hd = previous == QSize(1280, 720) || previous == QSize(720, 1280) || qualityCard_[1]->isChecked();
        {
            QSignalBlocker block(resolutionCombo_);
            resolutionCombo_->clear();
            if (vertical) {
                resolutionCombo_->addItem(QStringLiteral("1080 × 1920 · Full HD"), QSize(1080, 1920));
                resolutionCombo_->addItem(QStringLiteral("720 × 1280 · Ahorro"), QSize(720, 1280));
            } else {
                resolutionCombo_->addItem(QStringLiteral("1920 × 1080 · Full HD"), QSize(1920, 1080));
                resolutionCombo_->addItem(QStringLiteral("1280 × 720 · Ahorro"), QSize(1280, 720));
                resolutionCombo_->addItem(QStringLiteral("Resolución de OBS"), QSize(0, 0));
            }
            resolutionCombo_->setCurrentIndex(hd ? 1 : 0);
        }
        qualityCard_[0]->setVisible(!vertical);
        qualityCard_[1]->setVisible(!vertical);
        selectQualityOption(vertical ? 2 : 0);
    });
    connect(resolutionCombo_, QOverload<int>::of(&QComboBox::currentIndexChanged),
            this, &TargetWizardDialog::updateSummaryBox);
    custLayout->addWidget(resolutionCombo_, 0, 1);

    custLayout->addWidget(new QLabel(QStringLiteral("Calidad de video:"), customQualityBox_), 1, 0);
    auto *sliderRow = new QHBoxLayout();
    bitrateSlider_ = new QSlider(Qt::Horizontal, customQualityBox_);
    bitrateSlider_->setRange(500, 25000);
    bitrateSlider_->setSingleStep(250);
    bitrateSlider_->setPageStep(500);
    bitrateSlider_->setValue(4500);
    bitrateValueLabel_ = new QLabel(QStringLiteral("4.5 Mbps"), customQualityBox_);
    bitrateValueLabel_->setMinimumWidth(68);
    bitrateValueLabel_->setStyleSheet(QStringLiteral("font-weight: 700; color: #38BDF8;"));
    connect(bitrateSlider_, &QSlider::valueChanged, this, [this](int val) {
        bitrateValueLabel_->setText(QStringLiteral("%1 Mbps").arg(QString::number(val / 1000.0, 'f', 1)));
        updateSummaryBox();
    });
    sliderRow->addWidget(bitrateSlider_, 1);
    sliderRow->addWidget(bitrateValueLabel_);
    custLayout->addLayout(sliderRow, 1, 1);

    custLayout->addWidget(new QLabel(QStringLiteral("Calidad de audio:"), customQualityBox_), 2, 0);
    audioBitrateCombo_ = new QComboBox(customQualityBox_);
    audioBitrateCombo_->addItem(QStringLiteral("128 kbps (Voz / Prédica)"), 128);
    audioBitrateCombo_->addItem(QStringLiteral("160 kbps (Alabanza y música — Recomendado)"), 160);
    audioBitrateCombo_->addItem(QStringLiteral("192 kbps (Máxima fidelidad musical)"), 192);
    audioBitrateCombo_->setCurrentIndex(1);
    connect(audioBitrateCombo_, QOverload<int>::of(&QComboBox::currentIndexChanged),
            this, &TargetWizardDialog::updateSummaryBox);
    custLayout->addWidget(audioBitrateCombo_, 2, 1);

    custLayout->addWidget(new QLabel(QStringLiteral("Pista de audio OBS:"), customQualityBox_), 3, 0);
    audioTrackCombo_ = new QComboBox(customQualityBox_);
    audioTrackCombo_->addItem(QStringLiteral("Pista 1 (Principal — Recomendado)"), 0);
    for (int tr = 2; tr <= 6; ++tr) {
        audioTrackCombo_->addItem(QStringLiteral("Pista %1 (Mezcla dedicada / idioma)").arg(tr), tr - 1);
    }
    connect(audioTrackCombo_, QOverload<int>::of(&QComboBox::currentIndexChanged),
            this, &TargetWizardDialog::updateSummaryBox);
    custLayout->addWidget(audioTrackCombo_, 3, 1);

    custLayout->addWidget(new QLabel(QStringLiteral("Intervalo Keyframe:"), customQualityBox_), 4, 0);
    keyframeCombo_ = new QComboBox(customQualityBox_);
    keyframeCombo_->addItem(QStringLiteral("2 segundos (Estándar YouTube / Facebook)"), 2);
    keyframeCombo_->addItem(QStringLiteral("1 segundo (Baja latencia)"), 1);
    keyframeCombo_->addItem(QStringLiteral("4 segundos (Servidores privados)"), 4);
    custLayout->addWidget(keyframeCombo_, 4, 1);

    custLayout->addWidget(new QLabel(QStringLiteral("Codificador:"), customQualityBox_), 5, 0);
    encoderCombo_ = new QComboBox(customQualityBox_);
    for (const auto &enc : StreamTarget::availableVideoEncoders()) {
        encoderCombo_->addItem(enc.second, enc.first);
    }
    custLayout->addWidget(encoderCombo_, 5, 1);

    customQualityBox_->setVisible(false);
    layout->addWidget(customQualityBox_);

    // Resumen humano antes de guardar
    auto *summaryBox = new QFrame(page);
    summaryBox->setObjectName(QStringLiteral("SummaryBox"));
    auto *sumLayout = new QHBoxLayout(summaryBox);
    sumLayout->setContentsMargins(12, 10, 12, 10);
    sumLayout->setSpacing(10);

    summaryIcon_ = new QLabel(summaryBox);
    summaryIcon_->setFixedSize(36, 36);
    sumLayout->addWidget(summaryIcon_);

    auto *sumCol = new QVBoxLayout();
    sumCol->setSpacing(2);
    summaryTitle_ = new QLabel(summaryBox);
    summaryTitle_->setStyleSheet(QStringLiteral("font-size: 12.5px; font-weight: 700; color: #D1FAE5;"));
    summaryDetails_ = new QLabel(summaryBox);
    summaryDetails_->setStyleSheet(QStringLiteral("font-size: 11px; color: #A7F3D0;"));
    summaryDetails_->setWordWrap(true);
    sumCol->addWidget(summaryTitle_);
    sumCol->addWidget(summaryDetails_);
    sumLayout->addLayout(sumCol, 1);

    layout->addWidget(summaryBox);
    layout->addStretch(1);

    scroll->setWidget(page);
    return scroll;
}

void TargetWizardDialog::populateFromConfig(const StreamTargetConfig &cfg)
{
    orientation_->setCurrentIndex(cfg.isVertical() ? 1 : 0);
    applySelectedPlatform(cfg.platformId, false);
    for (auto *btn : platformCards_) {
        if (btn->property("platformId").toString() == cfg.platformId) {
            btn->setChecked(true);
            break;
        }
    }

    nameEdit_->setText(cfg.name);
    keyEdit_->setText(cfg.streamKey);
    serverUrlEdit_->setText(cfg.serverUrl);
    useAuthCheck_->setChecked(cfg.useAuth);
    authUserEdit_->setText(cfg.username);
    authPassEdit_->setText(cfg.password);
    syncObsCheck_->setChecked(cfg.syncWithObs);
    autoReconnectCheck_->setChecked(cfg.autoReconnect);

    // Los perfiles antiguos de calidad alta usan valores fijos en StreamTarget.
    const bool high = cfg.qualityMode == QualityMode::IndependentHigh;
    const int video = high ? 4500 : cfg.videoBitrateKbps;
    const int audio = high ? 160 : cfg.audioBitrateKbps;
    const int keyframe = high ? 2 : cfg.keyframeIntervalSec;
    const QSize size = high ? QSize(1920, 1080) : QSize(cfg.scaleWidth, cfg.scaleHeight);
    bitrateSlider_->setValue(video);
    bitrateValueLabel_->setText(QStringLiteral("%1 Mbps").arg(QString::number(video / 1000.0, 'f', 1)));

    // Conservar los valores importados aunque no figuren entre los preajustes.
    const auto selectValue = [](QComboBox *box, const QVariant &value, const QString &label) {
        int index = box->findData(value);
        if (index < 0) {
            index = box->count();
            box->addItem(label, value);
        }
        box->setCurrentIndex(index);
    };
    selectValue(resolutionCombo_, size, QStringLiteral("%1 × %2 · Importada").arg(size.width()).arg(size.height()));
    selectValue(audioBitrateCombo_, audio, QStringLiteral("%1 kbps").arg(audio));
    audioTrackCombo_->setCurrentIndex(audioTrackCombo_->findData(high ? 0 : cfg.audioTrackIndex));
    selectValue(keyframeCombo_, keyframe, QStringLiteral("%1 segundos").arg(keyframe));
    selectValue(encoderCombo_, cfg.videoEncoderId, QStringLiteral("%1 (no disponible)").arg(cfg.videoEncoderId));

    int qIdx = 0;
    if (cfg.qualityMode == QualityMode::IndependentBalanced)
        qIdx = 1;
    else if (cfg.qualityMode == QualityMode::IndependentHigh ||
             cfg.qualityMode == QualityMode::IndependentCustom)
        qIdx = 2;
    selectQualityOption(qIdx);
    updateSummaryBox();
}

void TargetWizardDialog::applySelectedPlatform(const QString &platformId, bool overwriteServerAndName)
{
    workingConfig_.platformId = platformId;
    const auto preset = findPlatformPreset(platformId);

    platformSpecsLabel_->setText(
        QStringLiteral("Protocolo: %1  •  Ideal: %2  •  %3  •  %4")
            .arg(preset.protocolLabel, preset.recommendedResFps, preset.bitrateRangeLabel, preset.keyTypeLabel));
    platformTipLabel_->setText(preset.tipBanner);
    connPlatformIcon_->setPixmap(createPlatformBadgePixmap(preset.id, 32));
    connPlatformTitle_->setText(QStringLiteral("Conectando con %1").arg(preset.name));
    helpTitleLabel_->setText(QStringLiteral("💡 ¿Dónde encuentro mi clave en %1?").arg(preset.name));
    helpBodyLabel_->setText(preset.keyHelpSteps);

    if (overwriteServerAndName) {
        nameEdit_->setText(preset.name);
        serverUrlEdit_->setText(preset.defaultServerUrl);
        bitrateSlider_->setValue(preset.recommendedBitrateKbps);
    }

    advancedServerToggleBtn_->setVisible(platformId != QStringLiteral("church_web"));
    advancedServerToggleBtn_->setChecked(preset.serverEditableByDefault);
    advancedServerBox_->setVisible(preset.serverEditableByDefault);
    updateSummaryBox();
}

void TargetWizardDialog::selectQualityOption(int optionIdx)
{
    if (optionIdx < 0 || optionIdx > 2)
        optionIdx = 0;
    qualityCard_[optionIdx]->setChecked(true);
    customQualityBox_->setVisible(optionIdx == 2);
    updateSummaryBox();
}

void TargetWizardDialog::goToStep(int index)
{
    currentStep_ = qBound(0, index, 2);
    stack_->setCurrentIndex(currentStep_);
    clearInlineError();
    updateStepBar();

    if (currentStep_ == 0) {
        headingLabel_->setText(QStringLiteral("¿Dónde quieres transmitir?"));
        subheadingLabel_->setText(QStringLiteral("Elige la red social o servidor. Configuraremos la dirección oficial por ti."));
    } else if (currentStep_ == 1) {
        headingLabel_->setText(QStringLiteral("Conecta tu canal"));
        subheadingLabel_->setText(QStringLiteral("Ponle un nombre fácil de reconocer y pega la clave de transmisión."));
    } else {
        headingLabel_->setText(QStringLiteral("Elige la calidad sin complicaciones"));
        subheadingLabel_->setText(QStringLiteral("Horizontal conserva el programa completo. Vertical usa el mismo encuadre en todas las plataformas."));
        updateSummaryBox();
    }

    backBtn_->setVisible(currentStep_ > 0);
    nextBtn_->setVisible(currentStep_ < 2);
    saveBtn_->setVisible(currentStep_ == 2);
}

void TargetWizardDialog::updateStepBar()
{
    for (int i = 0; i < 3; ++i) {
        if (i == currentStep_) {
            stepBtn_[i]->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: #2563EB; color: #FFFFFF; border: none; border-radius: 7px; font-weight: 700; font-size: 11.5px; }"));
        } else if (i < currentStep_) {
            stepBtn_[i]->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: #163628; color: #6EE7B7; border: 1px solid #1F573F; border-radius: 7px; font-weight: 600; font-size: 11.5px; }"));
        } else {
            stepBtn_[i]->setStyleSheet(QStringLiteral(
                "QPushButton { background-color: transparent; color: #64748B; border: none; border-radius: 7px; font-weight: 600; font-size: 11.5px; }"));
        }
    }
}

void TargetWizardDialog::updateSummaryBox()
{
    const StreamTargetConfig preview = resultConfig();
    summaryIcon_->setPixmap(createPlatformBadgePixmap(preview.platformId, 36));
    summaryTitle_->setText(QStringLiteral("Listo para guardar: %1")
                               .arg(preview.name.isEmpty() ? findPlatformPreset(preview.platformId).name : preview.name));

    const QString syncText = preview.syncWithObs
                                 ? QStringLiteral("Sincronizable con OBS")
                                 : QStringLiteral("Inicio manual desde el panel");

    summaryDetails_->setText(QStringLiteral("%1  •  %2\nInternet de subida recomendado: ~%3 Mbps")
                                 .arg(preview.humanQualitySummary(),
                                      syncText,
                                      QString::number(preview.estimatedUploadMbps(), 'f', 1)));
}

bool TargetWizardDialog::validateStep(int stepIndex)
{
    clearInlineError();
    if (stepIndex == 1) {
        if (nameEdit_->text().trimmed().isEmpty()) {
            goToStep(1);
            showInlineError(QStringLiteral("Escribe un nombre para identificar este canal (por ejemplo: 'YouTube Iglesia')."));
            nameEdit_->setFocus();
            return false;
        }
        const QString url = serverUrlEdit_->text().trimmed();
        const QUrl parsed(url, QUrl::StrictMode);
        const QString scheme = parsed.scheme().toLower();
        if (!parsed.isValid() || parsed.host().trimmed().isEmpty() ||
            (scheme != QStringLiteral("rtmp") && scheme != QStringLiteral("rtmps")) ||
            url.contains(QLatin1Char(' '))) {
            goToStep(1);
            advancedServerToggleBtn_->setChecked(true);
            showInlineError(QStringLiteral("La dirección del servidor debe ser una URL rtmp:// o rtmps:// válida con dominio o IP (sin espacios)."));
            serverUrlEdit_->setFocus();
            return false;
        }
        if (keyEdit_->text().trimmed().isEmpty() && workingConfig_.platformId != QStringLiteral("church_web")) {
            goToStep(1);
            showInlineError(QStringLiteral("Pega tu clave de transmisión para poder conectarte. Usa la guía azul de arriba si necesitas ubicarla."));
            keyEdit_->setFocus();
            return false;
        }
        if (useAuthCheck_->isChecked() && authUserEdit_->text().trimmed().isEmpty()) {
            goToStep(1);
            advancedServerToggleBtn_->setChecked(true);
            showInlineError(QStringLiteral("Activaste autenticación RTMP: introduce el usuario del servidor o desmarca esa opción."));
            authUserEdit_->setFocus();
            return false;
        }
    }
    return true;
}

void TargetWizardDialog::showInlineError(const QString &message)
{
    inlineErrorLabel_->setText(QStringLiteral("⚠ ") + message);
    inlineErrorLabel_->setVisible(true);
}

void TargetWizardDialog::clearInlineError()
{
    inlineErrorLabel_->setVisible(false);
}

StreamTargetConfig TargetWizardDialog::resultConfig() const
{
    StreamTargetConfig cfg = workingConfig_;
    cfg.name = nameEdit_->text().trimmed();
    if (cfg.name.isEmpty()) {
        cfg.name = findPlatformPreset(cfg.platformId).name;
    }
    cfg.serverUrl = serverUrlEdit_->text().trimmed();
    cfg.streamKey = keyEdit_->text().trimmed();
    cfg.useAuth = useAuthCheck_->isChecked();
    cfg.username = authUserEdit_->text().trimmed();
    cfg.password = authPassEdit_->text();
    cfg.syncWithObs = syncObsCheck_->isChecked();
    cfg.autoReconnect = autoReconnectCheck_->isChecked();

    if (qualityCard_[0]->isChecked()) {
        if (isEditing_ && cfg.qualityMode == QualityMode::SameAsObs) return cfg;
        cfg.qualityMode = QualityMode::SameAsObs;
        cfg.scaleWidth = cfg.scaleHeight = 0;
    } else if (qualityCard_[1]->isChecked()) {
        if (isEditing_ && cfg.qualityMode == QualityMode::IndependentBalanced) return cfg;
        cfg.qualityMode = QualityMode::IndependentBalanced;
        cfg.videoBitrateKbps = 3000;
        cfg.audioBitrateKbps = 128;
        cfg.scaleWidth = 1280;
        cfg.scaleHeight = 720;
        cfg.videoEncoderId = QStringLiteral("auto");
        cfg.audioTrackIndex = 0;
        cfg.keyframeIntervalSec = 2;
    } else {
        cfg.qualityMode = QualityMode::IndependentCustom;
        cfg.videoBitrateKbps = bitrateSlider_->value();
        cfg.audioBitrateKbps = audioBitrateCombo_->currentData().toInt();
        cfg.audioTrackIndex = audioTrackCombo_->currentData().toInt();
        cfg.keyframeIntervalSec = keyframeCombo_->currentData().toInt();
        const QSize sz = resolutionCombo_->currentData().toSize();
        cfg.scaleWidth = sz.width();
        cfg.scaleHeight = sz.height();
        cfg.videoEncoderId = encoderCombo_->currentData().toString();
        if (workingConfig_.qualityMode == QualityMode::IndependentHigh &&
            cfg.videoBitrateKbps == 4500 && cfg.audioBitrateKbps == 160 &&
            cfg.scaleWidth == 1920 && cfg.scaleHeight == 1080 &&
            cfg.audioTrackIndex == 0 && cfg.keyframeIntervalSec == 2) {
            cfg.qualityMode = QualityMode::IndependentHigh;
        }
    }

    return cfg;
}

} // namespace iglesia::ui
