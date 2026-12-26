#pragma once

#include <obs-module.h>
#include <string>

#ifndef JVERA_LYRICS_NAME
#define JVERA_LYRICS_NAME "jvera-lyrics"
#endif

#ifndef JVERA_LYRICS_VERSION
#define JVERA_LYRICS_VERSION "1.0.0"
#endif

namespace jvera::lyrics {

inline void logInfo(const std::string &msg)
{
    blog(LOG_INFO, "[%s] %s", JVERA_LYRICS_NAME, msg.c_str());
}

inline void logWarn(const std::string &msg)
{
    blog(LOG_WARNING, "[%s] %s", JVERA_LYRICS_NAME, msg.c_str());
}

inline void logError(const std::string &msg)
{
    blog(LOG_ERROR, "[%s] %s", JVERA_LYRICS_NAME, msg.c_str());
}

} // namespace jvera::lyrics
