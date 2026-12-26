# Avisos de Terceros y Licencias — JVERA OBS MultiSuite

**JVERA OBS MultiSuite** es software libre desarrollado por **Juan Vera — Juda Services** ([https://judaservices.com](https://judaservices.com)), licenciado bajo **GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)**. Consulta el archivo [`LICENSE`](LICENSE) en la raíz del repositorio para leer el texto completo de la licencia.

> **Aviso de Marca (Trademark Notice):** La licencia GPL-3.0 aplica exclusivamente al código fuente. Los nombres **JVERA**, **JVERA OBS MultiSuite**, **Juda Services**, el dominio `judaservices.com` y el logotipo `JV` pertenecen a **Juan Vera / Juda Services**. Si redistribuyes una versión modificada del código fuente, debes usar un nombre y logotipo distintos para evitar confusión con las versiones oficiales.

Este proyecto integra, enlaza o empaqueta los siguientes componentes y recursos de terceros:

---

## 1. OBS Studio (`libobs` / `obs-frontend-api`)
- **Proyecto:** [OBS Studio](https://obsproject.com/) ([https://github.com/obsproject/obs-studio](https://github.com/obsproject/obs-studio))
- **Licencia:** GNU General Public License v2.0 o posterior (`GPL-2.0-or-later`)
- **Uso:** Enlace dinámico nativo de los módulos `iglesia-multi-rtmp`, `jvera-overlays` y `jvera-lyrics` contra las bibliotecas de OBS Studio en tiempo de ejecución.

---

## 2. Qt 6 Framework (`Qt6Core`, `Qt6Gui`, `Qt6Widgets`, `Qt6Network`)
- **Proyecto:** [The Qt Company / Qt Project](https://www.qt.io/)
- **Licencia:** GNU Lesser General Public License v3.0 (`LGPL-3.0-only`) / GPL-3.0
- **Uso:** Interfaz gráfica nativa de los Docks y servidores HTTP/SSE locales enlazados dinámicamente contra las bibliotecas Qt6 distribuidas por OBS Studio, sin modificaciones al código fuente de Qt.

---

## 3. Biblia Reina-Valera 1909 (`bible-rvr1909.json`)
- **Obra:** Santa Biblia — Antigua Versión de Casiodoro de Reina (1569), revisada por Cipriano de Valera (1602), edición de 1909 (`RVR1909`).
- **Licencia:** **Dominio Público / CC0 1.0** (sin restricciones de derechos de autor).
- **Nota:** Ninguna traducción bíblica con copyright comercial (como RVR1960, NVI, NTV o LBLA) se distribuye con este software. El importador integrado permite a cada usuario o iglesia cargar archivos locales que posea legítimamente o descargar traducciones de licencia abierta.

---

## 4. Tipografías Empaquetadas (100% Offline) — SIL Open Font License 1.1

Las siguientes 6 fuentes `.woff2` se distribuyen empaquetadas localmente para garantizar operación 100% offline sin CDN externos, bajo la licencia **SIL Open Font License, Version 1.1 (`OFL-1.1`)**:

1. **Inter** (`inter-400.woff2`) — Copyright © The Inter Project Authors (Rasmus Andersson) — SIL OFL 1.1.
2. **JetBrains Mono** (`jetbrains-mono-700.woff2`) — Copyright © 2020 JetBrains s.r.o. — SIL OFL 1.1.
3. **Montserrat** (`montserrat-600.woff2`) — Copyright © 2011 The Montserrat Project Authors (Julieta Ulanovsky) — SIL OFL 1.1.
4. **Oswald** (`oswald-500.woff2`) — Copyright © 2016 The Oswald Project Authors (Vernon Adams) — SIL OFL 1.1.
5. **Outfit** (`outfit-400.woff2`) — Copyright © 2021 The Outfit Project Authors (Rodrigo Fuenzalida / On Brand) — SIL OFL 1.1.
6. **Playfair Display** (`playfair-600.woff2`) — Copyright © 2017 The Playfair Display Project Authors (Claus Eggers Sørensen) — SIL OFL 1.1.

### Texto completo de la SIL Open Font License, Version 1.1

```text
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the Copyright
Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) or to
give explicit written permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADE MARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE FONT SOFTWARE
OR THE USE OR OTHER DEALINGS IN THE FONT SOFTWARE.
```
