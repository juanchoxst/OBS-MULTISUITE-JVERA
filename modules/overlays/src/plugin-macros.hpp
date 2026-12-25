#pragma once

#include <obs-module.h>
#include <string>

#ifndef JVERA_OVERLAYS_NAME
#define JVERA_OVERLAYS_NAME "jvera-overlays"
#endif

#ifndef JVERA_OVERLAYS_VERSION
#define JVERA_OVERLAYS_VERSION "0.2.0"
#endif

namespace jvera::overlays {

inline void logInfo(const std::string &msg)
{
    blog(LOG_INFO, "[%s] %s", JVERA_OVERLAYS_NAME, msg.c_str());
}

inline void logWarn(const std::string &msg)
{
    blog(LOG_WARNING, "[%s] %s", JVERA_OVERLAYS_NAME, msg.c_str());
}

inline void logError(const std::string &msg)
{
    blog(LOG_ERROR, "[%s] %s", JVERA_OVERLAYS_NAME, msg.c_str());
}

} // namespace jvera::overlays
