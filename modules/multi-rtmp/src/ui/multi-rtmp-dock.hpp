#pragma once

#include "stream-manager.hpp"

#include <QCheckBox>
#include <QFrame>
#include <QLabel>
#include <QPointer>
#include <QProgressBar>
#include <QPushButton>
#include <QScrollArea>
#include <QVBoxLayout>
#include <QWidget>

namespace iglesia::ui {

class MultiRtmpDock : public QWidget {
    Q_OBJECT

public:
    explicit MultiRtmpDock(StreamManager *manager, QWidget *parent = nullptr);
    ~MultiRtmpDock() override = default;

public slots:
    void onStopAllClicked();

private slots:
    void rebuildCards();
    void refreshHeader();
    void refreshSettings();

    void onAddChannelClicked();
    void onQuickKeyChannel(QString id);
    void onMoveChannelUp(const QString &id);
    void onMoveChannelDown(const QString &id);
    void onEditChannel(QString id);
    void onDuplicateChannel(const QString &id);
    void onDeleteChannel(QString id);
    void onStartChannel(const QString &id);
    void onStopChannel(QString id);
    void onStartAllClicked();

    void onExportBackup(bool includeKeys);
    void onImportBackup();
    void onOpenInfoGuide(int initialTab = 0);
    void onUpdateAvailable(const iglesia::UpdateInfo &info, bool manualRequest);

private:
    void buildUi();
    void refreshUpdateBannerVisibility();
    bool confirmStopAction(const QString &title, const QString &message);

    QWidget *panBar_ = nullptr;
    QPointer<StreamManager> manager_;

    // Header
    QLabel *statusDotLabel_ = nullptr;
    QLabel *headerTitleLabel_ = nullptr;
    QLabel *headerSubLabel_ = nullptr;
    QLabel *headerClockLabel_ = nullptr;
    QProgressBar *uploadMeterBar_ = nullptr;

    // Banner no intrusivo de actualizacion (nunca aparece en vivo)
    QFrame *updateBanner_ = nullptr;
    QLabel *updateBannerLabel_ = nullptr;
    QPushButton *updateViewBtn_ = nullptr;
    QPushButton *updateDownloadBtn_ = nullptr;
    QPushButton *updateDismissBtn_ = nullptr;
    UpdateInfo pendingUpdate_;
    bool updateBannerDismissed_ = false;

    // Master controls
    QPushButton *startAllBtn_ = nullptr;
    QPushButton *stopAllBtn_ = nullptr;
    QCheckBox *globalSyncCheck_ = nullptr;

    // Content area
    QFrame *emptyStateCard_ = nullptr;
    QScrollArea *scrollArea_ = nullptr;
    QWidget *cardsContainer_ = nullptr;
    QVBoxLayout *cardsLayout_ = nullptr;

    // Footer tools
    QPushButton *addBtn_ = nullptr;
    QPushButton *safeModeBtn_ = nullptr;
    QPushButton *backupMenuBtn_ = nullptr;
    QPushButton *infoBtn_ = nullptr;
};

} // namespace iglesia::ui
