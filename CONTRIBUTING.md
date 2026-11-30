# Cómo contribuir

Gracias por querer mejorar el Personal OS. Esta guía es para quien va a proponer un cambio: dice cómo
trabajar, qué se revisa y qué hace que un pull request entre rápido.

## Cómo se trabaja

La rama `main` está protegida: **nadie empuja directo a `main`**. Todo cambio entra por pull request.

1. **Abre o elige un issue** antes de algo grande (una skill nueva, un hook, un cambio de comportamiento
   del núcleo). Para arreglos pequeños puedes ir directo al PR.
2. **Haz fork** del repositorio y crea una rama desde `main` con este formato:

   | Tipo        | Rama                              |
   |-------------|-----------------------------------|
   | Funcionalidad | `feat/<tema-corto>`             |
   | Corrección  | `fix/<tema-corto>`                |
   | Documentación | `docs/<tema-corto>`             |
   | Mantenimiento | `chore/<tema-corto>`            |

   Si hay issue, ponle el número: `fix/42-consola-sin-token`.
3. **Commits en español**, en presente y diciendo qué cambia: `fix: la consola abre aunque el servidor ya corra`.
4. **Corre las pruebas** (abajo) y abre el PR contra `main` llenando la plantilla.
5. El PR necesita **las pruebas en verde** (GitHub Actions) y **la aprobación del mantenedor**. Se integra
   con *squash*: tu PR queda como un solo commit con su título, así que cuida el título.

La versión del plugin (`plugin.json`, `marketplace.json`) y el `CHANGELOG.md` los actualiza el mantenedor
al publicar; no hace falta que los toques en tu PR, pero sí describe el cambio para el changelog.

## Pruebas

Requisitos: Node.js 20 o superior y Python 3.10 o superior. Desde `plugins/personal-os/scripts/`:

```powershell
node pruebas/instalacion-limpia.prueba.js   # obligatoria: el plugin como lo recibe alguien nuevo
node pruebas/bd-impacto.prueba.js
node pruebas/guardia.prueba.js
node pruebas/wrappers-bd.prueba.js
python pruebas/credenciales.prueba.py
```

`os-servidor.prueba.js` necesita una instalación con consola generada. Para no tocar la tuya, úsala con
una carpeta temporal (así la corre el CI):

```powershell
$env:PERSONAL_OS_HOME = "$env:TEMP\pos-prueba\home"
node os-setup.js --estado "$env:TEMP\pos-prueba\estado" --owner "Persona de Prueba" --zona America/Bogota
node build-consola.js
node pruebas/os-servidor.prueba.js
```

Ninguna prueba usa tu estado real, tus conexiones de base de datos ni tus credenciales. Si agregas un
script que decide OK/FALLO, agrega también su prueba con un caso que debe pasar y otro que debe fallar.

## Reglas que no se negocian

- **Cero datos reales de personas.** Ni en pruebas, ejemplos, capturas, plantillas ni descripciones de PR:
  nombres, documentos, correos, teléfonos o historias clínicas se inventan. Para IPs usa los rangos de
  documentación (`192.0.2.0/24`, `198.51.100.0/24`).
- **Cero secretos.** Ni tokens, ni contraseñas, ni cadenas de conexión, ni siquiera de prueba que parezcan
  reales. Las contraseñas van al almacén de credenciales del sistema (`lib/credenciales.py`).
- **Cero datos de clientes o empresas reales** en ejemplos: usa `Cliente A`, `PROY-142`, etc.
- **El plugin reparte comportamiento, no estado.** Nada de lo que un usuario tenga en su carpeta de estado
  o en `~/.claude/personal-os/` entra al repositorio.
- **Toda escritura o envío externo se confirma antes.** Una skill o hook nuevo no escribe en Jira, Outlook,
  Teams ni una base de datos sin pedir confirmación al usuario.
- **Sin dependencias nuevas** salvo que se justifiquen en el PR: el plugin corre con Node y Python estándar.

## Estilo

- Textos para el usuario y comentarios en **español**, con tildes. Identificadores de código en inglés o
  español, como ya esté el archivo que tocas.
- Archivos en UTF-8 sin BOM y saltos de línea como ya los tenga el archivo.
- Las skills siguen el formato de Agent Skills de Claude Code (`SKILL.md` con `name` y `description`); la
  descripción dice cuándo usarla y cuándo no.

## Reportar errores o pedir mejoras

Usa las plantillas de [issues](https://github.com/Jhonatan0911/personal-os-plugin/issues/new/choose).
Las vulnerabilidades **no** van en un issue público: mira [SECURITY.md](SECURITY.md).

Al participar aceptas el [código de conducta](CODE_OF_CONDUCT.md).
