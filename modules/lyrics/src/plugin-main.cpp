#include "lyrics-server.hpp"
#include "plugin-macros.hpp"
#include "ui/lyrics-dock.hpp"

#include <obs-frontend-api.h>
#include <obs-module.h>

#include <QMainWindow>
#include <QMetaObject>
#include <QPointer>
#include <mutex>

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE(JVERA_LYRICS_NAME, "es-ES")

namespace {

constexpr const char *kLyricsDockId = "jvera_lyrics_projection_dock";
std::mutex g_serverMtx;
QPointer<jvera::lyrics::LyricsServer> g_server;
QPointer<jvera::lyrics::ui::LyricsDock> g_dock;

obs_hotkey_id g_nextHk = OBS_INVALID_HOTKEY_ID;
obs_hotkey_id g_prevHk = OBS_INVALID_HOTKEY_ID;
obs_hotkey_id g_toggleHk = OBS_INVALID_HOTKEY_ID;

QPointer<jvera::lyrics::LyricsServer> getServerSafe()
{
    std::lock_guard<std::mutex> lk(g_serverMtx);
    return g_server;
}

void onNextHk(void *, obs_hotkey_id, obs_hotkey_t *, bool pressed)
{
    if (!pressed) return;
    QPointer<jvera::lyrics::LyricsServer> srv = getServerSafe();
    if (!srv) return;
    QMetaObject::invokeMethod(srv.data(), [srv]() { if (srv) srv->stepSlide(1); }, Qt::QueuedConnection);
}

void onPrevHk(void *, obs_hotkey_id, obs_hotkey_t *, bool pressed)
{
    if (!pressed) return;
    QPointer<jvera::lyrics::LyricsServer> srv = getServerSafe();
    if (!srv) return;
    QMetaObject::invokeMethod(srv.data(), [srv]() { if (srv) srv->stepSlide(-1); }, Qt::QueuedConnection);
}

void onToggleHk(void *, obs_hotkey_id, obs_hotkey_t *, bool pressed)
{
    if (!pressed) return;
    QPointer<jvera::lyrics::LyricsServer> srv = getServerSafe();
    if (!srv) return;
    QMetaObject::invokeMethod(srv.data(), [srv]() { if (srv) srv->toggleLive(); }, Qt::QueuedConnection);
}

void onSaveHotkeys(obs_data_t *save_data, bool saving, void *)
{
    auto sync = [&](obs_hotkey_id hk, const char *key) {
        if (hk == OBS_INVALID_HOTKEY_ID) return;
        if (saving) {
            obs_data_array_t *arr = obs_hotkey_save(hk);
            obs_data_set_array(save_data, key, arr);
            obs_data_array_release(arr);
        } else {
            obs_data_array_t *arr = obs_data_get_array(save_data, key);
            obs_hotkey_load(hk, arr);
            obs_data_array_release(arr);
        }
    };
    sync(g_nextHk, "jvera_lyrics_next");
    sync(g_prevHk, "jvera_lyrics_prev");
    sync(g_toggleHk, "jvera_lyrics_toggle");
}

void onFrontendEvent(enum obs_frontend_event event, void *)
{
    QPointer<jvera::lyrics::LyricsServer> srv = getServerSafe();
    if (!srv) return;
    if (event == OBS_FRONTEND_EVENT_EXIT || event == OBS_FRONTEND_EVENT_SCRIPTING_SHUTDOWN) {
        srv->stop();
        srv->releaseProjectorSources();
    } else if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CLEANUP ||
               event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGING) {
        srv->releaseProjectorSources();
    } else if (event == OBS_FRONTEND_EVENT_FINISHED_LOADING ||
               event == OBS_FRONTEND_EVENT_SCENE_CHANGED ||
               event == OBS_FRONTEND_EVENT_SCENE_LIST_CHANGED ||
               event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGED) {
        QMetaObject::invokeMethod(srv.data(), [srv]() {
            if (srv) srv->onObsFrontendStateChanged();
        }, Qt::QueuedConnection);
    }
}

} // namespace

const char *obs_module_name(void) { return obs_module_text("Plugin.Name"); }
const char *obs_module_description(void) { return obs_module_text("Plugin.Description"); }

bool obs_module_load(void)
{
    jvera::lyrics::logInfo(std::string("Cargando JVERA Letras & Proyección v") + JVERA_LYRICS_VERSION);

    auto *srv = new jvera::lyrics::LyricsServer(nullptr);
    {
        std::lock_guard<std::mutex> lk(g_serverMtx);
        g_server = srv;
    }
    if (srv->isServerEnabled()) {
        srv->start();
    }

    auto *mainWin = static_cast<QMainWindow *>(obs_frontend_get_main_window());
    if (mainWin) {
        g_dock = new jvera::lyrics::ui::LyricsDock(srv, mainWin);
        if (!obs_frontend_add_dock_by_id(kLyricsDockId, obs_module_text("Dock.Title"), g_dock.data())) {
            jvera::lyrics::logWarn("No se pudo registrar el Dock de Letras; liberando widget huérfano.");
            delete g_dock.data();
            g_dock = nullptr;
        }
        obs_frontend_add_event_callback(onFrontendEvent, nullptr);
        obs_frontend_add_save_callback(onSaveHotkeys, nullptr);

        g_nextHk = obs_hotkey_register_frontend("jvera_lyrics_next", "JVERA Letras: Siguiente Estrofa", onNextHk, nullptr);
        g_prevHk = obs_hotkey_register_frontend("jvera_lyrics_prev", "JVERA Letras: Estrofa Anterior", onPrevHk, nullptr);
        g_toggleHk = obs_hotkey_register_frontend("jvera_lyrics_toggle", "JVERA Letras: Mostrar / Ocultar en Aire", onToggleHk, nullptr);
    }
    return true;
}

void obs_module_unload(void)
{
    obs_frontend_remove_event_callback(onFrontendEvent, nullptr);
    obs_frontend_remove_save_callback(onSaveHotkeys, nullptr);

    if (g_nextHk != OBS_INVALID_HOTKEY_ID) { obs_hotkey_unregister(g_nextHk); g_nextHk = OBS_INVALID_HOTKEY_ID; }
    if (g_prevHk != OBS_INVALID_HOTKEY_ID) { obs_hotkey_unregister(g_prevHk); g_prevHk = OBS_INVALID_HOTKEY_ID; }
    if (g_toggleHk != OBS_INVALID_HOTKEY_ID) { obs_hotkey_unregister(g_toggleHk); g_toggleHk = OBS_INVALID_HOTKEY_ID; }

    jvera::lyrics::LyricsServer *srvToDelete = nullptr;
    {
        std::lock_guard<std::mutex> lk(g_serverMtx);
        srvToDelete = g_server.data();
        g_server = nullptr;
    }

    obs_frontend_remove_dock(kLyricsDockId);
    g_dock = nullptr;

    if (srvToDelete) {
        srvToDelete->stop();
        delete srvToDelete;
    }
    jvera::lyrics::logInfo("Módulo JVERA Letras descargado limpiamente.");
}
