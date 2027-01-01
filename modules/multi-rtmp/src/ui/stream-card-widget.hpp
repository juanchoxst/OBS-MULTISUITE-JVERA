#pragma once

#include "stream-target.hpp"
#include "ui/sparkline-widget.hpp"

#include <QFrame>
#include <QAction>
#include <QLabel>
#include <QPointer>
#include <QPushButton>

namespace iglesia::ui {

class StreamCardWidget : public QFrame {
    Q_OBJECT

public:
    explicit StreamCardWidget(StreamTarget *target,
                              bool canMoveUp = false,
                              bool canMoveDown = false,
                              QWidget *parent = nullptr);

    StreamTarget *target() const { return target_; }
    void refreshFromTarget();

signals:
    void startRequested(const QString &targetId);
    void stopRequested(const QString &targetId);
    void quickKeyRequested(const QString &targetId);
    void editRequested(const QString &targetId);
    void moveUpRequested(const QString &targetId);
    void moveDownRequested(const QString &targetId);
    void duplicateRequested(const QString &targetId);
    void deleteRequested(const QString &targetId);

private:
    void buildUi();
    void applyPlatformAccent();

    QPointer<StreamTarget> target_;
    bool canMoveUp_ = false;
    bool canMoveDown_ = false;
    QString cachedPlatformId_;
    int cachedAccentLive_ = -1;
    int cachedStateKey_ = -1;
    int cachedHealthKey_ = -1;
    int cachedRunBtnKey_ = -1;

    QLabel *iconLabel_ = nullptr;
    QLabel *nameLabel_ = nullptr;
    QLabel *subtitleLabel_ = nullptr;
    QLabel *statusPill_ = nullptr;

    SparklineWidget *sparkline_ = nullptr;
    QWidget *metricsRowWidget_ = nullptr;
    QLabel *bitrateLabel_ = nullptr;
    QLabel *fpsLabel_ = nullptr;
    QLabel *uptimeLabel_ = nullptr;
    QLabel *healthLabel_ = nullptr;

    QFrame *errorBanner_ = nullptr;
    QLabel *errorTitleLabel_ = nullptr;
    QLabel *errorDetailLabel_ = nullptr;
    QPushButton *retryBtn_ = nullptr;
    QPushButton *fixBtn_ = nullptr;

    QPushButton *toggleStreamBtn_ = nullptr;
    QPushButton *quickKeyBtn_ = nullptr;
    QAction *moveUpBtn_ = nullptr;
    QAction *moveDownBtn_ = nullptr;
    QPushButton *editBtn_ = nullptr;
    QAction *duplicateBtn_ = nullptr;
    QAction *deleteBtn_ = nullptr;
};

} // namespace iglesia::ui
