#pragma once

#include "stream-manager.hpp"

#include <QCheckBox>
#include <QDialog>
#include <QFrame>
#include <QLabel>
#include <QPlainTextEdit>
#include <QPointer>
#include <QPushButton>
#include <QTabWidget>

namespace iglesia::ui {

// Centro de Ayuda, Guia Completa de Plataformas, Requisitos y Actualizaciones
class InfoGuideDialog : public QDialog {
    Q_OBJECT

public:
    enum TabIndex {
        TabPlatforms = 0,
        TabCompatibility = 1,
        TabUpdates = 2,
        TabAbout = 3
    };

    explicit InfoGuideDialog(StreamManager *manager,
                             TabIndex initialTab = TabPlatforms,
                             QWidget *parent = nullptr);

    void selectTab(TabIndex tab);
    void showUpdateInfo(const UpdateInfo &info);

private:
    void buildUi();
    QWidget *buildPlatformsTab();
    QWidget *buildCompatibilityTab();
    QWidget *buildUpdatesTab();
    QWidget *buildAboutTab();
    void refreshUpdateUi();

    QPointer<StreamManager> manager_;
    QTabWidget *tabs_ = nullptr;

    // Tab Actualizaciones
    QLabel *updateStatusBadge_ = nullptr;
    QLabel *updateStatusMsg_ = nullptr;
    QCheckBox *autoCheckBox_ = nullptr;
    QPushButton *checkNowBtn_ = nullptr;

    QFrame *releaseCard_ = nullptr;
    QLabel *releaseTitleLabel_ = nullptr;
    QLabel *releaseMetaLabel_ = nullptr;
    QPlainTextEdit *releaseNotesView_ = nullptr;
    QPushButton *downloadBtn_ = nullptr;
    QPushButton *openWebBtn_ = nullptr;
    QPushButton *skipVersionBtn_ = nullptr;

    UpdateInfo currentUpdateInfo_;
};

} // namespace iglesia::ui
