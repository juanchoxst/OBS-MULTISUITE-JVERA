#pragma once

#include "overlay-server.hpp"

#include <QCheckBox>
#include <QFrame>
#include <QLabel>
#include <QPushButton>
#include <QScrollArea>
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
    void rebuildQuickList();
    void onUpdateInfoChanged(bool manualRequest);
    void onAddBrowserSourceToObs();
    void onOpenExternalStudio();
    void onCopyStageUrl();
    void onCopyLanUrl();
    void onOpenAssetsFolder();

private:
    void buildUi();
    void refreshUpdateBannerVisibility();

    OverlayServer *server_ = nullptr;

    QFrame *updateBanner_ = nullptr;
    QLabel *updateBannerLabel_ = nullptr;
    bool updateBannerDismissed_ = false;

    QLabel *statusDot_ = nullptr;
    QLabel *statusTitle_ = nullptr;
    QLabel *statusSub_ = nullptr;
    QCheckBox *lanToggleCheck_ = nullptr;
    QLabel *pinBadgeLabel_ = nullptr;
    QPushButton *regenPinBtn_ = nullptr;
    QPushButton *copyLanBtn_ = nullptr;

    QPushButton *openStudioBtn_ = nullptr;
    QPushButton *addToObsBtn_ = nullptr;
    QPushButton *hideAllBtn_ = nullptr;

    QScrollArea *scrollArea_ = nullptr;
    QWidget *listContainer_ = nullptr;
    QVBoxLayout *listLayout_ = nullptr;
};

} // namespace jvera::overlays::ui
