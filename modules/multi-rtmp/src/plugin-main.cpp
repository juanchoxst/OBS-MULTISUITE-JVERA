#include "plugin-macros.hpp"
#include "portrait.hpp"
#include "stream-manager.hpp"
#include "ui/multi-rtmp-dock.hpp"

#include <obs-frontend-api.h>
#include <obs-module.h>

#include <QMainWindow>
#include <QMetaObject>
#include <QPointer>
#include <mutex>

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE(IGLESIA_PLUGIN_NAME, "es-ES")

namespace {

constexpr const char *kDockId = "iglesia_multi_rtmp_dock";
std::mutex g_managerMtx;
QPointer<iglesia::StreamManager> g_manager;
QPointer<iglesia::ui::MultiRtmpDock> g_dock;

obs_hotkey_id g_startAllHotkey = OBS_INVALID_HOTKEY_ID;
obs_hotkey_id g_stopAllHotkey = OBS_INVALID_HOTKEY_ID;

void onStartAllHotkey(void *, obs_hotkey_id, obs_hotkey_t *, bool pressed)
{
    if (!pressed)
        return;
    QPointer<iglesia::StreamManager> mgr;
    {
        std::lock_guard<std::mutex> lk(g_managerMtx);
        mgr = g_manager;
    }
    if (!mgr) return;
    QMetaObject::invokeMethod(mgr.data(), [mgr]() {
        if (mgr)
            mgr->startAll();
    }, Qt::QueuedConnection);
}

void onStopAllHotkey(void *, obs_hotkey_id, obs_hotkey_t *, bool pressed)
{
    if (!pressed)
        return;
    QPointer<iglesia::StreamManager> mgr;
    {
        std::lock_guard<std::mutex> lk(g_managerMtx);
        mgr = g_manager;
    }
    if (!mgr) return;
    QMetaObject::invokeMethod(mgr.data(), [mgr]() {
        if (mgr && g_dock)
            g_dock->onStopAllClicked();
    }, Qt::QueuedConnection);
}

void onSaveHotkeys(obs_data_t *save_data, bool saving, void *)
{
    if (saving) {
        if (g_startAllHotkey != OBS_INVALID_HOTKEY_ID) {
            obs_data_array_t *arr = obs_hotkey_save(g_startAllHotkey);
            obs_data_set_array(save_data, "jvera_multirtmp_start_all", arr);
            obs_data_array_release(arr);
        }
        if (g_stopAllHotkey != OBS_INVALID_HOTKEY_ID) {
            obs_data_array_t *arr = obs_hotkey_save(g_stopAllHotkey);
            obs_data_set_array(save_data, "jvera_multirtmp_stop_all", arr);
            obs_data_array_release(arr);
        }
    } else {
        if (g_startAllHotkey != OBS_INVALID_HOTKEY_ID) {
            obs_data_array_t *arr = obs_data_get_array(save_data, "jvera_multirtmp_start_all");
            obs_hotkey_load(g_startAllHotkey, arr);
            obs_data_array_release(arr);
        }
        if (g_stopAllHotkey != OBS_INVALID_HOTKEY_ID) {
            obs_data_array_t *arr = obs_data_get_array(save_data, "jvera_multirtmp_stop_all");
            obs_hotkey_load(g_stopAllHotkey, arr);
            obs_data_array_release(arr);
        }
    }
}

void onObsFrontendEvent(enum obs_frontend_event event, void *)
{
    if (!g_manager)
        return;

    switch (event) {
    case OBS_FRONTEND_EVENT_FINISHED_LOADING:
        g_manager->loadConfig();
        break;
    case OBS_FRONTEND_EVENT_STREAMING_STARTED:
        g_manager->onObsStreamingStarted();
        break;
    case OBS_FRONTEND_EVENT_STREAMING_STOPPING:
        g_manager->onObsStreamingStopping(false);
        break;
    case OBS_FRONTEND_EVENT_STREAMING_STOPPED:
        g_manager->onObsStreamingStopping(true);
        break;
    case OBS_FRONTEND_EVENT_EXIT:
    case OBS_FRONTEND_EVENT_SCRIPTING_SHUTDOWN:
        g_manager->onObsShutdown();
        break;
    default:
        break;
    }
}

} // namespace

const char *obs_module_name(void)
{
    return obs_module_text("Plugin.Name");
}

const char *obs_module_description(void)
{
    return obs_module_text("Plugin.Description");
}

bool obs_module_load(void)
{
    iglesia::registerPortraitSource();
    iglesia::logInfo(std::string("Cargando módulo JVERA Multi-RTMP v") + IGLESIA_PLUGIN_VERSION);

    auto *mainWin = static_cast<QMainWindow *>(obs_frontend_get_main_window());
    if (!mainWin) {
        iglesia::logWarn("No se detectó ventana principal de OBS; se omitió el registro del Dock.");
        return true;
    }

    {
        std::lock_guard<std::mutex> lk(g_managerMtx);
        g_manager = new iglesia::StreamManager(nullptr);
    }
    g_dock = new iglesia::ui::MultiRtmpDock(g_manager, mainWin);

    if (!obs_frontend_add_dock_by_id(kDockId, obs_module_text("Dock.Title"), g_dock.data())) {
        iglesia::logWarn("No se pudo registrar el Dock 'JVERA Multi-RTMP'; liberando widget huérfano.");
        delete g_dock.data();
        g_dock = nullptr;
    }
    obs_frontend_add_event_callback(onObsFrontendEvent, nullptr);
    obs_frontend_add_save_callback(onSaveHotkeys, nullptr);

    g_startAllHotkey = obs_hotkey_register_frontend(
        "jvera_multirtmp_start_all",
        "JVERA Multi-RTMP: Iniciar Todos los Canales",
        onStartAllHotkey,
        nullptr);
    g_stopAllHotkey = obs_hotkey_register_frontend(
        "jvera_multirtmp_stop_all",
        "JVERA Multi-RTMP: Detener Todos los Canales",
        onStopAllHotkey,
        nullptr);

    iglesia::logInfo("Dock nativo 'JVERA Multi-RTMP' y atajos OBS registrados correctamente.");
    return true;
}

void obs_module_unload(void)
{
    obs_frontend_remove_event_callback(onObsFrontendEvent, nullptr);
    obs_frontend_remove_save_callback(onSaveHotkeys, nullptr);

    if (g_startAllHotkey != OBS_INVALID_HOTKEY_ID) {
        obs_hotkey_unregister(g_startAllHotkey);
        g_startAllHotkey = OBS_INVALID_HOTKEY_ID;
    }
    if (g_stopAllHotkey != OBS_INVALID_HOTKEY_ID) {
        obs_hotkey_unregister(g_stopAllHotkey);
        g_stopAllHotkey = OBS_INVALID_HOTKEY_ID;
    }

    iglesia::StreamManager *mgrToDelete = nullptr;
    {
        std::lock_guard<std::mutex> lk(g_managerMtx);
        mgrToDelete = g_manager.data();
        g_manager = nullptr;
    }

    if (mgrToDelete) {
        mgrToDelete->onObsShutdown();
    }

    obs_frontend_remove_dock(kDockId);
    g_dock = nullptr;

    delete mgrToDelete;

    iglesia::logInfo("Módulo JVERA Multi-RTMP descargado limpiamente.");
}
