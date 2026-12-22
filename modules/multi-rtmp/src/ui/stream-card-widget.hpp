#pragma once

#include "stream-target.hpp"
#include "ui/sparkline-widget.hpp"

#include <QFrame>
#include <QLabel>
#include <QPushButton>

namespace iglesia::ui {

class StreamCardWidget : public QFrame {
    Q_OBJECT

public:
    explicit StreamCardWidget(StreamTarget *target, QWidget *parent = nullptr);

    StreamTarget *target() const { return target_; }
    void refreshFromTarget();

signals:
    void startRequested(const QString &targetId);
    void stopRequested(const QString &targetId);
    void editRequested(const QString &targetId);
    void duplicateRequested(const QString &targetId);
    void deleteRequested(const QString &targetId);

private:
    void buildUi();
    void applyPlatformAccent();

    StreamTarget *target_ = nullptr;

    QLabel *iconLabel_ = nullptr;
    QLabel *nameLabel_ = nullptr;
    QLabel *subtitleLabel_ = nullptr;
    QLabel *statusPill_ = nullptr;

    SparklineWidget *sparkline_ = nullptr;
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
    QPushButton *editBtn_ = nullptr;
    QPushButton *duplicateBtn_ = nullptr;
    QPushButton *deleteBtn_ = nullptr;
};

} // namespace iglesia::ui
