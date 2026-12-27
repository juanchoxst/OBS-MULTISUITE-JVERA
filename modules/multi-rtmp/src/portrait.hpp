#pragma once

#include <obs-module.h>
#include <algorithm>
#include <cmath>

namespace iglesia {

struct PortraitFrame {
    uint32_t width, height;
    float scale, overflowX, overflowY, pan, goal;

    static PortraitFrame make(uint32_t w, uint32_t h, uint32_t baseW, uint32_t baseH, int position)
    {
        const float k = std::max(float(w) / baseW, float(h) / baseH);
        const float initial = float(position) / 100.f;
        return {w, h, k, baseW * k - w, baseH * k - h, initial, initial};
    }
};

// A private source draws the program texture in a separate view. All updates
// and draws for video sources run on the graphics thread.
inline void registerPortraitSource()
{
    obs_source_info info{};
    info.id = "jvera_portrait_program";
    info.type = OBS_SOURCE_TYPE_INPUT;
    info.output_flags = OBS_SOURCE_VIDEO | OBS_SOURCE_CUSTOM_DRAW | OBS_SOURCE_CAP_DISABLED;
    info.get_name = [](void *) { return "JVERA Vertical"; };
    info.create = [](obs_data_t *s, obs_source_t *) -> void * {
        return new PortraitFrame(PortraitFrame::make(
            uint32_t(obs_data_get_int(s, "width")), uint32_t(obs_data_get_int(s, "height")),
            uint32_t(obs_data_get_int(s, "baseW")), uint32_t(obs_data_get_int(s, "baseH")),
            int(obs_data_get_int(s, "pan"))));
    };
    info.destroy = [](void *p) { delete static_cast<PortraitFrame *>(p); };
    info.get_width = [](void *p) { return static_cast<PortraitFrame *>(p)->width; };
    info.get_height = [](void *p) { return static_cast<PortraitFrame *>(p)->height; };
    info.update = [](void *p, obs_data_t *s) {
        static_cast<PortraitFrame *>(p)->goal = float(obs_data_get_int(s, "pan")) / 100.f;
    };
    info.video_tick = [](void *p, float seconds) {
        // Smooth irregular Wi-Fi input at the program frame rate.
        auto &f = *static_cast<PortraitFrame *>(p);
        f.pan += (f.goal - f.pan) * (1.f - std::exp(-seconds * 15.f));
        if (std::abs(f.pan - f.goal) * f.overflowX < .5f) f.pan = f.goal;
    };
    info.video_render = [](void *p, gs_effect_t *) {
        const auto &frame = *static_cast<PortraitFrame *>(p);
        gs_matrix_push();
        gs_matrix_translate3f(-frame.overflowX * frame.pan, -frame.overflowY * .5f, 0.f);
        gs_matrix_scale3f(frame.scale, frame.scale, 1.f);
        obs_render_main_texture();
        gs_matrix_pop();
    };
    obs_register_source(&info);
}

inline video_t *createPortraitVideo(uint32_t w, uint32_t h, int pan,
                                    obs_view_t *&view, obs_source_t *&source)
{
    obs_video_info video{};
    if (!obs_get_video_info(&video) || !video.base_width || !video.base_height)
        return nullptr;
    auto *settings = obs_data_create();
    obs_data_set_int(settings, "width", w);
    obs_data_set_int(settings, "height", h);
    obs_data_set_int(settings, "baseW", video.base_width);
    obs_data_set_int(settings, "baseH", video.base_height);
    obs_data_set_int(settings, "pan", pan);
    source = obs_source_create_private("jvera_portrait_program", "JVERA Vertical", settings);
    obs_data_release(settings);
    if (!source) return nullptr;
    view = obs_view_create();
    if (!view) return nullptr;
    obs_view_set_source(view, 0, source);
    video.base_width = video.output_width = w;
    video.base_height = video.output_height = h;
    return obs_view_add2(view, &video);
}

} // namespace iglesia
