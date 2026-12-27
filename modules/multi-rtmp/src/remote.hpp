#pragma once

#include "stream-target.hpp"
#include <jvera/core/http-security.hpp>
#include <QSize>
#include <QTcpServer>
#include <QThreadPool>
#include <functional>
#include <atomic>

namespace iglesia {

class Remote final : public QObject {
public:
    using Targets = std::function<QList<StreamTarget *>()>;
    explicit Remote(PortraitOutput &portrait, Targets targets, QObject *parent = nullptr);
    ~Remote() override { stop(); }
    bool start(const QHostAddress &address, quint16 port = 4500);
    void renewPin();
    void stop();
    bool active() const { return server_.isListening(); }
    QString url() const { return "http://" + host_; }
    QString pin() const { return pin_; }
    QString error() const { return server_.errorString(); }

private:
    void acceptClients();
    void read(QTcpSocket *);
    void disconnectOperators();
    void capture();
    void releaseVideo();
    static void frame(void *, video_data *);

    PortraitOutput &portrait_;
    Targets targets_;
    QTcpServer server_;
    QSet<QTcpSocket *> clients_;
    QHash<QTcpSocket *, QString> watchers_;
    QString host_, pin_, previousPin_;
    jvera::core::SessionTokenStore sessions_;
    jvera::core::PinRateLimiter limiter_;
    QTimer idle_;
    QSize size_;
    QThreadPool pool_;
    std::atomic_bool busy_{false};
    QMutex mutex_;
    QByteArray jpeg_;
    quint64 frameNumber_ = 0;
    QElapsedTimer age_;
    struct Owner { QString token; QElapsedTimer clock; };
    Owner owner_;
};

} // namespace iglesia
