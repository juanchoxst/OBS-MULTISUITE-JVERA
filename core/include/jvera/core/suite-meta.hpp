#pragma once

#include <QString>

namespace jvera::core {

inline constexpr const char *kSuiteDisplayName = "JVERA OBS MultiSuite";
inline constexpr const char *kAuthorName = "Juan Vera — Juda Services";
inline constexpr const char *kAuthorShort = "Juan Vera · JudaServices.com";
inline constexpr const char *kWebsiteUrl = "https://judaservices.com";
inline constexpr const char *kDefaultGithubRepo = "juanchoxst/OBS-MULTISUITE-JVERA";

// Paleta unificada Obsidian Broadcast de toda la suite
inline constexpr const char *kBgBaseHex = "#111520";
inline constexpr const char *kBgCardHex = "#181E2C";
inline constexpr const char *kBorderHex = "#2A344B";
inline constexpr const char *kPrimaryBlueHex = "#2563EB";
inline constexpr const char *kCyanAccentHex = "#38BDF8";
inline constexpr const char *kGoldAccentHex = "#F59E0B";
inline constexpr const char *kLiveGreenHex = "#22C55E";
inline constexpr const char *kDangerRedHex = "#DC2626";

inline QString githubRepoUrl(const char *repoMacro = kDefaultGithubRepo)
{
    const QString repo = QString::fromUtf8(repoMacro ? repoMacro : kDefaultGithubRepo).trimmed();
    if (repo.isEmpty() || !repo.contains(QLatin1Char('/'))) {
        return QStringLiteral("https://github.com/juanchoxst/OBS-MULTISUITE-JVERA");
    }
    return QStringLiteral("https://github.com/%1").arg(repo);
}

} // namespace jvera::core
