#pragma once

#include "stream-config.hpp"

#include <QButtonGroup>
#include <QCheckBox>
#include <QComboBox>
#include <QDialog>
#include <QFrame>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QSlider>
#include <QStackedWidget>

namespace iglesia::ui {

class TargetWizardDialog : public QDialog {
    Q_OBJECT

public:
    explicit TargetWizardDialog(const StreamTargetConfig *existing = nullptr,
                                QWidget *parent = nullptr);

    StreamTargetConfig resultConfig() const;

private:
    void buildUi();
    QWidget *buildStep1Platform();
    QWidget *buildStep2Connection();
    QWidget *buildStep3Quality();

    void goToStep(int index);
    void updateStepBar();
    void applySelectedPlatform(const QString &platformId, bool overwriteServerAndName);
    void selectQualityOption(int optionIdx);
    void updateSummaryBox();
    bool validateStep(int stepIndex);
    void showInlineError(const QString &message);
    void clearInlineError();
    void populateFromConfig(const StreamTargetConfig &cfg);

    bool isEditing_ = false;
    StreamTargetConfig workingConfig_;
    int currentStep_ = 0;

    // Stepper header
    QPushButton *stepBtn_[3] = {nullptr, nullptr, nullptr};
    QLabel *headingLabel_ = nullptr;
    QLabel *subheadingLabel_ = nullptr;

    QStackedWidget *stack_ = nullptr;

    // Step 1: Plataforma
    QButtonGroup *platformGroup_ = nullptr;
    QList<QPushButton *> platformCards_;
    QLabel *platformSpecsLabel_ = nullptr;
    QLabel *platformTipLabel_ = nullptr;

    // Step 2: Conexion
    QLabel *connPlatformIcon_ = nullptr;
    QLabel *connPlatformTitle_ = nullptr;
    QLineEdit *nameEdit_ = nullptr;
    QLineEdit *keyEdit_ = nullptr;
    QPushButton *toggleKeyVisBtn_ = nullptr;
    QLabel *helpTitleLabel_ = nullptr;
    QLabel *helpBodyLabel_ = nullptr;
    QPushButton *advancedServerToggleBtn_ = nullptr;
    QFrame *advancedServerBox_ = nullptr;
    QLineEdit *serverUrlEdit_ = nullptr;
    QCheckBox *useAuthCheck_ = nullptr;
    QLineEdit *authUserEdit_ = nullptr;
    QLineEdit *authPassEdit_ = nullptr;
    QCheckBox *syncObsCheck_ = nullptr;
    QCheckBox *autoReconnectCheck_ = nullptr;

    // Step 3: Calidad
    QButtonGroup *qualityGroup_ = nullptr;
    QPushButton *qualityCard_[3] = {nullptr, nullptr, nullptr};
    QFrame *customQualityBox_ = nullptr;
    QComboBox *orientation_ = nullptr;
    QComboBox *resolutionCombo_ = nullptr;
    QSlider *bitrateSlider_ = nullptr;
    QLabel *bitrateValueLabel_ = nullptr;
    QComboBox *audioBitrateCombo_ = nullptr;
    QComboBox *audioTrackCombo_ = nullptr;
    QComboBox *keyframeCombo_ = nullptr;
    QComboBox *encoderCombo_ = nullptr;

    QLabel *summaryIcon_ = nullptr;
    QLabel *summaryTitle_ = nullptr;
    QLabel *summaryDetails_ = nullptr;

    // Footer & validation
    QLabel *inlineErrorLabel_ = nullptr;
    QPushButton *backBtn_ = nullptr;
    QPushButton *nextBtn_ = nullptr;
    QPushButton *saveBtn_ = nullptr;
};

} // namespace iglesia::ui
