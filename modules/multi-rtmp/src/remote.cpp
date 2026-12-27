#include "remote.hpp"
#include <QTcpSocket>
#include <QBuffer>
#include <QFile>
#include <QImage>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <algorithm>

namespace iglesia {
namespace {
void reply(QTcpSocket *socket, int status, const QByteArray &data = {},
           const QByteArray &type = "application/json", quint64 frameNumber = 0)
{
    QByteArray head = "HTTP/1.1 " + QByteArray::number(status) +
        (status < 300 ? " OK\r\n" : " Error\r\n");
    if (frameNumber) head += "X-Frame: " + QByteArray::number(frameNumber) + "\r\n";
    head += "Connection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n"
            "Referrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'self'; "
            "frame-ancestors 'none'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
            "base-uri 'none'; form-action 'self'\r\nContent-Type: " + type +
            "\r\nContent-Length: " + QByteArray::number(data.size()) + "\r\n\r\n";
    socket->write(head);
    socket->write(data);
    socket->disconnectFromHost();
}

}

Remote::Remote(PortraitOutput &portrait, Targets targets, QObject *parent)
    : QObject(parent), portrait_(portrait), targets_(std::move(targets))
{
    connect(&server_, &QTcpServer::newConnection, this, &Remote::acceptClients);
    pool_.setMaxThreadCount(1);
    idle_.setSingleShot(true);
    connect(&idle_, &QTimer::timeout, this, &Remote::releaseVideo);
}

bool Remote::start(const QHostAddress &address, quint16 port)
{
    stop();
    if (address.protocol() != QAbstractSocket::IPv4Protocol || !address.toIPv4Address() ||
        !server_.listen(address, port)) return false;
    renewPin();
    host_ = address.toString() + ":" + QString::number(server_.serverPort());
    return true;
}

void Remote::renewPin()
{
    if (!active()) return;
    disconnectOperators();
    do {
        pin_ = QString::number(QRandomGenerator::system()->bounded(100000, 1000000));
    } while (pin_ == previousPin_);
    previousPin_ = pin_;
}

void Remote::stop()
{
    server_.close();
    disconnectOperators();
}

void Remote::disconnectOperators()
{
    sessions_.revokeAll();
    owner_ = {};
    pin_.clear();
    idle_.stop();
    const auto sockets = clients_;
    for (auto *s : sockets) {
        if (watchers_.remove(s)) {
            reply(s, 401);
            s->flush();
        } else {
            s->abort();
        }
    }
    releaseVideo();
}

void Remote::capture()
{
    idle_.start(3000);
    if (size_.isValid()) return;
    obs_video_info video{};
    if (!obs_get_video_info(&video) || !video.base_width || !video.base_height) return;
    size_ = QSize(video.base_width, video.base_height).scaled(960, 720, Qt::KeepAspectRatio);
    video_scale_info scale{};
    scale.format = VIDEO_FORMAT_BGRA;
    scale.width = size_.width();
    scale.height = size_.height();
    scale.colorspace = VIDEO_CS_709;
    scale.range = VIDEO_RANGE_FULL;
    const auto divisor = std::max(1u, video.fps_num / (12 * std::max(1u, video.fps_den)));
    obs_add_raw_video_callback2(&scale, divisor, frame, this);
}

void Remote::releaseVideo()
{
    if (!size_.isValid()) return;
    obs_remove_raw_video_callback(frame, this);
    pool_.waitForDone();
    size_ = {};
    jpeg_.clear();
    age_.invalidate();
}

void Remote::frame(void *opaque, video_data *data)
{
    auto *self = static_cast<Remote *>(opaque);
    if (self->busy_.exchange(true)) return;
    const QImage view(data->data[0], self->size_.width(), self->size_.height(),
                      data->linesize[0], QImage::Format_RGB32);
    // libobs owns the original buffer until we return. Never queue a backlog.
    self->pool_.start([self, image = view.copy()] {
        QByteArray bytes;
        QBuffer buffer(&bytes);
        buffer.open(QIODevice::WriteOnly);
        if (image.save(&buffer, "JPEG", 70)) {
            QMutexLocker lock(&self->mutex_);
            self->jpeg_.swap(bytes);
            ++self->frameNumber_;
            self->age_.start();
        }
        self->busy_ = false;
    });
}

void Remote::acceptClients()
{
    while (auto *socket = server_.nextPendingConnection()) {
        if (clients_.size() >= 48) {
            socket->abort();
            socket->deleteLater();
            continue;
        }
        clients_.insert(socket);
        socket->setReadBufferSize(16385);
        connect(socket, &QTcpSocket::disconnected, this, [this, socket] {
            watchers_.remove(socket);
            clients_.remove(socket);
            socket->deleteLater();
        });
        QTimer::singleShot(5000, socket, [this, socket] {
            if (!watchers_.contains(socket)) socket->abort();
        });
        connect(socket, &QTcpSocket::readyRead, this, [this, socket] { read(socket); });
        if (socket->bytesAvailable()) read(socket);
    }
}

void Remote::read(QTcpSocket *socket)
{
    if (!active() || watchers_.contains(socket) || socket->state() != QAbstractSocket::ConnectedState) return;
    const auto packet = socket->peek(16385);
    if (packet.size() > 16384) return reply(socket, 413);
    const int split = int(packet.indexOf("\r\n\r\n"));
    if (split < 0) return;
    const auto lines = packet.left(split).split('\n');
    const auto request = lines.first().trimmed().split(' ');
    if (request.size() != 3) return reply(socket, 400);
    QHash<QByteArray, QByteArray> headers;
    for (int i = 1; i < lines.size(); ++i) {
        const auto &line = lines[i];
        const int colon = int(line.indexOf(':'));
        const auto key = line.left(colon).trimmed().toLower();
        if (colon < 1 || headers.contains(key)) return reply(socket, 400);
        headers.insert(key, line.mid(colon + 1).trimmed());
    }
    const auto origin = headers.value("origin");
    if (headers.value("host") != host_.toLatin1() ||
        (!origin.isEmpty() && origin != url().toLatin1())) return reply(socket, 403);
    bool ok = false;
    const int length = headers.value("content-length", "0").toInt(&ok);
    if (!ok || length < 0 || length > 1024 || headers.contains("transfer-encoding")) return reply(socket, 400);
    if (packet.size() < split + 4 + length) return;
    socket->readAll();
    const auto path = request[1];
    const bool get = request[0] == "GET";
    if (get && (path == "/" || path == "/remote.js" || path == "/remote.css" || path == "/qr.js")) {
        QFile file(":/jveraRemote" + (path == "/" ? QByteArray("/index.html") : path));
        if (!file.open(QIODevice::ReadOnly)) return reply(socket, 404);
        return reply(socket, 200, file.readAll(), path == "/" ? "text/html; charset=utf-8" :
                     path.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/css");
    }
    if (!get && (request[0] != "POST" || headers.value("content-type") != "application/json"))
        return reply(socket, 400);
    const auto body = QJsonDocument::fromJson(packet.mid(split + 4, length)).object();
    if (!get && path == "/login") {
        const QString ip = socket->peerAddress().toString();
        if (limiter_.isBlocked(ip)) return reply(socket, 429);
        if (!jvera::core::constantTimeEquals(pin_, body["pin"].toString())) {
            limiter_.recordFailure(ip);
            return reply(socket, 401);
        }
        limiter_.recordSuccess(ip);
        return reply(socket, 200, sessions_.issueToken().toLatin1(), "text/plain");
    }
    const QString token = QString::fromLatin1(headers.value("x-session"));
    if (!sessions_.validate(token)) return reply(socket, 401);
    if (!get && path == "/logout") {
        sessions_.revoke(token);
        if (owner_.token == token) owner_ = {};
        const auto subscribers = watchers_.keys(token);
        for (auto *s : subscribers) {
            watchers_.remove(s);
            reply(s, 401);
        }
        return reply(socket, 204);
    }
    if (get && path == "/presence") {
        // Keep one request open to notify a browser even when capture is paused.
        if (watchers_.size() >= 16) return reply(socket, 503);
        watchers_.insert(socket, token);
        QTimer::singleShot(20000, socket, [this, socket] {
            if (watchers_.remove(socket)) reply(socket, 204);
        });
        return;
    }
    if (get && path == "/frame") {
        capture();
        QMutexLocker lock(&mutex_);
        if (!age_.isValid() || age_.elapsed() > 1000) return reply(socket, 204);
        if (headers.value("x-frame") == QByteArray::number(frameNumber_)) return reply(socket, 204);
        return reply(socket, 200, jpeg_, "image/jpeg", frameNumber_);
    }
    if (get && path == "/state") {
        QJsonArray rows;
        for (auto *t : targets_()) {
            if (!t->config().isVertical()) continue;
            const auto &c = t->config();
            QString state;
            switch (t->state()) {
            case StreamState::Stopped: state = QStringLiteral("Vista previa"); break;
            case StreamState::Connecting: state = QStringLiteral("Conectando"); break;
            case StreamState::Live: state = QStringLiteral("EN VIVO"); break;
            case StreamState::Reconnecting: state = QStringLiteral("Reconectando"); break;
            case StreamState::Stopping: state = QStringLiteral("Deteniendo"); break;
            case StreamState::Error: state = QStringLiteral("Error de salida"); break;
            }
            rows.append(QJsonObject{{"name", c.name},
                {"width", c.scaleWidth}, {"height", c.scaleHeight}, {"live", t->isLive()}, {"state", state}});
        }
        QJsonObject state{{"channels", rows}, {"pan", portrait_.pan()}};
        return reply(socket, 200, QJsonDocument(state).toJson(QJsonDocument::Compact));
    }
    if (!get && path == "/pan") {
        const int pan = body["pan"].toInt(-1);
        if (pan < 0 || pan > 100) return reply(socket, 400);
        const auto channels = targets_();
        if (std::none_of(channels.begin(), channels.end(), [](auto *t) { return t->config().isVertical(); }))
            return reply(socket, 404);
        if (owner_.token != token && owner_.clock.isValid() && owner_.clock.elapsed() < 1200)
            return reply(socket, 409, QByteArray::number(portrait_.pan()));
        owner_.token = token;
        owner_.clock.start();
        portrait_.setPan(pan);
        return reply(socket, 204);
    }
    reply(socket, 404);
}
} // namespace iglesia
