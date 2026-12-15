#!/usr/bin/env node
/**
 * agente-log.js — registra el inicio y el fin de cada subagente para la oficina 3D y la actividad de ⚙ Agentes.
 *
 * Hooks SubagentStart y SubagentStop (hooks/hooks.json). Anexa una línea JSON por evento a
 * `<stateDir>/_runtime/agentes-AAAA-MM-DD.jsonl` (el día en la zona configurada, nunca en UTC), que es lo que leen
 * `GET /api/config/actividad` y la oficina. Sin este hook los agentes siempre se ven «sin uso».
 *
 * La forma del payload no está documentada: la primera vez que llega un tipo de evento se guarda el payload completo en
 * `_runtime/muestras/` y la normalización prueba varios nombres de campo. Nunca rompe la sesión: todo va en try/catch,
 * sale siempre con 0 y los errores van a `_runtime/errores.log`, no a stderr.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const salir = () => process.exit(0);
let crudo = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { crudo += d; });
process.stdin.on('error', salir);
process.stdin.on('end', () => {
  let runtime = null;
  try {
    const C = require('./lib/comun.js');
    const estado = C.stateDir();
    if (!estado || !C.activo()) return salir();
    runtime = path.join(estado, '_runtime');
    fs.mkdirSync(runtime, { recursive: true });

    const payload = crudo.trim() ? JSON.parse(crudo) : {};
    const evento = payload.hook_event_name || payload.hookEventName || payload.event || 'desconocido';

    const muestras = path.join(runtime, 'muestras');
    fs.mkdirSync(muestras, { recursive: true });
    const muestra = path.join(muestras, `${String(evento).replace(/[^\w-]/g, '_')}.json`);
    if (!fs.existsSync(muestra)) fs.writeFileSync(muestra, JSON.stringify(payload, null, 2), 'utf8');

    const primero = (...cs) => cs.find((v) => v !== undefined && v !== null && v !== '');
    const id = primero(payload.agent_id, payload.agentId, payload.subagent_id, payload.subagentId, payload.tool_use_id, payload.toolUseId, payload.task_id);
    const tipo = primero(payload.agent_type, payload.agentType, payload.subagent_type, payload.subagentType, payload.agent, payload.name);
    const tarea = primero(payload.description, payload.prompt, payload.task, payload.summary,
      payload.tool_input && (payload.tool_input.description || payload.tool_input.prompt));
    const usoSalida = payload.usage && payload.usage.output_tokens;

    const linea = {
      ts: new Date().toISOString(),
      evento,
      estado: /start/i.test(String(evento)) ? 'trabajando' : 'libre',
      id: id ? String(id) : null,
      agentType: tipo ? String(tipo) : null,
      tarea: tarea ? String(tarea).replace(/\s+/g, ' ').slice(0, 200) : null,
      sesion: primero(payload.session_id, payload.sessionId) || null,
      tokens: primero(payload.tokens, usoSalida) ?? null,
      duracion_ms: primero(payload.duration_ms, payload.durationMs) ?? null,
      campos: Object.keys(payload),
    };
    fs.appendFileSync(path.join(runtime, `agentes-${C.ahora().ymd}.jsonl`), JSON.stringify(linea) + '\n', 'utf8');
  } catch (e) {
    try {
      if (runtime) fs.appendFileSync(path.join(runtime, 'errores.log'), `${new Date().toISOString()} agente-log: ${e && e.message}\n`, 'utf8');
    } catch (_) { /* el hook nunca estorba */ }
  }
  salir();
});
setTimeout(salir, 2000);
