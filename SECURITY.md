# Seguridad

## Versiones con soporte

Solo la última versión publicada del plugin recibe correcciones de seguridad. Actualiza con
`/plugin marketplace update everest-personal-os` antes de reportar.

## Cómo reportar una vulnerabilidad

**No abras un issue público.** Usa el reporte privado de GitHub:
[Security → Report a vulnerability](https://github.com/Jhonatan0911/personal-os-plugin/security/advisories/new).

Incluye qué componente afecta (hook, servidor local de la consola, guardia de bases de datos, skill…),
cómo reproducirlo y el impacto que ves. No incluyas datos reales de personas ni secretos en el reporte.

Respuesta esperada: acuse en 5 días hábiles y un plan de corrección cuando se confirme.

## Lo que es especialmente sensible

- El servidor local de la consola (`os-servidor.js`): solo debe escuchar en `127.0.0.1` y validar Host,
  Origin y token.
- El guardia (`guardia-empresa.js`) y el ejecutor de planes de base de datos (`bd-ejecutar.py`): ninguna
  escritura debe correr sin el permiso configurado.
- Cualquier camino por el que una credencial, un token o el estado privado del usuario pueda salir del equipo.
