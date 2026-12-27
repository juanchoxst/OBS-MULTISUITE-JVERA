// Run from the OBS bin/64bit directory, with that directory and FFmpeg on PATH.
#include "stream-target.hpp"
#include "portrait.hpp"
#include "remote.hpp"
#include <QFile>
#include <cstdio>
#include <QCoreApplication>
#include <QProcess>
#include <QTemporaryDir>
#include <QThread>
#include <QTimer>
#include <windows.h>
#include <QDir>

using namespace iglesia;

OBS_DECLARE_MODULE()

static bool checkBackups(const QString &path)
{
    SuiteGlobalConfig original, restored;
    auto cfg = StreamTargetConfig::createDefault();
    cfg.name = "Prueba";
    cfg.qualityMode = QualityMode::IndependentCustom;
    cfg.scaleWidth = 720;
    cfg.scaleHeight = 1280;
    original.targets.append(cfg);
    QString error;
    if (!ConfigStore::exportToFile(original, path + ".bak", false)) return false;
    for (QByteArray data : {R"({"module":"lyrics","targets":[]})", R"({"channels":[]})",
                            R"({"targets":[{"platformId":"youtube"},null]})"}) {
        QFile f(path);
        if (!f.open(QIODevice::WriteOnly) || f.write(data) != data.size()) return false;
        f.close();
        restored = original;
        if (ConfigStore::importFromFile(path, restored, error) || error.isEmpty() ||
            restored.targets.size() != 1 || restored.targets.front().name != cfg.name) return false;
        restored = ConfigStore::loadFromPath(path);
        if (restored.targets.size() != 1 || restored.targets.front().scaleHeight != 1280 ||
            !ConfigStore::importFromFile(path, restored, error) || !error.isEmpty()) return false;
    }
    return true;
}

static void bars(void *, uint32_t width, uint32_t height)
{
    auto *effect = obs_get_base_effect(OBS_EFFECT_SOLID);
    for (int i = 0; i < 3; ++i) {
        vec4 color;
        vec4_set(&color, float(i == 0), float(i == 1), float(i == 2), 1.f);
        gs_effect_set_vec4(gs_effect_get_param_by_name(effect, "color"), &color);
        gs_matrix_push();
        gs_matrix_translate3f(float(i * width / 3), 0.f, 0.f);
        while (gs_effect_loop(effect, "Solid"))
            gs_draw_sprite(nullptr, 0, width / 3, height);
        gs_matrix_pop();
    }
}

static int run(QCoreApplication &app)
{
    obs_audio_info audio{48000, SPEAKERS_STEREO};
    obs_video_info video{};
    video.graphics_module = "libobs-d3d11";
    video.base_width = video.output_width = 960;
    video.base_height = video.output_height = 540;
    video.fps_num = 30;
    video.fps_den = 1;
    video.output_format = VIDEO_FORMAT_NV12;
    video.colorspace = VIDEO_CS_709;
    video.range = VIDEO_RANGE_PARTIAL;
    video.gpu_conversion = true;
    if (!obs_reset_audio(&audio) || obs_reset_video(&video) != OBS_VIDEO_SUCCESS) return 2;
    for (QByteArray name : {"obs-x264", "obs-ffmpeg", "obs-outputs", "rtmp-services"}) {
        obs_module_t *module = nullptr;
        if (obs_open_module(&module, "../../obs-plugins/64bit/" + name + ".dll",
                            "../../data/obs-plugins/" + name) != MODULE_SUCCESS ||
            !obs_init_module(module)) return 3;
    }
    registerPortraitSource();
    obs_add_main_render_callback(bars, nullptr);
    StreamTargetConfig cfg;
    cfg.id = cfg.name = "horizontal";
    cfg.serverUrl = "rtmp://127.0.0.1:19351/live";
    cfg.autoReconnect = false;
    PortraitOutput portrait;
    StreamTarget missing(cfg, portrait);
    if (missing.start() || !missing.telemetry().lastErrorTitle.contains("clave")) return 4;
    cfg.streamKey = "sample";
    StreamTarget normal(cfg, portrait);
    cfg.id = cfg.name = "vertical";
    cfg.serverUrl = "rtmp://127.0.0.1:19352/live";
    cfg.qualityMode = QualityMode::IndependentCustom;
    cfg.scaleWidth = 720;
    cfg.scaleHeight = 1280;
    cfg.platformId = "church_web";
    StreamTarget vertical(cfg, portrait);
    const bool testMonitor = app.arguments().contains("--monitor");
    if (!testMonitor) portrait.setPan(0);
    cfg.id = "studio";
    cfg.name = "Estudio";
    cfg.serverUrl = "rtmp://127.0.0.1:19353/live";
    cfg.scaleWidth = 1080;
    cfg.scaleHeight = 1920;
    StreamTarget studio(cfg, portrait);
    QProcess a, b, c;
    auto receive = [](QProcess &p, const StreamTarget &t) {
        const QString dimensions = t.config().isVertical() ? QString("%1:%2").arg(t.config().scaleWidth).arg(t.config().scaleHeight) : "960:540";
        const QString filter = "crop=" + dimensions + ",fps=2,scale=1:1";
        p.start("ffmpeg", {"-loglevel", "error", "-listen", "1", "-i", t.config().serverUrl + "/sample",
                            "-vf", filter, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"});
        return p.waitForStarted();
    };
    if (!receive(a, normal) || !receive(b, vertical) || (testMonitor && !receive(c, studio))) return 5;
    QThread::msleep(800);
    if (!normal.start() || !vertical.start()) return 6;
    if (testMonitor && !studio.start()) return 16;
    QList<StreamTarget *> targets{&normal, &vertical, &studio};
    Remote monitor(portrait, [&] { return targets; });
    QTimer poll;
    if (testMonitor) {
        if (!monitor.start(QHostAddress::LocalHost, 0)) return 12;
        printf("MONITOR %s %s\n", qPrintable(monitor.url()), qPrintable(monitor.pin()));
        fflush(stdout);
        QTimer::singleShot(120000, &app, [&] { app.exit(13); });
        QObject::connect(&poll, &QTimer::timeout, &app, [&] {
            const auto stop = qEnvironmentVariable("JVERA_TEST_STOP");
            if (QFile::exists(stop + ".renew") && QFile::remove(stop + ".renew")) {
                monitor.renewPin();
                printf("RENEWED %s\n", qPrintable(monitor.pin()));
                fflush(stdout);
            }
            if (QFile::exists(stop + ".remove") && targets.contains(&studio)) {
                if (!studio.isLive() || !vertical.isLive()) app.exit(17);
                studio.stop();
                targets.removeOne(&studio);
            }
            if (QFile::exists(stop + ".disable")) monitor.stop();
            if (!QFile::exists(stop)) return;
            poll.stop();
            monitor.stop();
            normal.stop();
            vertical.stop();
            QTimer::singleShot(2500, &app, &QCoreApplication::quit);
        });
        poll.start(200);
    } else {
        QTimer::singleShot(2400, &app, [&] { portrait.setPan(50); });
        QTimer::singleShot(4000, &app, [&] { portrait.setPan(100); });
        QTimer::singleShot(6000, &app, [&] {
            if (!normal.isLive() || !vertical.isLive() || normal.usesSharedObsEncoders()) {
                app.exit(7);
                return;
            }
            normal.stop();
            vertical.stop();
        });
        QTimer::singleShot(9000, &app, [&] {
            app.exit(normal.state() == StreamState::Stopped && vertical.state() == StreamState::Stopped ? 0 : 8);
        });
    }
    int result = app.exec();
    obs_remove_main_render_callback(bars, nullptr);
    if (result) return result;
    a.waitForFinished(2000);
    b.waitForFinished(2000);
    auto rgb = b.readAllStandardOutput();
    qInfo() << "Vertical RGB:" << rgb.toHex();
    if (testMonitor) {
        c.waitForFinished(2000);
        auto allPositions = [](const QByteArray &frames) {
            bool seen[3]{};
            for (int i = 0; i < frames.size(); ++i)
                if (static_cast<unsigned char>(frames[i]) > 180) seen[i%3] = true;
            return seen[0] && seen[1] && seen[2];
        };
        const auto horizontal = a.readAllStandardOutput();
        if (horizontal.isEmpty() || studio.state() != StreamState::Stopped) return 18;
        for (auto component : horizontal)
            if (static_cast<unsigned char>(component) > 180) return 19;
        return allPositions(rgb) && allPositions(c.readAllStandardOutput()) ? 0 : 14;
    }
    int next = 0;
    for (int i = 0; i + 2 < rgb.size() && next < 3; i += 3)
        if (static_cast<unsigned char>(rgb[i + next]) > 180) ++next;
    if (next != 3 || a.readAllStandardOutput().isEmpty()) return 9;

    // The local receiver has closed. A retry should identify a connection
    // problem without disclosing the stream key or blaming the OBS account.
    QObject::connect(&normal, &StreamTarget::stateChanged, &app, [&](StreamState state) {
        if (state == StreamState::Error) app.quit();
    });
    if (!normal.start()) return 10;
    QTimer::singleShot(8000, &app, &QCoreApplication::quit);
    app.exec();
    const auto &last = normal.telemetry();
    return last.state == StreamState::Error && last.lastErrorTitle.contains("conectar") &&
           !last.lastErrorDetail.contains(cfg.streamKey) ? 0 : 11;
}

int main(int argc, char **argv)
{
    QCoreApplication app(argc, argv);
    if (!AddDllDirectory(QDir::toNativeSeparators(QDir::currentPath()).toStdWString().c_str())) return 1;
    QCoreApplication::addLibraryPath(QDir::currentPath());
    QTemporaryDir tmp;
    if (!tmp.isValid() || !obs_startup("en-US", tmp.path().toUtf8(), nullptr)) return 1;
    int result = checkBackups(tmp.filePath("channels.json")) ? run(app) : 15;
    obs_shutdown();
    return result;
}
