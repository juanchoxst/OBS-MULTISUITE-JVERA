#pragma once

#include "platform-presets.hpp"
#include <jvera/core/brand.hpp>

#include <QColor>
#include <QFont>
#include <QLinearGradient>
#include <QPainter>
#include <QPainterPath>
#include <QPen>
#include <QPixmap>
#include <QPolygonF>
#include <QString>

namespace iglesia::ui {

inline QString formatUptime(qint64 totalSeconds)
{
    if (totalSeconds < 0)
        totalSeconds = 0;
    const qint64 h = totalSeconds / 3600;
    const qint64 m = (totalSeconds % 3600) / 60;
    const qint64 s = totalSeconds % 60;
    if (h > 0) {
        return QStringLiteral("%1:%2:%3")
            .arg(h, 2, 10, QChar('0'))
            .arg(m, 2, 10, QChar('0'))
            .arg(s, 2, 10, QChar('0'));
    }
    return QStringLiteral("%1:%2")
        .arg(m, 2, 10, QChar('0'))
        .arg(s, 2, 10, QChar('0'));
}

// Carga el logo oficial JV de JVERA OBS MultiSuite desde el núcleo compartido jvera::core
inline QPixmap loadJveraBrandPixmap(int size = 36)
{
    return jvera::core::loadBrandPixmap("jvera-icon.png", size);
}

// Dibuja iconos vectoriales nitidos con QPainter (cero dependencia de archivos PNG externos)
inline QPixmap createPlatformBadgePixmap(const QString &platformId, int size = 36)
{
    const auto preset = findPlatformPreset(platformId);
    const qreal dpr = 2.0;
    QPixmap pm(static_cast<int>(size * dpr), static_cast<int>(size * dpr));
    pm.setDevicePixelRatio(dpr);
    pm.fill(Qt::transparent);

    QPainter p(&pm);
    p.setRenderHint(QPainter::Antialiasing, true);

    const QRectF bounds(1.0, 1.0, size - 2.0, size - 2.0);
    const qreal radius = size * 0.28;

    QLinearGradient bg(bounds.topLeft(), bounds.bottomRight());
    bg.setColorAt(0.0, QColor(preset.colorHex));
    bg.setColorAt(1.0, QColor(preset.accentHex));
    p.setPen(Qt::NoPen);
    p.setBrush(bg);
    p.drawRoundedRect(bounds, radius, radius);

    p.setPen(Qt::NoPen);
    p.setBrush(Qt::white);

    const qreal cx = size * 0.5;
    const qreal cy = size * 0.5;

    if (platformId == QStringLiteral("youtube")) {
        // Triangulo Play limpio
        QPolygonF tri;
        tri << QPointF(cx - size * 0.14, cy - size * 0.19)
            << QPointF(cx - size * 0.14, cy + size * 0.19)
            << QPointF(cx + size * 0.21, cy);
        p.drawPolygon(tri);
    } else if (platformId == QStringLiteral("facebook")) {
        QFont f(QStringLiteral("Segoe UI"), static_cast<int>(size * 0.52), QFont::Black);
        p.setFont(f);
        p.setPen(Qt::white);
        p.drawText(bounds.adjusted(0, 1, 0, 0), Qt::AlignCenter, QStringLiteral("f"));
    } else if (platformId == QStringLiteral("instagram")) {
        QPen pen(Qt::white, size * 0.075);
        p.setPen(pen);
        p.setBrush(Qt::NoBrush);
        const qreal box = size * 0.48;
        p.drawRoundedRect(QRectF(cx - box * 0.5, cy - box * 0.5, box, box), size * 0.13, size * 0.13);
        p.drawEllipse(QPointF(cx, cy), size * 0.12, size * 0.12);
        p.setPen(Qt::NoPen);
        p.setBrush(Qt::white);
        p.drawEllipse(QPointF(cx + box * 0.28, cy - box * 0.28), size * 0.04, size * 0.04);
    } else if (platformId == QStringLiteral("tiktok")) {
        QPen pen(Qt::white, size * 0.085, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin);
        p.setPen(pen);
        p.setBrush(Qt::NoBrush);
        QPainterPath path;
        path.moveTo(cx + size * 0.04, cy - size * 0.22);
        path.lineTo(cx + size * 0.04, cy + size * 0.11);
        path.arcTo(QRectF(cx - size * 0.22, cy - size * 0.01, size * 0.26, size * 0.24), 0, -250);
        p.drawPath(path);
        QPainterPath flag;
        flag.moveTo(cx + size * 0.04, cy - size * 0.22);
        flag.quadTo(cx + size * 0.10, cy - size * 0.09, cx + size * 0.22, cy - size * 0.09);
        p.drawPath(flag);
    } else if (platformId == QStringLiteral("twitch")) {
        QPen pen(Qt::white, size * 0.075, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin);
        p.setPen(pen);
        p.setBrush(Qt::NoBrush);
        const qreal box = size * 0.44;
        p.drawRoundedRect(QRectF(cx - box * 0.5, cy - box * 0.54, box, box * 0.9), size * 0.08, size * 0.08);
        p.drawLine(QPointF(cx - size * 0.06, cy - size * 0.13), QPointF(cx - size * 0.06, cy + size * 0.01));
        p.drawLine(QPointF(cx + size * 0.09, cy - size * 0.13), QPointF(cx + size * 0.09, cy + size * 0.01));
    } else if (platformId == QStringLiteral("vimeo")) {
        QFont f(QStringLiteral("Segoe UI"), static_cast<int>(size * 0.48), QFont::Black);
        p.setFont(f);
        p.setPen(Qt::white);
        p.drawText(bounds, Qt::AlignCenter, QStringLiteral("v"));
    } else if (platformId == QStringLiteral("kick")) {
        QFont f(QStringLiteral("Segoe UI"), static_cast<int>(size * 0.48), QFont::Black);
        p.setFont(f);
        p.setPen(Qt::white);
        p.drawText(bounds, Qt::AlignCenter, QStringLiteral("K"));
    } else if (platformId == QStringLiteral("restream")) {
        // Dos flechas/nodos de distribucion multistream
        QPen pen(Qt::white, size * 0.07, Qt::SolidLine, Qt::RoundCap);
        p.setPen(pen);
        p.drawLine(QPointF(cx - size * 0.18, cy), QPointF(cx + size * 0.14, cy - size * 0.15));
        p.drawLine(QPointF(cx - size * 0.18, cy), QPointF(cx + size * 0.14, cy + size * 0.15));
        p.setPen(Qt::NoPen);
        p.setBrush(Qt::white);
        p.drawEllipse(QPointF(cx - size * 0.18, cy), size * 0.08, size * 0.08);
        p.drawEllipse(QPointF(cx + size * 0.16, cy - size * 0.15), size * 0.075, size * 0.075);
        p.drawEllipse(QPointF(cx + size * 0.16, cy + size * 0.15), size * 0.075, size * 0.075);
    } else {
        // Ondas de transmision RTMP / Iglesia
        p.setBrush(Qt::white);
        p.drawEllipse(QPointF(cx, cy + size * 0.04), size * 0.08, size * 0.08);
        QPen wave(Qt::white, size * 0.065, Qt::SolidLine, Qt::RoundCap);
        p.setPen(wave);
        p.setBrush(Qt::NoBrush);
        p.drawArc(QRectF(cx - size * 0.19, cy - size * 0.15, size * 0.38, size * 0.38), 35 * 16, 110 * 16);
        p.drawArc(QRectF(cx - size * 0.30, cy - size * 0.26, size * 0.60, size * 0.60), 35 * 16, 110 * 16);
    }

    return pm;
}

inline QString dockStyleSheet()
{
    return QStringLiteral(R"(
        QWidget#IglesiaMultiRtmpDock {
            background-color: #111520;
            color: #F1F5F9;
            font-family: "Segoe UI", "Inter", sans-serif;
            font-size: 11.5px;
        }
        QFrame#BrandStrip {
            background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #151E33, stop:1 #1A2236);
            border: 1px solid #2A3A5C;
            border-radius: 9px;
        }
        QFrame#BroadcastHeaderCard {
            background-color: #181E2C;
            border: 1px solid #2A344B;
            border-radius: 9px;
        }
        QLabel#HeaderTitle {
            font-size: 11.5px;
            font-weight: 700;
            color: #F8FAFC;
        }
        QLabel#HeaderSub {
            font-size: 10px;
            color: #94A3B8;
        }
        QProgressBar#UploadMeter {
            background-color: #0D1119;
            border: 1px solid #253047;
            border-radius: 3px;
            max-height: 5px;
            min-height: 5px;
            text-align: center;
        }
        QProgressBar#UploadMeter::chunk {
            background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #22C55E, stop:0.65 #38BDF8, stop:1 #2563EB);
            border-radius: 2px;
        }
        QPushButton#BtnStartAll {
            background-color: #16A34A;
            color: #FFFFFF;
            border: none;
            border-radius: 7px;
            padding: 5px 8px;
            font-size: 11px;
            font-weight: 700;
        }
        QPushButton#BtnStartAll:hover {
            background-color: #15803D;
        }
        QPushButton#BtnStartAll:disabled {
            background-color: #1F2E28;
            color: #64748B;
        }
        QPushButton#BtnStopAll {
            background-color: #DC2626;
            color: #FFFFFF;
            border: none;
            border-radius: 7px;
            padding: 5px 8px;
            font-size: 11px;
            font-weight: 700;
        }
        QPushButton#BtnStopAll:hover {
            background-color: #B91C1C;
        }
        QPushButton#BtnStopAll:disabled {
            background-color: #2E2025;
            color: #64748B;
        }
        QPushButton#BtnPrimary {
            background-color: #2563EB;
            color: #FFFFFF;
            border: none;
            border-radius: 7px;
            padding: 5px 9px;
            font-size: 11px;
            font-weight: 700;
        }
        QPushButton#BtnPrimary:hover {
            background-color: #1D4ED8;
        }
        QPushButton#BtnGhost {
            background-color: #1D2434;
            color: #CBD5E1;
            border: 1px solid #2F3B54;
            border-radius: 6px;
            padding: 4px 7px;
            font-size: 10.5px;
            font-weight: 600;
        }
        QPushButton#BtnGhost:hover {
            background-color: #273147;
            color: #FFFFFF;
        }
        QPushButton#BtnGhost:checked {
            background-color: #19345C;
            border-color: #38BDF8;
            color: #BAE6FD;
        }
        QCheckBox#SyncCheck {
            color: #CBD5E1;
            font-size: 10.5px;
            spacing: 5px;
        }
        QCheckBox#SyncCheck::indicator {
            width: 14px;
            height: 14px;
            border-radius: 3px;
            border: 1px solid #475569;
            background-color: #0D1119;
        }
        QCheckBox#SyncCheck::indicator:checked {
            background-color: #2563EB;
            border-color: #38BDF8;
        }
        QFrame#EmptyStateCard {
            background-color: #161C29;
            border: 1px dashed #334566;
            border-radius: 10px;
        }
        QScrollArea#CardScrollArea {
            border: none;
            background-color: transparent;
        }
        QWidget#CardScrollContent {
            background-color: transparent;
        }
    )");
}

inline QString wizardStyleSheet()
{
    return QStringLiteral(R"(
        QDialog#TargetWizardDialog {
            background-color: #111520;
            color: #F1F5F9;
            font-family: "Segoe UI", "Inter", sans-serif;
            font-size: 12px;
        }
        QLabel#WizardHeading {
            font-size: 17px;
            font-weight: 700;
            color: #FFFFFF;
        }
        QLabel#WizardSubheading {
            font-size: 12px;
            color: #94A3B8;
        }
        QFrame#StepBar {
            background-color: #181E2C;
            border: 1px solid #2A344B;
            border-radius: 10px;
        }
        QFrame#HelpBox {
            background-color: #15243D;
            border: 1px solid #284C80;
            border-radius: 9px;
        }
        QFrame#TipBox {
            background-color: #181F2E;
            border: 1px solid #2B364E;
            border-radius: 9px;
        }
        QFrame#SummaryBox {
            background-color: #132922;
            border: 1px solid #205946;
            border-radius: 10px;
        }
        QLineEdit, QComboBox, QSpinBox {
            background-color: #0C1018;
            color: #F8FAFC;
            border: 1px solid #334155;
            border-radius: 7px;
            padding: 8px 10px;
            font-size: 12px;
        }
        QLineEdit:focus, QComboBox:focus, QSpinBox:focus {
            border-color: #38BDF8;
        }
        QPushButton#WizardPrimaryBtn {
            background-color: #2563EB;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 9px 18px;
            font-weight: 700;
            font-size: 12px;
        }
        QPushButton#WizardPrimaryBtn:hover {
            background-color: #1D4ED8;
        }
        QPushButton#WizardSuccessBtn {
            background-color: #16A34A;
            color: #FFFFFF;
            border: none;
            border-radius: 8px;
            padding: 9px 20px;
            font-weight: 700;
            font-size: 12px;
        }
        QPushButton#WizardSuccessBtn:hover {
            background-color: #15803D;
        }
        QPushButton#WizardSecondaryBtn {
            background-color: #1E2536;
            color: #E2E8F0;
            border: 1px solid #334155;
            border-radius: 8px;
            padding: 8px 14px;
            font-weight: 600;
        }
        QPushButton#WizardSecondaryBtn:hover {
            background-color: #2A3348;
        }
    )");
}

} // namespace iglesia::ui
