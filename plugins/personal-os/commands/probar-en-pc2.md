---
description: Trae lo empujado al equipo worker, lo compila y lo prueba allá y devuelve el resumen (Personal OS)
---

Úsalo cuando el usuario diga «probar en el pc2», «que el pc2 lo pruebe», «compílalo en el worker» o justo después de
un push, cuando este equipo anda corto de RAM. El worker es el segundo equipo (`config.json → equipo.rol = "worker"`)
y tiene los repos en la misma ruta.

1. Arma la lista de repos del frente actual: los repos de código que se tocaron en esta sesión o los que declara el
   handoff o `MESA.json` del frente (rutas absolutas). Si no está claro cuáles son, pregúntalo en el modal
   (AskUserQuestion) con los candidatos que veas.
2. Corre **`node "<raíz del plugin>/scripts/probar-en-worker.js" --repo <ruta> [--repo <ruta> ...]`** (la raíz está
   en la línea "Scripts del plugin:" del contexto). El alias sale de `config.json → equipo.worker.ssh`; si el usuario
   nombra otro («el pc2 de la casa»), pásalo con `--alias <alias>`. Con `--simular` dice qué haría sin conectarse;
   con `--sin-npm-ci` se salta `npm ci`. Puede tardar: build y test tienen 20 min de tope cada uno, así que lánzalo en
   segundo plano y espera el aviso.
3. Lee el código de salida:
   - **2 · detenido en el paso 0.** No se tocó el worker. Si es por **cambios sin commit**, dilo con la lista: el
     worker no los ve; el commit lo decide el usuario. Si es por **commits sin subir**, pregunta en el modal
     (AskUserQuestion) si empujas la rama: «Sí, push de <rama>» / «No, lo hago yo». Con el sí, `git push` de esa
     rama, **nunca** a develop, qa, staging, main ni master (si la rama es una de esas, no se ofrece el push) y sin
     `--force` ni `--no-verify`; luego vuelve a correr el script. Si la remota va adelante, propone `git pull`.
     Si falta el alias, explica cómo ponerlo en `config.json`.
   - **1 · algún paso falló.** Muestra por repo el paso que falló, sus cifras y las últimas líneas que trae el
     resumen, y la ruta del log completo. Un `dotnet build` que falla por avisos de NuGet (NU19xx) con
     TreatWarningsAsErrors es un hallazgo real del repo: se reporta tal cual, no se «arregla» en el worker.
   - **0 · todo OK.** Resume en 2-3 líneas: repos, pruebas pasadas/total, duración y RAM libre del worker.
4. No edites nada en el worker ni toques sus archivos ignorados (appsettings locales): el script solo hace
   checkout, `pull --ff-only`, build y pruebas. No levanta servidores.
