#pragma once

#include <QNetworkAccessManager>
#include <QObject>
#include <QString>

namespace iglesia {

struct UpdateInfo {
    QString currentVersion;
    QString latestVersion;
    QString releaseTitle;
    QString releaseNotes;
    QString releasePageUrl;
    QString installerDownloadUrl;
    QString installerFileName;
    QString publishedDate;
    bool hasUpdate = false;
};

class UpdateChecker : public QObject {
    Q_OBJECT

public:
    explicit UpdateChecker(QObject *parent = nullptr);

    QString currentVersion() const;
    QString githubRepo() const;
    QString releasesPageUrl() const;
    bool isChecking() const { return checking_; }
    const UpdateInfo &lastResult() const { return lastResult_; }

    static bool isNewerVersion(const QString &remoteVer, const QString &localVer);

public slots:
    void checkForUpdates(bool manualRequest = false);

signals:
    void checkingStateChanged(bool checking);
    void updateAvailable(const iglesia::UpdateInfo &info, bool manualRequest);
    void upToDate(const QString &currentVersion, bool manualRequest);
    void checkFailed(const QString &humanReason, bool manualRequest);

private:
    QNetworkAccessManager nam_;
    UpdateInfo lastResult_;
    bool checking_ = false;
};

} // namespace iglesia
