#!/usr/bin/env node
// correo-scan.js — vigía del correo del usuario (Personal OS).
//
// Nació de un incidente real: un correo «Urgente» del cliente con fecha límite llegó a media mañana,
// el brief de ese día ya había corrido, el conector de correo quedó abierto con la cuenta de otra
// persona y nadie lo vio hasta dos días después, cuando el usuario revisó su bandeja a mano.
// Un buzón que nadie barre no avisa que nadie lo barre: este script lo hace visible.
//
// Estado: <stateDir>/correo/barrido.json  { ultimo_iso, identidad, urgentes: [ {asunto, de, recibido, fecha_limite, estado} ], nota }
//
//   node correo-scan.js                       # SessionStart: bloque completo (vacío si todo está al día)
//   node correo-scan.js --prompt              # UserPromptSubmit: una línea solo si hay problema
//   node correo-scan.js --json                # estado en JSON
//   node correo-scan.js --marcar --identidad <correo> [--urgentes <archivo.json>] [--nota "<texto>"]
//                                             # registra un barrido hecho AHORA (lo llama la sesión, no el agente)
//
// Configuración (config.json → "correo"):
//   "correo": { "buzon": "usuario@empresa.com", "horasMaxSinBarrer": 3, "jornada": ["07:00", "19:00"] }
// Sin "buzon" no se valida la identidad (solo la frescura del barrido).

const fs = require('fs');
const path = require('path');
const C = require('./lib/comun.js');

const minutos = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + (m || 0); };
const configCorreo = () => Object.assign({ horasMaxSinBarrer: 3, jornada: ['07:00', '19:00'] }, C.config().correo || {});
const archivoBarrido = (base) => path.join(base, 'correo', 'barrido.json');

/** Estado del vigía: problemas (buzón ajeno, barrido viejo) y urgentes abiertos. */
function evaluar(base) {
  const cfg = configCorreo();
  const buzon = String(cfg.buzon || '').trim().toLowerCase();
  const ARCH = archivoBarrido(base);
  const est = C.leerJson(ARCH, null);
  const ahora = C.ahora();
  const habil = C.esHabil(ahora.ymd);
  const enJornada = habil && minutos(ahora.hm) >= minutos(cfg.jornada[0]) && minutos(ahora.hm) <= minutos(cfg.jornada[1]);
  const problemas = [];
  let horasSin = null;
  if (!est || !est.ultimo_iso) {
    problemas.push({ nivel: 'critico', texto: 'No hay ningún barrido de correo registrado: el buzón no se está vigilando.' });
  } else {
    horasSin = (Date.now() - Date.parse(est.ultimo_iso)) / 3600000;
    if (buzon && est.identidad && est.identidad !== buzon) {
      problemas.push({ nivel: 'critico', texto: `El último barrido leyó el buzón de ${est.identidad}, no el de ${buzon}: el correo del dueño está SIN VIGILAR. Reconectar el conector de correo con su cuenta.` });
    }
    // Con el barrido automático encendido (correo.barrido_auto, lo corre el servidor de la consola) no se le pide al
    // usuario que barra: solo se avisa si el automático se atrasó (2,5 intervalos), que es lo que de verdad está roto.
    const auto = cfg.barrido_auto && cfg.barrido_auto.activo ? Math.max(15, Number(cfg.barrido_auto.cada_min) || 60) : 0;
    const maxH = auto ? Math.max(cfg.horasMaxSinBarrer, (auto * 2.5) / 60) : cfg.horasMaxSinBarrer;
    if (enJornada && horasSin > maxH) {
      const hace = horasSin < 48 ? Math.round(horasSin) + ' h' : Math.round(horasSin / 24) + ' días';
      problemas.push({ nivel: horasSin > 24 ? 'critico' : 'alerta', texto: auto
        ? `El barrido automático de correo y Teams no corre hace ${hace} (debería cada ${auto} min): revisa que el servidor de la consola esté arriba o lánzalo desde Mandos («Barrido de correo y Teams»); el log está en automation/last_barrido_correo.log.`
        : `Correo sin barrer hace ${hace} (máximo ${cfg.horasMaxSinBarrer} h en jornada).` });
    }
  }
  const abiertos = ((est && est.urgentes) || []).filter((u) => u && u.estado !== 'atendido');
  return { cfg, buzon, ARCH, est, horasSin, enJornada, problemas, abiertos };
}

/**
 * Lo nuevo urgente o de prioridad que dejó el barrido (correo/novedades.json, acumulado del día), UNA vez por chat:
 * lo ya mostrado en una sesión se apunta en correo/vistos.json por session_id. Devuelve '' si no hay nada nuevo.
 */
function novedadesPrompt(base, sesion) {
  const nov = C.leerJson(path.join(base, 'correo', 'novedades.json'), null);
  if (!nov || nov.fecha !== C.hoyISO() || !Array.isArray(nov.items)) return '';
  const items = nov.items.filter((i) => i && i.id && (i.nivel === 'urgente' || i.nivel === 'prioridad'));
  if (!items.length || !sesion) return '';
  const ARCH = path.join(base, 'correo', 'vistos.json');
  const vistos = C.leerJson(ARCH, {}) || {};
  const mias = new Set((vistos[sesion] && vistos[sesion].ids) || []);
  const nuevos = items.filter((i) => !mias.has(String(i.id)));
  if (!nuevos.length) return '';
  // Se poda lo de sesiones viejas (más de 2 días) para que el archivo no crezca sin fin.
  const limite = Date.now() - 2 * 86400000;
  for (const k of Object.keys(vistos)) if (!vistos[k] || Date.parse(vistos[k].ts || 0) < limite) delete vistos[k];
  vistos[sesion] = { ts: new Date().toISOString(), ids: [...mias, ...nuevos.map((i) => String(i.id))] };
  try { fs.mkdirSync(path.dirname(ARCH), { recursive: true }); fs.writeFileSync(ARCH, JSON.stringify(vistos, null, 2), 'utf8'); } catch (_) { /* si no se apunta, se repite: mejor que callarlo */ }
  const orden = (i) => (i.nivel === 'urgente' ? 0 : 1);
  const lineas = nuevos.sort((a, b) => orden(a) - orden(b)).slice(0, 6).map((i) =>
    `  · ${i.nivel === 'urgente' ? '🔴 URGENTE' : '🟠 prioridad'} · ${i.fuente === 'teams' ? 'Teams' : 'correo'} · de ${i.de || '?'} · ${i.asunto || '(sin asunto)'} · ${i.recibido || ''}${i.accion ? ' → ' + i.accion : ''}`);
  const mas = nuevos.length > 6 ? `\n  · …y ${nuevos.length - 6} más (estado/correo/novedades.json)` : '';
  const hora = nov.generado ? new Date(nov.generado).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' }) : '?';
  return `📬 NUEVO EN CORREO/TEAMS (barrido de las ${hora}, primera vez en este chat): díselo a ${C.nombreCorto()} en la PRIMERA línea de tu respuesta, antes de lo que pidió, en una o dos líneas.\n${lineas.join('\n')}${mas}\n`;
}

/** Lo del hook de cada prompt ('' si no hay nada). La usa prompt-hook.js en proceso con el evento del prompt. */
function avisoPrompt(evento) {
  const base = C.stateDir();
  if (!base || !fs.existsSync(base) || !C.activo() || C.sesionPersonal() || C.esWorker()) return '';
  const { problemas } = evaluar(base);
  let t = '';
  if (problemas.length) t += `📭 CORREO SIN VIGILAR: ${problemas.map((p) => p.texto).join(' ')} Díselo a ${C.nombreCorto()} en la primera línea.\n`;
  try { t += novedadesPrompt(base, evento && evento.session_id ? String(evento.session_id) : ''); } catch (_) { /* nunca romper el prompt */ }
  return t;
}

module.exports = { evaluar, avisoPrompt, novedadesPrompt };

if (require.main === module) {
  const PROMPT = process.argv.includes('--prompt');
  const JSON_OUT = process.argv.includes('--json');
  const MARCAR = process.argv.includes('--marcar');

  if (PROMPT) {
    try { const t = avisoPrompt(); if (t) process.stdout.write(t); } catch (e) { /* nunca romper el prompt */ }
    process.exit(0);   // en UserPromptSubmit un código 2 BLOQUEA el prompt: nunca
  }

  const base = C.stateDir();
  if (!base || !fs.existsSync(base)) process.exit(0);
  if (!MARCAR && !JSON_OUT && !C.arg('--estado', null) && !C.activo()) process.exit(0);
  // El buzón vigilado es el de la empresa: en una sesión personal (proyectos propios, universidad) el
  // vigía calla del todo. La vigilancia sigue en las sesiones laborales y en la central (config → ambitos).
  if (!MARCAR && !JSON_OUT && C.sesionPersonal()) process.exit(0);
  // En un equipo worker (5.1.0) el buzón lo vigila el principal: aquí el hook calla.
  if (!MARCAR && !JSON_OUT && !C.arg('--estado', null) && C.esWorker()) process.exit(0);

  const ARCH = archivoBarrido(base);
  if (MARCAR) {
    const buzon = String(configCorreo().buzon || '').trim().toLowerCase();
    const identidad = String(C.arg('--identidad', '') || '').trim().toLowerCase();
    if (!identidad) { console.error('Falta --identidad <correo del buzón leído>'); process.exit(1); }
    let urgentes = [];
    const fu = C.arg('--urgentes', null);
    if (fu) urgentes = C.leerJson(path.resolve(fu), []) || [];
    const previo = C.leerJson(ARCH, {}) || {};
    const reg = {
      ultimo_iso: new Date().toISOString(),
      identidad,
      identidad_ok: buzon ? identidad === buzon : null,
      urgentes: Array.isArray(urgentes) && urgentes.length ? urgentes : (previo.urgentes || []),
      nota: C.arg('--nota', '') || '',
    };
    fs.mkdirSync(path.dirname(ARCH), { recursive: true });
    fs.writeFileSync(ARCH, JSON.stringify(reg, null, 2), 'utf8');
    console.log(`barrido registrado: ${reg.ultimo_iso} · ${identidad}${reg.identidad_ok === false ? ' · ⚠️ NO es el buzón del dueño' : ''} · urgentes abiertos: ${reg.urgentes.filter((u) => u.estado !== 'atendido').length}`);
    process.exit(0);
  }

  const { buzon, est, horasSin, enJornada, problemas, abiertos } = evaluar(base);
  if (JSON_OUT) {
    console.log(JSON.stringify({ archivo: ARCH, buzon: buzon || null, horasSin, enJornada, problemas, urgentesAbiertos: abiertos, estado: est }, null, 2));
    process.exit(0);
  }
  if (!problemas.length && !abiertos.length) process.exit(0);

  const nombre = C.nombreCorto();
  const L = ['## 📭 VIGÍA DE CORREO'];
  for (const p of problemas) L.push(`- ${p.nivel === 'critico' ? '🔴 CRÍTICO' : '🟠 ALERTA'} · ${p.texto}`);
  if (problemas.length) {
    L.push(`→ Lo PRIMERO de la sesión, antes de retomar cualquier frente: barrido de urgentes del buzón desde ${est && est.ultimo_iso ? est.ultimo_iso.slice(0, 16).replace('T', ' ') + ' UTC' : 'hace 3 días hábiles'} (procedimiento en brief-diario, «Barrido de urgentes») y registrarlo con \`${C.comandoScript('correo-scan.js')} --marcar --identidad <buzón leído>\`.`);
    L.push(`→ Si el buzón no es el de ${nombre}, decírselo en la PRIMERA línea de la respuesta y pedirle que reconecte o que revise su bandeja; nunca seguir callado.`);
  }
  if (abiertos.length) {
    L.push(`- Urgentes abiertos (${abiertos.length}):`);
    for (const u of abiertos.slice(0, 8)) L.push(`  · ${u.asunto || '(sin asunto)'} · de ${u.de || '?'} · recibido ${u.recibido || '?'}${u.fecha_limite ? ' · LÍMITE ' + u.fecha_limite : ''} · ${u.estado || 'sin atender'}`);
  }
  console.log(L.join('\n'));
  process.exit(0);
}
