#pragma once

#include <jvera/core/suite-backup.hpp>

#ifdef QT_WIDGETS_LIB

#include <QCheckBox>
#include <QDateTime>
#include <QDialog>
#include <QFileDialog>
#include <QFrame>
#include <QHBoxLayout>
#include <QInputDialog>
#include <QLabel>
#include <QLineEdit>
#include <QMessageBox>
#include <QPushButton>
#include <QStandardPaths>
#include <QVBoxLayout>

namespace jvera::core {

// Ventana unificada de Respaldo y Restauracion Total (.jverabackup) compartida por
// Multi-RTMP, Overlays Studio y Letras & Proyeccion.
inline bool showSuiteBackupDialog(QWidget *parent, const QString &activeModuleConfigDir = QString())
{
    bool restoredAny = false;
    QDialog dlg(parent);
    dlg.setWindowTitle(QStringLiteral("Respaldo Total — JVERA OBS MultiSuite"));
    dlg.setMinimumWidth(440);
    dlg.setStyleSheet(QStringLiteral(
        "QDialog { background-color: #111520; color: #F1F5F9; font-family: 'Segoe UI', 'Inter', sans-serif; font-size: 12px; }"
        "QFrame#Card { background-color: #181E2C; border: 1px solid #2A344B; border-radius: 10px; }"
        "QLabel { color: #E2E8F0; border: none; }"
        "QCheckBox { color: #CBD5E1; font-size: 11px; spacing: 6px; }"
        "QLineEdit { background-color: #0B0F18; color: #F8FAFC; border: 1px solid #303C56; border-radius: 6px; padding: 6px 8px; }"
        "QPushButton { background-color: #1E2536; color: #E2E8F0; border: 1px solid #303C56; border-radius: 7px; padding: 7px 12px; font-weight: 700; }"
        "QPushButton:hover { background-color: #29334A; color: #FFFFFF; }"
        "QPushButton#GreenBtn { background-color: #16A34A; color: #FFFFFF; border: none; }"
        "QPushButton#GreenBtn:hover { background-color: #15803D; }"
        "QPushButton#BlueBtn { background-color: #2563EB; color: #FFFFFF; border: none; }"
        "QPushButton#BlueBtn:hover { background-color: #1D4ED8; }"));

    auto *root = new QVBoxLayout(&dlg);
    root->setContentsMargins(14, 14, 14, 14);
    root->setSpacing(10);

    auto *hdr = new QLabel(QStringLiteral("💾 Respaldo Total de tu Iglesia (1 clic)"), &dlg);
    hdr->setStyleSheet(QStringLiteral("font-size: 14px; font-weight: 800; color: #F8FAFC;"));
    root->addWidget(hdr);

    auto *desc = new QLabel(
        QStringLiteral("Guarda o restaura en un solo archivo (.jverabackup) los 3 módulos de JVERA OBS MultiSuite: "
                       "canales Multi-RTMP, escaletas/plantillas de Overlays, cancionero de Letras y Marca compartida."),
        &dlg);
    desc->setWordWrap(true);
    desc->setStyleSheet(QStringLiteral("font-size: 11px; color: #94A3B8;"));
    root->addWidget(desc);

    // Tarjeta Exportar
    auto *expCard = new QFrame(&dlg);
    expCard->setObjectName(QStringLiteral("Card"));
    auto *el = new QVBoxLayout(expCard);
    el->setContentsMargins(12, 10, 12, 10);
    el->setSpacing(7);

    auto *expTtl = new QLabel(QStringLiteral("1. Exportar respaldo completo"), expCard);
    expTtl->setStyleSheet(QStringLiteral("font-size: 12px; font-weight: 800; color: #86EFAC;"));
    el->addWidget(expTtl);

    auto *chkKeys = new QCheckBox(
        QStringLiteral("Incluir claves RTMP protegidas con contraseña (cifrado AES-256-GCM)"),
        expCard);
    chkKeys->setChecked(false);
    el->addWidget(chkKeys);

    auto *pwdRow = new QWidget(expCard);
    auto *pl = new QVBoxLayout(pwdRow);
    pl->setContentsMargins(0, 0, 0, 0);
    pl->setSpacing(4);
    auto *pwdInp = new QLineEdit(pwdRow);
    pwdInp->setEchoMode(QLineEdit::Password);
    pwdInp->setPlaceholderText(QStringLiteral("Contraseña de cifrado (mínimo 8 caracteres)..."));
    pl->addWidget(pwdInp);
    pwdRow->setVisible(false);
    el->addWidget(pwdRow);

    QObject::connect(chkKeys, &QCheckBox::toggled, pwdRow, &QWidget::setVisible);

    auto *expBtn = new QPushButton(QStringLiteral("⬇ Exportar .jverabackup"), expCard);
    expBtn->setObjectName(QStringLiteral("GreenBtn"));
    expBtn->setCursor(Qt::PointingHandCursor);
    el->addWidget(expBtn);
    root->addWidget(expCard);

    // Tarjeta Importar / Restaurar
    auto *impCard = new QFrame(&dlg);
    impCard->setObjectName(QStringLiteral("Card"));
    auto *il = new QVBoxLayout(impCard);
    il->setContentsMargins(12, 10, 12, 10);
    il->setSpacing(7);

    auto *impTtl = new QLabel(QStringLiteral("2. Restaurar en este PC"), impCard);
    impTtl->setStyleSheet(QStringLiteral("font-size: 12px; font-weight: 800; color: #93C5FD;"));
    il->addWidget(impTtl);

    auto *impHint = new QLabel(
        QStringLiteral("Restauración transaccional segura: nunca activa Wi-Fi ni sobrescribe tu PIN local. "
                       "Si el archivo está cifrado, te pedirá su contraseña automáticamente."),
        impCard);
    impHint->setWordWrap(true);
    impHint->setStyleSheet(QStringLiteral("font-size: 10.5px; color: #94A3B8;"));
    il->addWidget(impHint);

    auto *impBtn = new QPushButton(QStringLiteral("📂 Importar y Restaurar .jverabackup"), impCard);
    impBtn->setObjectName(QStringLiteral("BlueBtn"));
    impBtn->setCursor(Qt::PointingHandCursor);
    il->addWidget(impBtn);
    root->addWidget(impCard);

    auto *closeRow = new QHBoxLayout();
    closeRow->addStretch(1);
    auto *closeBtn = new QPushButton(QStringLiteral("Cerrar"), &dlg);
    closeBtn->setCursor(Qt::PointingHandCursor);
    QObject::connect(closeBtn, &QPushButton::clicked, &dlg, &QDialog::accept);
    closeRow->addWidget(closeBtn);
    root->addLayout(closeRow);

    QObject::connect(expBtn, &QPushButton::clicked, &dlg, [&]() {
        const bool includeKeys = chkKeys->isChecked();
        const QString pass = pwdInp->text();
        if (includeKeys && pass.trimmed().size() < 8) {
            QMessageBox::warning(&dlg,
                                 QStringLiteral("Contraseña corta"),
                                 QStringLiteral("Para incluir claves RTMP cifradas escribe una contraseña de al menos 8 caracteres."));
            return;
        }
        const QString docsDir = QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation);
        const QString defName = QStringLiteral("%1/JVERA-Iglesia-Respaldo-%2.jverabackup")
                                    .arg(docsDir, QDateTime::currentDateTime().toString(QStringLiteral("yyyy-MM-dd")));
        const QString dest = QFileDialog::getSaveFileName(
            &dlg,
            QStringLiteral("Guardar Respaldo Total JVERA"),
            defName,
            QStringLiteral("Respaldo JVERA (*.jverabackup);;Todos los archivos (*)"));
        if (dest.isEmpty()) return;

        QString err;
        if (exportFullSuiteBackup(dest, includeKeys, err, pass, activeModuleConfigDir)) {
            QMessageBox::information(
                &dlg,
                QStringLiteral("Respaldo creado"),
                QStringLiteral("Respaldo total guardado correctamente en:\n%1\n\n%2")
                    .arg(dest, includeKeys
                                   ? QStringLiteral("Protegido con cifrado AES-256-GCM (recuerda tu contraseña).")
                                   : QStringLiteral("Sin claves RTMP (seguro para compartir configuraciones).")));
        } else {
            QMessageBox::warning(&dlg, QStringLiteral("Error al exportar"), err);
        }
    });

    QObject::connect(impBtn, &QPushButton::clicked, &dlg, [&]() {
        const QString docsDir = QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation);
        const QString src = QFileDialog::getOpenFileName(
            &dlg,
            QStringLiteral("Seleccionar Respaldo Total JVERA"),
            docsDir,
            QStringLiteral("Respaldo JVERA (*.jverabackup);;Todos los archivos (*)"));
        if (src.isEmpty()) return;

        QJsonObject preview;
        QString pass;
        if (readJsonObjectFromFile(src, preview) &&
            preview.value(QStringLiteral("format")).toString() == QStringLiteral("jvera-obs-multisuite-backup-encrypted")) {
            bool ok = false;
            pass = QInputDialog::getText(
                &dlg,
                QStringLiteral("Respaldo cifrado"),
                QStringLiteral("Introduce la contraseña del respaldo AES-256-GCM:"),
                QLineEdit::Password,
                QString(),
                &ok);
            if (!ok || pass.isEmpty()) return;
        }

        int count = 0;
        QString err;
        if (importFullSuiteBackup(src, count, err, pass, activeModuleConfigDir)) {
            restoredAny = true;
            QMessageBox::information(
                &dlg,
                QStringLiteral("Respaldo restaurado"),
                QStringLiteral("Se restauraron %1 archivo(s) de configuración correctamente.\n\n"
                               "Reinicia OBS Studio para que todos los paneles (Multi-RTMP, Overlays y Letras) carguen los datos restaurados.")
                    .arg(count));
        } else {
            QMessageBox::warning(&dlg, QStringLiteral("No se pudo restaurar"), err);
        }
    });

    dlg.exec();
    return restoredAny;
}

} // namespace jvera::core

#endif
