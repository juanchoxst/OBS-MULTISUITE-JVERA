#pragma once

#include "overlay-server.hpp"

#include <QCheckBox>
#include <QFrame>
#include <QLabel>
#include <QLineEdit>
#include <QPointer>
#include <QPushButton>
#include <QScrollArea>
#include <QTabWidget>
#include <QVBoxLayout>
#include <QWidget>

namespace jvera::overlays::ui {

class OverlaysDock : public QWidget {
    Q_OBJECT

public:
    explicit OverlaysDock(OverlayServer *server, QWidget *parent = nullptr);
    ~OverlaysDock() override = default;

private slots:
    void refreshStatus();
    void pollObsPresenceIfVisible();
    void rebuildQuickList();
    void onUpdateInfoChanged(bool manualRequest);
    void onToggleServerRunning();
    void onAddBrowserSourceToObs();
    void onAddBrowserSourceToAllScenes();
    void onTriggerTestPulse();
    void onOpenExternalStudio();
    void onCopyStageUrl();
    void onCopyLanUrl();
    void onOpenAssetsFolder();
    void onOpenQuickGuide();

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

    QPointer<OverlayServer> server_;

    QFrame *updateBanner_ = nullptr;
    QLabel *updateBannerLabel_ = nullptr;
    bool updateBannerDismissed_ = false;

    // Cabecera fija
    QLabel *statusDot_ = nullptr;
    QLabel *statusTitle_ = nullptr;
    QLabel *statusSub_ = nullptr;
    QLabel *obsLinkBadge_ = nullptr;
    QPushButton *toggleServerBtn_ = nullptr;

    QTabWidget *tabs_ = nullptr;

    // Pestaña 1: En Vivo (flujo guiado 1 -> 2 con auto-colapso + IP directa + control rápido)
    QWidget *step1ExpandedBox_ = nullptr;
    QFrame *step1CompactBar_ = nullptr;
    QLabel *step1CompactLabel_ = nullptr;
    QPushButton *testPulseBtn_ = nullptr;
    QPushButton *compactAllScenesBtn_ = nullptr;
    QFrame *step1AlertBar_ = nullptr;
    QLabel *step1AlertLabel_ = nullptr;
    QPushButton *step1FixBtn_ = nullptr;
    QPushButton *step1FixAllBtn_ = nullptr;

    QPushButton *addToObsBtn_ = nullptr;
    QPushButton *addToAllScenesBtn_ = nullptr;
    QPushButton *openStudioBtn_ = nullptr;
    QPushButton *deckBtn_ = nullptr;
    QLineEdit *quickStudioUrlEdit_ = nullptr;
    QPushButton *quickStudioCopyBtn_ = nullptr;
    QPushButton *hideAllBtn_ = nullptr;
    QScrollArea *scrollArea_ = nullptr;
    QWidget *listContainer_ = nullptr;
    QVBoxLayout *listLayout_ = nullptr;
    QString lastQuickListSignature_;
    QString lastObsPresenceSignature_;

    // Pestaña 2: Enlaces / IPs / Wi-Fi
    QLineEdit *stageUrlEdit_ = nullptr;
    QPushButton *stageTestBtn_ = nullptr;
    QPushButton *stageCopyBtn_ = nullptr;
    QLineEdit *studioUrlEdit_ = nullptr;
    QPushButton *studioOpenBtn_ = nullptr;
    QPushButton *studioCopyBtn_ = nullptr;
    QLineEdit *deckUrlEdit_ = nullptr;
    QPushButton *deckOpenBtn_ = nullptr;
    QPushButton *deckCopyBtn_ = nullptr;

    QCheckBox *lanToggleCheck_ = nullptr;
    QLabel *pinBadgeLabel_ = nullptr;
    QPushButton *regenPinBtn_ = nullptr;
    QFrame *lanUrlsBox_ = nullptr;
    QLabel *lanQuickHostLabel_ = nullptr;
    QLabel *altIpsLabel_ = nullptr;
    QLineEdit *lanStudioUrlEdit_ = nullptr;
    QPushButton *lanStudioCopyBtn_ = nullptr;
    QLineEdit *lanDeckUrlEdit_ = nullptr;
    QPushButton *lanDeckCopyBtn_ = nullptr;
    QPushButton *assetsBtn_ = nullptr;
};

} // namespace jvera::overlays::ui
