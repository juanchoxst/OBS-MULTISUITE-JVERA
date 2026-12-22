#include "plugin-macros.hpp"
#include "stream-manager.hpp"
#include "ui/multi-rtmp-dock.hpp"

#include <obs-frontend-api.h>
#include <obs-module.h>

#include <QMainWindow>
#include <QPointer>

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE(IGLESIA_PLUGIN_NAME, "es-ES")

namespace {

constexpr const char *kDockId = "iglesia_multi_rtmp_dock";
QPointer<iglesia::StreamManager> g_manager;
QPointer<iglesia::ui::MultiRtmpDock> g_dock;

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
        g_manager->onObsStreamingStopping();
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
    iglesia::logInfo(std::string("Cargando modulo v") + IGLESIA_PLUGIN_VERSION);

    auto *mainWin = static_cast<QMainWindow *>(obs_frontend_get_main_window());
    if (!mainWin) {
        iglesia::logWarn("No se detecto ventana principal de OBS; se omitio el registro del Dock.");
        return true;
    }

    // Propiedad explicita del plugin para evitar doble liberacion al cerrar Qt/OBS
    g_manager = new iglesia::StreamManager(nullptr);
    g_dock = new iglesia::ui::MultiRtmpDock(g_manager, mainWin);

    obs_frontend_add_dock_by_id(kDockId, obs_module_text("Dock.Title"), g_dock.data());
    obs_frontend_add_event_callback(onObsFrontendEvent, nullptr);

    iglesia::logInfo("Dock nativo 'IglesiaStream • Multi-RTMP' registrado correctamente.");
    return true;
}

void obs_module_unload(void)
{
    obs_frontend_remove_event_callback(onObsFrontendEvent, nullptr);

    if (g_manager) {
        g_manager->onObsShutdown();
    }

    obs_frontend_remove_dock(kDockId);
    g_dock = nullptr;

    if (g_manager) {
        delete g_manager.data();
        g_manager = nullptr;
    }

    iglesia::logInfo("Modulo descargado limpiamente.");
}
