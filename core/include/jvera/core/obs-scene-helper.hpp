#pragma once

#include <jvera/core/display-manager.hpp>
#include <obs-frontend-api.h>
#include <obs.h>

#include <QJsonObject>
#include <QString>
#include <QUrl>

namespace jvera::core {

enum class ObsLayerPresence {
    Missing = 0,
    InOtherSceneOnly,
    HiddenInCurrentScene,
    ActiveInCurrentScene
};

struct ObsLayerStatus {
    ObsLayerPresence presence = ObsLayerPresence::Missing;
    QString currentSceneName;
    int totalScenes = 0;
    int scenesWithLayer = 0;
    bool visibleInCurrent = false;
};

struct ObsAttachResult {
    bool ok = false;
    QString error;
    int width = 1920;
    int height = 1080;
    int fps = 60;
    int addedCount = 0;
    int updatedScenes = 0;
    QString resolutionLabel;
};

namespace detail {

inline bool isMatchingJveraBrowserSource(obs_source_t *src,
                                         const char *canonicalName,
                                         const QString &expectedUrlSuffix)
{
    if (!src) return false;
    const char *id = obs_source_get_id(src);
    if (!id || QString::fromUtf8(id) != QStringLiteral("browser_source")) {
        return false;
    }
    const char *name = obs_source_get_name(src);
    if (name && canonicalName && QString::fromUtf8(name) == QString::fromUtf8(canonicalName)) {
        return true;
    }
    if (expectedUrlSuffix.isEmpty()) return false;
    obs_data_t *s = obs_source_get_settings(src);
    if (!s) return false;
    const char *rawUrl = obs_data_get_string(s, "url");
    const QString urlStr = rawUrl ? QString::fromUtf8(rawUrl).trimmed() : QString();
    obs_data_release(s);

    const QUrl u(urlStr);
    if (!u.isValid()) return false;
    const QString host = u.host().toLower();
    const bool isLocal = (host == QStringLiteral("127.0.0.1") ||
                          host == QStringLiteral("localhost") ||
                          host == QStringLiteral("::1"));
    return isLocal && u.path().endsWith(expectedUrlSuffix, Qt::CaseInsensitive);
}

struct SceneScanCtx {
    const char *canonicalName = nullptr;
    QString expectedUrlSuffix;
    bool found = false;
    bool visible = false;
};

inline bool scanSceneItemCb(obs_scene_t *, obs_sceneitem_t *item, void *param)
{
    auto *ctx = static_cast<SceneScanCtx *>(param);
    if (!ctx || !item) return true;
    obs_source_t *src = obs_sceneitem_get_source(item);
    if (isMatchingJveraBrowserSource(src, ctx->canonicalName, ctx->expectedUrlSuffix)) {
        ctx->found = true;
        if (obs_sceneitem_visible(item)) {
            ctx->visible = true;
        }
    }
    return true;
}

} // namespace detail

// Inspecciona con precisión si la capa está activa y visible en la escena ACTUAL de OBS,
// oculta (ojito apagado), presente solo en otras escenas, o faltante (también detecta fuentes creadas manualmente).
inline ObsLayerStatus inspectBrowserLayerInObs(const char *canonicalSourceName, const QString &expectedUrlSuffix)
{
    ObsLayerStatus st;

    if (obs_source_t *curSceneSrc = obs_frontend_get_current_scene()) {
        const char *scName = obs_source_get_name(curSceneSrc);
        if (scName) st.currentSceneName = QString::fromUtf8(scName);
        if (obs_scene_t *curSc = obs_scene_from_source(curSceneSrc)) {
            detail::SceneScanCtx ctx{canonicalSourceName, expectedUrlSuffix, false, false};
            obs_scene_enum_items(curSc, &detail::scanSceneItemCb, &ctx);
            if (ctx.found) {
                st.visibleInCurrent = ctx.visible;
                st.presence = ctx.visible ? ObsLayerPresence::ActiveInCurrentScene
                                          : ObsLayerPresence::HiddenInCurrentScene;
            }
        }
        obs_source_release(curSceneSrc);
    }

    struct obs_frontend_source_list scenes = {};
    obs_frontend_get_scenes(&scenes);
    st.totalScenes = static_cast<int>(scenes.sources.num);
    for (size_t i = 0; i < scenes.sources.num; ++i) {
        obs_scene_t *sc = obs_scene_from_source(scenes.sources.array[i]);
        if (!sc) continue;
        detail::SceneScanCtx ctx{canonicalSourceName, expectedUrlSuffix, false, false};
        obs_scene_enum_items(sc, &detail::scanSceneItemCb, &ctx);
        if (ctx.found) {
            st.scenesWithLayer++;
        }
    }
    obs_frontend_source_list_free(&scenes);

    if (st.presence == ObsLayerPresence::Missing && st.scenesWithLayer > 0) {
        st.presence = ObsLayerPresence::InOtherSceneOnly;
    }
    return st;
}

inline QString obsLayerPresenceToString(ObsLayerPresence p)
{
    switch (p) {
    case ObsLayerPresence::ActiveInCurrentScene: return QStringLiteral("active");
    case ObsLayerPresence::HiddenInCurrentScene: return QStringLiteral("hidden");
    case ObsLayerPresence::InOtherSceneOnly:     return QStringLiteral("other_scene");
    case ObsLayerPresence::Missing:              return QStringLiteral("missing");
    }
    return QStringLiteral("missing");
}

inline QJsonObject obsLayerStatusToJson(const ObsLayerStatus &st)
{
    return QJsonObject{
        {QStringLiteral("presence"), obsLayerPresenceToString(st.presence)},
        {QStringLiteral("currentScene"), st.currentSceneName},
        {QStringLiteral("totalScenes"), st.totalScenes},
        {QStringLiteral("scenesWithLayer"), st.scenesWithLayer},
        {QStringLiteral("visibleInCurrent"), st.visibleInCurrent}
    };
}

// Crea o actualiza la Fuente de Navegador, la coloca ARRIBA DE TODO en la escena,
// enciende el ojito (visible=true), la ajusta al lienzo exacto y la bloquea.
inline ObsAttachResult attachBrowserLayerToObs(const char *sourceName,
                                               const QString &url,
                                               bool allScenes,
                                               const QString &resolutionMode = QStringLiteral("auto"))
{
    ObsAttachResult res;
    const auto canvas = detectObsCanvasInfo();
    const QSize targetSz = resolveTargetResolution(resolutionMode, canvas);
    const int targetFps = qBound(30, canvas.fps, 60);

    res.width = targetSz.width();
    res.height = targetSz.height();
    res.fps = targetFps;
    res.resolutionLabel = formatResolutionBadge(targetSz.width(), targetSz.height());

    obs_source_t *browserSrc = obs_get_source_by_name(sourceName);
    if (browserSrc) {
        const char *id = obs_source_get_id(browserSrc);
        if (!id || QString::fromUtf8(id) != QStringLiteral("browser_source")) {
            obs_source_release(browserSrc);
            res.error = QStringLiteral("Ya existe una fuente llamada '%1' en OBS que no es una Fuente de Navegador. Renómbrala o elimínala primero.")
                            .arg(QString::fromUtf8(sourceName));
            return res;
        }
        obs_data_t *s = obs_source_get_settings(browserSrc);
        obs_data_set_string(s, "url", url.toUtf8().constData());
        obs_data_set_int(s, "width", targetSz.width());
        obs_data_set_int(s, "height", targetSz.height());
        obs_data_set_bool(s, "fps_custom", true);
        obs_data_set_int(s, "fps", targetFps);
        obs_source_update(browserSrc, s);
        obs_data_release(s);
    } else {
        obs_data_t *s = obs_data_create();
        obs_data_set_string(s, "url", url.toUtf8().constData());
        obs_data_set_int(s, "width", targetSz.width());
        obs_data_set_int(s, "height", targetSz.height());
        obs_data_set_bool(s, "fps_custom", true);
        obs_data_set_int(s, "fps", targetFps);
        obs_data_set_bool(s, "reroute_audio", false);
        obs_data_set_bool(s, "shutdown", false);
        obs_data_set_bool(s, "restart_when_active", false);
        browserSrc = obs_source_create("browser_source", sourceName, s, nullptr);
        obs_data_release(s);
    }

    if (!browserSrc) {
        res.error = QStringLiteral("OBS no pudo crear la Fuente de Navegador (browser_source). Copia la URL manualmente desde '🔗 IPs y Enlaces'.");
        return res;
    }

    auto attachScene = [&](obs_scene_t *sc) {
        if (!sc) return;
        obs_sceneitem_t *item = obs_scene_find_source(sc, sourceName);
        if (!item) {
            item = obs_scene_add(sc, browserSrc);
            if (item) res.addedCount++;
        }
        if (item) {
            vec2 pos{0.0f, 0.0f};
            vec2 bounds{static_cast<float>(canvas.baseWidth), static_cast<float>(canvas.baseHeight)};
            obs_sceneitem_set_pos(item, &pos);
            obs_sceneitem_set_rot(item, 0.0f);
            obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_INNER);
            obs_sceneitem_set_bounds_alignment(item, OBS_ALIGN_CENTER);
            obs_sceneitem_set_bounds(item, &bounds);
            obs_sceneitem_set_visible(item, true);                 // Garantiza ojito ENCENDIDO
            obs_sceneitem_set_order(item, OBS_ORDER_MOVE_TOP);     // Garantiza estar ENCIMA de cámaras/videos
            obs_sceneitem_set_locked(item, true);
            res.updatedScenes++;
        }
    };

    if (allScenes) {
        struct obs_frontend_source_list scenes = {};
        obs_frontend_get_scenes(&scenes);
        for (size_t i = 0; i < scenes.sources.num; ++i) {
            if (obs_scene_t *sc = obs_scene_from_source(scenes.sources.array[i])) {
                attachScene(sc);
            }
        }
        obs_frontend_source_list_free(&scenes);
    } else {
        obs_source_t *curSrc = obs_frontend_get_current_scene();
        if (!curSrc) {
            obs_source_release(browserSrc);
            res.error = QStringLiteral("No hay una escena activa seleccionada en OBS Studio.");
            return res;
        }
        if (obs_scene_t *curSc = obs_scene_from_source(curSrc)) {
            attachScene(curSc);
        }
        obs_source_release(curSrc);
    }

    obs_source_release(browserSrc);
    res.ok = (res.updatedScenes > 0);
    if (!res.ok && res.error.isEmpty()) {
        res.error = QStringLiteral("No se encontró ninguna escena válida en OBS.");
    }
    return res;
}

} // namespace jvera::core
