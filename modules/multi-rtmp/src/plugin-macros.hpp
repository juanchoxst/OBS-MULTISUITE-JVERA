#pragma once

#include <obs-module.h>
#include <string>

#ifndef IGLESIA_PLUGIN_NAME
#define IGLESIA_PLUGIN_NAME "iglesia-multi-rtmp"
#endif

#ifndef IGLESIA_PLUGIN_VERSION
#define IGLESIA_PLUGIN_VERSION "0.1.0"
#endif

// En GitHub Actions se inyecta automaticamente con el repositorio real (owner/repo)
#ifndef IGLESIA_GITHUB_REPO
#define IGLESIA_GITHUB_REPO "juanchoxst/OBS-MULTISUITE-JVERA"
#endif

namespace iglesia {

inline void logInfo(const std::string &msg)
{
    blog(LOG_INFO, "[%s] %s", IGLESIA_PLUGIN_NAME, msg.c_str());
}

inline void logWarn(const std::string &msg)
{
    blog(LOG_WARNING, "[%s] %s", IGLESIA_PLUGIN_NAME, msg.c_str());
}

inline void logError(const std::string &msg)
{
    blog(LOG_ERROR, "[%s] %s", IGLESIA_PLUGIN_NAME, msg.c_str());
}

} // namespace iglesia
