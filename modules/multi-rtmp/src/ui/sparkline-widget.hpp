#pragma once

#include <QColor>
#include <QVector>
#include <QWidget>

namespace iglesia::ui {

// Mini grafica en tiempo real del bitrate y estabilidad de la senal
class SparklineWidget : public QWidget {
    Q_OBJECT

public:
    explicit SparklineWidget(QWidget *parent = nullptr);

    void setData(const QVector<double> &historyKbps,
                 int healthScore,
                 bool active,
                 const QString &idleText = QStringLiteral("Grafica en vivo disponible al iniciar"));

protected:
    void paintEvent(QPaintEvent *event) override;

private:
    QVector<double> history_;
    int healthScore_ = 3;
    bool active_ = false;
    QString idleText_;
};

} // namespace iglesia::ui
