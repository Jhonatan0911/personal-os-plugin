# Korteza · kit de marca

Marca visible del plugin `personal-os` desde la 6.0.0 (decisión D-085). El id técnico del plugin no cambia.
Sin «™» hasta la revisión en la SIC.

| Archivo | Uso |
|---|---|
| `logo-symbol.svg` | Isotipo «Neural Orbit» a color (redes, avatar, encabezados). |
| `logo-primary.svg` | Isotipo + KORTEZA + lema, sobre fondo oscuro. |
| `logo-monochrome.svg` | Un solo color (`currentColor`): sellos, impresión, fondos claros. |
| `favicon.svg` | Ícono de pestaña: fondo Deep Space y trazo más grueso para 16-32 px. |
| `tokens.css` | Colores y tipografías: la fuente única de la marca. |
| `banner.html` | Banner 1344×756 para la landing y redes; se exporta a PNG con un navegador sin ventana. |
| `manual/index.html` | **Manual de marca e identidad**: posicionamiento, isotipo, logotipo, construcción, tamaños, versiones, usos incorrectos, paleta, degradado, tipografía, iconografía, voz y aplicaciones. |
| `manual/design-system.html` | **Design System (Atomic Design)**: fundamentos (escalas 50-900, semánticos oscuro/claro, contraste WCAG en vivo, espacio, radios, elevación, texto), átomos, moléculas y organismos vivos con «Úsalo / Evítalo» y su HTML copiable. |
| `manual/korteza.css` | Hoja del sistema sobre `tokens.css`: escalas, variables semánticas `--kz-c-*`, tema oscuro y claro (`data-theme="light"`), componentes `kz-` e impresión A4 horizontal. |
| `manual/korteza.js` | Sin dependencias: tema (recordado y según el sistema), íconos, tabs, toast, modal, copiar HEX, menú lateral y tabla de contraste. |
| `pdf/` | `Korteza-Manual-de-marca.pdf`, `Korteza-Design-System.pdf` y `banner.png` (generados; no se editan a mano). |
| `generar-pdf.ps1` | Regenera los PDF y la captura del banner con Edge sin ventana. |

## Usar el sistema en otra página
```html
<link rel="stylesheet" href="brand/manual/korteza.css">
<script src="brand/manual/korteza.js"></script>
```
Tema: oscuro por defecto; `<html data-theme="light">` lo fuerza claro. En las páginas del manual, `?theme=dark|light` en la URL manda sobre lo guardado.

## Regenerar los PDF
Desde la raíz del repo, en **PowerShell** (no Git Bash, que convierte las rutas):
```powershell
powershell -ExecutionPolicy Bypass -File brand\generar-pdf.ps1
```
Imprime en tema oscuro, A4 horizontal, una sección por página. En el PDF el texto degradado sale en color sólido
(Chrome dibuja marcos finos con `background-clip: text`) y el banner sale de `pdf/banner.png`, no del iframe animado.

## Reglas
- **El degradado** `#00D4FF → #397BFF → #985CFF` se usa solo en el isotipo, la acción principal y un acento por pantalla.
- **Fondo:** Deep Space `#081020`, superficies `#171F32`. Texto `#F8FAFC`, secundario `#A9B4CC`.
- **Tipografía:** Space Grotesk (títulos), Inter (interfaz), JetBrains Mono (datos y código).
- **Lema:** «Intelligence in Motion.» El cierre en español es «Organiza. Decide. Ejecuta. Aprende.».
- **Los textos solo prometen lo que el código hace.** Nada de «evita todos los errores» ni «trazabilidad total»
  (auditoría externa del 13/12, H1 y H11).
- **Nunca un cerebro como símbolo principal**: la marca es la órbita, que tiene que leerse a 24 px.
- **Texto sobre el degradado, siempre Deep Space** (4,80:1 en el violeta; el blanco sobre cian da 1,77:1).
- **Tema claro:** cian, azul y violeta solo como acento; el texto de marca es Blue 700 `#2652A9`.
- **Estados:** Vigente = Success, Vencido = Critical, En QA = Info (azul), Bloqueado = Warning.
- **Datos de ejemplo siempre ficticios:** Ana Ejemplo, Proyecto Demo, DEMO-123.
