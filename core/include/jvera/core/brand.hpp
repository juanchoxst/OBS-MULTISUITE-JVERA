#pragma once

#include <obs-module.h>
#include <util/bmem.h>

#include <QColor>
#include <QFile>
#include <QFont>
#include <QLinearGradient>
#include <QPainter>
#include <QPen>
#include <QPixmap>
#include <QString>

namespace jvera::core {

// Carga el ícono oficial JV desde data del módulo OBS (con fallback vectorial HiDPI garantizado)
inline QPixmap loadBrandPixmap(const char *moduleRelativePath = "jvera-icon.png", int size = 32)
{
    const qreal dpr = 2.0;
    const int px = static_cast<int>(size * dpr);

    if (moduleRelativePath && moduleRelativePath[0] != '\0') {
        if (char *rawPath = obs_module_file(moduleRelativePath)) {
            const QString filePath = QString::fromUtf8(rawPath);
            bfree(rawPath);
            if (QFile::exists(filePath)) {
                QPixmap loaded(filePath);
                if (!loaded.isNull()) {
                    QPixmap scaled = loaded.scaled(px, px, Qt::KeepAspectRatio, Qt::SmoothTransformation);
                    scaled.setDevicePixelRatio(dpr);
                    return scaled;
                }
            }
        }
    }

    QPixmap pm(px, px);
    pm.setDevicePixelRatio(dpr);
    pm.fill(Qt::transparent);

    QPainter p(&pm);
    p.setRenderHint(QPainter::Antialiasing, true);

    const QRectF bounds(1.0, 1.0, size - 2.0, size - 2.0);
    const qreal radius = size * 0.26;
    QLinearGradient bg(bounds.topLeft(), bounds.bottomRight());
    bg.setColorAt(0.0, QColor(QStringLiteral("#2563EB")));
    bg.setColorAt(0.55, QColor(QStringLiteral("#0EA5E9")));
    bg.setColorAt(1.0, QColor(QStringLiteral("#F59E0B")));
    p.setPen(QPen(QColor(255, 255, 255, 55), 1.0));
    p.setBrush(bg);
    p.drawRoundedRect(bounds, radius, radius);

    QFont f(QStringLiteral("Segoe UI"), static_cast<int>(size * 0.38), QFont::Black);
    p.setFont(f);
    p.setPen(Qt::white);
    p.drawText(bounds, Qt::AlignCenter, QStringLiteral("JV"));
    return pm;
}

} // namespace jvera::core
