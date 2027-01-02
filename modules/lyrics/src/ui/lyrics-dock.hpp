#pragma once

#include "lyrics-server.hpp"

#include <QCheckBox>
#include <QComboBox>
#include <QFrame>
#include <QLabel>
#include <QLineEdit>
#include <QPointer>
#include <QPushButton>
#include <QTabWidget>
#include <QWidget>

namespace jvera::lyrics::ui {

class LyricsDock : public QWidget {
    Q_OBJECT

public:
    explicit LyricsDock(LyricsServer *server, QWidget *parent = nullptr);
    ~LyricsDock() override = default;

private slots:
    void refreshStatus();
    void pollObsPresenceIfVisible();
    void refreshSongsCombo();
    void refreshMonitorsCombo();
    void onToggleServerRunning();
    void onAddStreamSourceToObs();
    void onAddStreamSourceToAllScenes();
    void onTriggerTestPulse();
    void onLaunchStageOnSelectedMonitor();
    void onLaunchConfidenceOnSelectedMonitor();
    void onOpenQuickGuide();
    void onUpdateInfoChanged(bool manualRequest);

private:
    void buildUi();
    void refreshUpdateBannerVisibility();
    void copyToClipboardWithFeedback(const QString &text, QPushButton *btn);
    QFrame *createUrlRowCard(QWidget *parent,
                             const QString &title,
                             const QString &hint,
                             QLineEdit *&outEdit,
                             QPushButton *&outOpenBtn,
                             QPushButton *&outCopyBtn,
                             bool includeOpenBtn = true);

    QPointer<LyricsServer> server_;

    // Cabecera fija
    QLabel *statusDot_ = nullptr;
    QLabel *statusTitle_ = nullptr;
    QLabel *statusSub_ = nullptr;
    QLabel *canvasInfoLabel_ = nullptr;
    QPushButton *toggleServerBtn_ = nullptr;

    QTabWidget *tabs_ = nullptr;

    // Pestaña 1: En Vivo (Paso 1 auto-colapsable + Paso 2 + IP directa + Control rápido)
    QWidget *step1ExpandedBox_ = nullptr;
    QFrame *step1CompactBar_ = nullptr;
    QLabel *step1CompactLabel_ = nullptr;
    QPushButton *testPulseBtn_ = nullptr;
    QPushButton *compactAllObsBtn_ = nullptr;
    QFrame *step1AlertBar_ = nullptr;
    QLabel *step1AlertLabel_ = nullptr;
    QPushButton *step1FixBtn_ = nullptr;
    QPushButton *step1FixAllBtn_ = nullptr;

    QPushButton *addObsBtn_ = nullptr;
    QPushButton *addAllObsBtn_ = nullptr;
    QPushButton *openStudioBtn_ = nullptr;
    QLineEdit *quickStudioUrlEdit_ = nullptr;
    QPushButton *quickStudioCopyBtn_ = nullptr;
    QComboBox *songCombo_ = nullptr;
    QLabel *slidePreviewLabel_ = nullptr;
    QPushButton *prevBtn_ = nullptr;
    QPushButton *airBtn_ = nullptr;
    QPushButton *nextBtn_ = nullptr;
    QPushButton *clearTextBtn_ = nullptr;
    QPushButton *logoBtn_ = nullptr;
    QPushButton *blackoutBtn_ = nullptr;
    QString lastObsPresenceSignature_;

    // Pestaña 2: Proyector Multimonitor
    QComboBox *monitorCombo_ = nullptr;
    QPushButton *identifyMonBtn_ = nullptr;
    QPushButton *openStageBtn_ = nullptr;
    QPushButton *openConfBtn_ = nullptr;

    // Pestaña 3: Enlaces / IPs / Wi-Fi
    QLineEdit *studioUrlEdit_ = nullptr;
    QPushButton *studioOpenBtn_ = nullptr;
    QPushButton *studioCopyBtn_ = nullptr;
    QLineEdit *streamUrlEdit_ = nullptr;
    QPushButton *streamTestBtn_ = nullptr;
    QPushButton *streamCopyBtn_ = nullptr;
    QLineEdit *stageUrlEdit_ = nullptr;
    QPushButton *stageOpenBtn_ = nullptr;
    QPushButton *stageCopyBtn_ = nullptr;
    QLineEdit *confUrlEdit_ = nullptr;
    QPushButton *confOpenBtn_ = nullptr;
    QPushButton *confCopyBtn_ = nullptr;

    QCheckBox *lanToggleCheck_ = nullptr;
    QLabel *pinBadgeLabel_ = nullptr;
    QPushButton *regenPinBtn_ = nullptr;
    QFrame *lanUrlsBox_ = nullptr;
    QLabel *wifiQrLabel_ = nullptr;
    QLabel *lanQuickHostLabel_ = nullptr;
    QLabel *altIpsLabel_ = nullptr;
    QLineEdit *lanStudioUrlEdit_ = nullptr;
    QPushButton *lanStudioCopyBtn_ = nullptr;
    QLineEdit *lanStageUrlEdit_ = nullptr;
    QPushButton *lanStageCopyBtn_ = nullptr;
    QLineEdit *lanConfUrlEdit_ = nullptr;
    QPushButton *lanConfCopyBtn_ = nullptr;

    QPushButton *guideBtn_ = nullptr;
    QFrame *updateBanner_ = nullptr;
    QLabel *updateBannerLabel_ = nullptr;
    bool updateBannerDismissed_ = false;
    bool lastAirState_ = false;
};

} // namespace jvera::lyrics::ui
