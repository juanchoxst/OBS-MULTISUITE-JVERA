#include "sparkline-widget.hpp"

#include <QFont>
#include <QLinearGradient>
#include <QPainter>
#include <QPainterPath>
#include <QPen>
#include <algorithm>

namespace iglesia::ui {

SparklineWidget::SparklineWidget(QWidget *parent) : QWidget(parent)
{
    setMinimumHeight(40);
    setMaximumHeight(46);
    setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
}

void SparklineWidget::setData(const QVector<double> &historyKbps,
                              int healthScore,
                              bool active,
                              const QString &idleText)
{
    history_ = historyKbps;
    healthScore_ = healthScore;
    active_ = active;
    idleText_ = idleText;
    update();
}

void SparklineWidget::paintEvent(QPaintEvent *)
{
    QPainter p(this);
    p.setRenderHint(QPainter::Antialiasing, true);

    const QRectF r = rect().adjusted(1, 1, -1, -1);

    // Fondo limpio oscuro
    p.setPen(QPen(QColor(QStringLiteral("#262D3D")), 1.0));
    p.setBrush(QColor(QStringLiteral("#11151E")));
    p.drawRoundedRect(r, 7.0, 7.0);

    // Lineas guia suaves
    p.setPen(QPen(QColor(255, 255, 255, 14), 1.0, Qt::DashLine));
    p.drawLine(QPointF(r.left() + 6, r.center().y()), QPointF(r.right() - 6, r.center().y()));

    if (!active_ || history_.isEmpty()) {
        p.setPen(QColor(QStringLiteral("#64748B")));
        QFont f = font();
        f.setPointSizeF(8.0);
        p.setFont(f);
        p.drawText(r, Qt::AlignCenter, idleText_);
        return;
    }

    QColor strokeColor(QStringLiteral("#22C55E"));
    if (healthScore_ == 2)
        strokeColor = QColor(QStringLiteral("#84CC16"));
    else if (healthScore_ == 1)
        strokeColor = QColor(QStringLiteral("#F59E0B"));
    else if (healthScore_ == 0)
        strokeColor = QColor(QStringLiteral("#EF4444"));

    double maxVal = 1500.0;
    for (double v : history_) {
        maxVal = std::max(maxVal, v * 1.25);
    }

    const QRectF plot = r.adjusted(6, 6, -6, -5);
    const int n = history_.size();
    const int maxSlots = 60;

    QPainterPath linePath;
    QPainterPath areaPath;

    QPointF lastPoint;
    for (int i = 0; i < n; ++i) {
        const double xRatio = static_cast<double>(maxSlots - n + i) / static_cast<double>(maxSlots - 1);
        const double yRatio = std::clamp(history_[i] / maxVal, 0.0, 1.0);
        const qreal x = plot.left() + xRatio * plot.width();
        const qreal y = plot.bottom() - yRatio * plot.height();
        const QPointF pt(x, y);

        if (i == 0) {
            linePath.moveTo(pt);
            areaPath.moveTo(QPointF(x, plot.bottom()));
            areaPath.lineTo(pt);
        } else {
            linePath.lineTo(pt);
            areaPath.lineTo(pt);
        }
        lastPoint = pt;
    }

    areaPath.lineTo(QPointF(lastPoint.x(), plot.bottom()));
    areaPath.closeSubpath();

    QLinearGradient fillGrad(plot.topLeft(), plot.bottomLeft());
    QColor topFill = strokeColor;
    topFill.setAlpha(75);
    QColor botFill = strokeColor;
    botFill.setAlpha(6);
    fillGrad.setColorAt(0.0, topFill);
    fillGrad.setColorAt(1.0, botFill);

    p.setPen(Qt::NoPen);
    p.setBrush(fillGrad);
    p.drawPath(areaPath);

    p.setPen(QPen(strokeColor, 1.8, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin));
    p.setBrush(Qt::NoBrush);
    p.drawPath(linePath);

    // Punto luminoso actual
    QColor glow = strokeColor;
    glow.setAlpha(90);
    p.setPen(Qt::NoPen);
    p.setBrush(glow);
    p.drawEllipse(lastPoint, 4.5, 4.5);
    p.setBrush(strokeColor);
    p.drawEllipse(lastPoint, 2.3, 2.3);

    // Etiqueta discreta del bitrate actual en esquina superior izquierda
    const QString label = QStringLiteral("%1 Mbps").arg(QString::number(history_.last() / 1000.0, 'f', 1));
    QFont f = font();
    f.setPointSizeF(7.8);
    f.setBold(true);
    p.setFont(f);
    p.setPen(QColor(226, 232, 240, 210));
    p.drawText(plot.adjusted(2, -1, 0, 0), Qt::AlignLeft | Qt::AlignTop, label);
}

} // namespace iglesia::ui
