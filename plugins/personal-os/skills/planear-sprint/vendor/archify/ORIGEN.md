# Archify dentro del Personal OS (fork)

- **Origen:** github.com/tt-a1i/archify, carpeta `archify/` del commit `3dccf81` (01/12/2026). Licencia MIT
  (`LICENSE-MIT`, `NOTICE` y `THIRD_PARTY_NOTICES.md` se conservan).
- **Auditado** antes de incorporarlo (CO-098), solo lectura: sin telemetría, sin instalación de dependencias al
  usarse, HTML que funciona sin red.
- **Qué se quitó:** `modules/` (análisis de código: leía el repo y lanzaba git, go, python, java) y `pr/` (subía
  imágenes a GitHub o GitLab). Sus imports son dinámicos y protegidos; si se piden, el comando falla.
- **Qué se cambió:**
  - `bin/delivery-update.mjs`: nunca consulta actualizaciones en la red.
  - `bin/update-notice.mjs`: nunca muestra avisos ni instrucciones remotas al agente.
  - `SKILL.md` → `SKILL.archify.md`: queda como referencia y no se registra como skill.
- **Cómo se usa:** solo por `planear-sprint/scripts/mapa_esperado.py`, que valida el spec (sin `brand` con URL,
  sin `meta.repository` ni `sources`) y corre `bin/archify.mjs finalize`.
- **Para actualizarlo:** se audita el commit nuevo, se vuelve a copiar `archify/` sin `modules/` ni `pr/`, se
  repiten los cambios de arriba y se anota aquí el commit.
