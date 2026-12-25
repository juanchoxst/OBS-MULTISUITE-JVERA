#include "overlay-server.hpp"
#include "plugin-macros.hpp"
#include "ui/overlays-dock.hpp"

#include <obs-frontend-api.h>
#include <obs-module.h>

#include <QMainWindow>
#include <QMetaObject>
#include <QPointer>
#include <array>
#include <string>

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE(JVERA_OVERLAYS_NAME, "es-ES")

namespace {

constexpr const char *kOverlaysDockId = "jvera_overlays_studio_dock";
QPointer<jvera::overlays::OverlayServer> g_server;
QPointer<jvera::overlays::ui::OverlaysDock> g_dock;

obs_hotkey_id g_clearHotkey = OBS_INVALID_HOTKEY_ID;
std::array<obs_hotkey_id, 9> g_slotHotkeys = {
    OBS_INVALID_HOTKEY_ID, OBS_INVALID_HOTKEY_ID, OBS_INVALID_HOTKEY_ID,
    OBS_INVALID_HOTKEY_ID, OBS_INVALID_HOTKEY_ID, OBS_INVALID_HOTKEY_ID,
    OBS_INVALID_HOTKEY_ID, OBS_INVALID_HOTKEY_ID, OBS_INVALID_HOTKEY_ID
};

void onClearHotkey(void *, obs_hotkey_id, obs_hotkey_t *, bool pressed)
{
    if (!pressed || !g_server)
        return;
    QPointer<jvera::overlays::OverlayServer> srv = g_server;
    QMetaObject::invokeMethod(srv, [srv]() {
        if (srv) srv->hideAllItems();
    }, Qt::QueuedConnection);
}

void onSlotHotkey(void *data, obs_hotkey_id, obs_hotkey_t *, bool pressed)
{
    if (!pressed || !g_server)
        return;
    const int idx = static_cast<int>(reinterpret_cast<intptr_t>(data));
    QPointer<jvera::overlays::OverlayServer> srv = g_server;
    QMetaObject::invokeMethod(srv, [srv, idx]() {
        if (srv) srv->toggleSlotIndex(idx);
    }, Qt::QueuedConnection);
}

void onSaveCallback(obs_data_t *save_data, bool saving, void *)
{
    if (saving) {
        if (g_clearHotkey != OBS_INVALID_HOTKEY_ID) {
            obs_data_array_t *arr = obs_hotkey_save(g_clearHotkey);
            obs_data_set_array(save_data, "jvera_overlays_clear_all", arr);
            obs_data_array_release(arr);
        }
        for (int i = 0; i < 9; ++i) {
            if (g_slotHotkeys[i] != OBS_INVALID_HOTKEY_ID) {
                const std::string key = "jvera_overlays_slot_" + std::to_string(i + 1);
                obs_data_array_t *arr = obs_hotkey_save(g_slotHotkeys[i]);
                obs_data_set_array(save_data, key.c_str(), arr);
                obs_data_array_release(arr);
            }
        }
    } else {
        if (g_clearHotkey != OBS_INVALID_HOTKEY_ID) {
            obs_data_array_t *arr = obs_data_get_array(save_data, "jvera_overlays_clear_all");
            obs_hotkey_load(g_clearHotkey, arr);
            obs_data_array_release(arr);
        }
        for (int i = 0; i < 9; ++i) {
            if (g_slotHotkeys[i] != OBS_INVALID_HOTKEY_ID) {
                const std::string key = "jvera_overlays_slot_" + std::to_string(i + 1);
                obs_data_array_t *arr = obs_data_get_array(save_data, key.c_str());
                obs_hotkey_load(g_slotHotkeys[i], arr);
                obs_data_array_release(arr);
            }
        }
    }
}

void onFrontendEvent(enum obs_frontend_event event, void *)
{
    if (event == OBS_FRONTEND_EVENT_EXIT || event == OBS_FRONTEND_EVENT_SCRIPTING_SHUTDOWN) {
        if (g_server) {
            g_server->stop();
        }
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
    jvera::overlays::logInfo(std::string("Cargando modulo v") + JVERA_OVERLAYS_VERSION);

    g_server = new jvera::overlays::OverlayServer(nullptr);
    g_server->start();

    auto *mainWin = static_cast<QMainWindow *>(obs_frontend_get_main_window());
    if (mainWin) {
        g_dock = new jvera::overlays::ui::OverlaysDock(g_server, mainWin);
        obs_frontend_add_dock_by_id(kOverlaysDockId, obs_module_text("Dock.Title"), g_dock.data());
        obs_frontend_add_event_callback(onFrontendEvent, nullptr);
        obs_frontend_add_save_callback(onSaveCallback, nullptr);

        // Registrar atajos globales nativos en OBS (Ajustes > Atajos)
        g_clearHotkey = obs_hotkey_register_frontend(
            "jvera_overlays_clear_all",
            "JVERA Overlays: Ocultar Todos (Panico)",
            onClearHotkey,
            nullptr);

        for (int i = 0; i < 9; ++i) {
            const std::string id = "jvera_overlays_slot_" + std::to_string(i + 1);
            const std::string desc = "JVERA Overlays: Alternar Overlay #" + std::to_string(i + 1);
            g_slotHotkeys[i] = obs_hotkey_register_frontend(
                id.c_str(),
                desc.c_str(),
                onSlotHotkey,
                reinterpret_cast<void *>(static_cast<intptr_t>(i)));
        }
    }

    jvera::overlays::logInfo("JVERA Overlays Studio listo en " + g_server->studioLocalUrl().toStdString());
    return true;
}

void obs_module_unload(void)
{
    obs_frontend_remove_event_callback(onFrontendEvent, nullptr);
    obs_frontend_remove_save_callback(onSaveCallback, nullptr);

    if (g_clearHotkey != OBS_INVALID_HOTKEY_ID) {
        obs_hotkey_unregister(g_clearHotkey);
        g_clearHotkey = OBS_INVALID_HOTKEY_ID;
    }
    for (auto &hk : g_slotHotkeys) {
        if (hk != OBS_INVALID_HOTKEY_ID) {
            obs_hotkey_unregister(hk);
            hk = OBS_INVALID_HOTKEY_ID;
        }
    }

    obs_frontend_remove_dock(kOverlaysDockId);
    g_dock = nullptr;

    if (g_server) {
        g_server->stop();
        delete g_server.data();
        g_server = nullptr;
    }

    jvera::overlays::logInfo("Modulo descargado limpiamente.");
}
