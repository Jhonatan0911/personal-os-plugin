#!/usr/bin/env node
/*
 * Personal OS — derivar el frente activo al segundo equipo (5.1.0, plan «Dos equipos»).
 *
 * Se usa cuando el vigía de RAM propone derivar y el usuario dice que sí, DESPUÉS de la skill checkpoint (que deja el
 * handoff con el siguiente paso exacto). Nunca corre solo. Por defecto SIMULA: dice qué haría y no escribe nada;
 * solo con --aplicar lo hace.
 *
 *   node derivar.js --repo <ruta del repo de código del frente>             # simula
 *   node derivar.js --repo <ruta> --aplicar                                  # lo hace
 *   Opciones: --os <ruta del repo personal-os> (por defecto, el repo git que contiene la carpeta de estado)
 *             --sin-cerebro (no corre cerebro-sync)
 *
 * Pasos (cada uno que falla se reporta y los demás siguen, CO-092; salvo el primero, que detiene todo):
 *   a. La rama actual del repo cumple ^(feature|bugfix|hotfix)/<CLAVE>-<n> y no es develop/qa/staging/main/master.
 *      Si no, se detiene y lo dice: no se empuja código sin clave ni a una rama protegida.
 *   b. Lista los archivos cambiados y los no rastreados que no están ignorados; con --aplicar los agrega POR NOMBRE
 *      (nunca `git add -A` ni `.`, CO-078), hace commit «WIP <CLAVE>: derivado al PC2» y `git push -u origin <rama>`.
 *      Nunca --force ni --no-verify: si el remoto divergió o un hook rechaza, se reporta.
 *   c. personal-os: empuja solo lo que ya está commiteado y solo si es fast-forward; lo que esté sin commit se lista
 *      y no se toca.
 *   d. cerebro-sync --aplicar.
 *   e. Una línea en la bitácora (bitacora-append.js): qué se derivó, a qué hora y desde qué rama.
 * Salida: 0 todo bien · 1 algún paso falló · 2 detenido por la rama.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('./lib/comun.js');

const RAMA_OK = /^(feature|bugfix|hotfix)\/([A-Z][A-Z0-9]*-\d+)/;
const PROTEGIDAS = ['develop', 'qa', 'staging', 'main', 'master'];

/** a. ¿Se puede empujar esta rama? { ok, clave, motivo }. */
function validarRama(rama) {
  const r = String(rama || '').trim();
  if (!r || r === 'HEAD') return { ok: false, motivo: 'no hay rama (HEAD separado): no hay a dónde empujar' };
  if (PROTEGIDAS.includes(r.toLowerCase())) return { ok: false, motivo: `«${r}» es una rama protegida: nunca se empuja WIP ahí` };
  const m = r.match(RAMA_OK);
  if (!m) return { ok: false, motivo: `«${r}» no sigue feature|bugfix|hotfix/<CLAVE>-<número> (sin clave de Jira no se empuja)` };
  return { ok: true, clave: m[2] };
}

/** Salida de `git status --porcelain=v1 -z` → [{ xy, ruta }] (los renombres traen la ruta vieja aparte: se salta). */
function parsearPorcelain(texto) {
  const partes = String(texto || '').split('\0');
  const out = [];
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (p.length < 4) continue;
    const xy = p.slice(0, 2), ruta = p.slice(3);
    if (xy === '!!') continue;
    out.push({ xy, ruta });
    if (xy[0] === 'R' || xy[0] === 'C') i++;   // la siguiente es la ruta de origen
  }
  return out;
}

/** Quita usuario/clave de una URL que git pueda imprimir (CO-018). */
const limpiar = (s) => String(s || '').replace(/(https?:\/\/)[^@\s/]+@/gi, '$1***@').trim();

function git(cwd, args, o = {}) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true, timeout: o.timeout || 120000, maxBuffer: 32 * 1024 * 1024,
    env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0' }) });
  return { ok: r.status === 0, codigo: r.status, out: String(r.stdout || ''), err: limpiar(r.stderr || (r.error && r.error.message) || '') };
}

const ultimaLinea = (s) => limpiar(s).split(/\r?\n/).filter(Boolean).slice(-2).join(' · ').slice(0, 300);

/** c. Repo personal-os: --os, o el repo git que contiene la carpeta de estado. */
function repoOS(explicito) {
  if (explicito) return path.resolve(explicito);
  const est = C.stateDir();
  if (!est || !fs.existsSync(est)) return null;
  const r = git(est, ['rev-parse', '--show-toplevel']);
  return r.ok ? path.resolve(r.out.trim()) : null;
}

/**
 * Corre la derivación. o = { repo, aplicar, os, sinCerebro, ahora }. Devuelve { codigo, pasos: [{ paso, ok, detalle }] }.
 * Nunca lanza: un error inesperado de un paso queda como fallo de ese paso.
 */
function derivar(o) {
  const aplicar = !!o.aplicar;
  const pasos = [];
  const anota = (paso, ok, detalle) => { pasos.push({ paso, ok, detalle }); return ok; };
  const repo = path.resolve(o.repo || process.cwd());

  // a. rama
  const top = git(repo, ['rev-parse', '--show-toplevel']);
  if (!top.ok) { anota('a. rama', false, `${repo} no es un repositorio git (${ultimaLinea(top.err)})`); return { codigo: 2, pasos }; }
  const rama = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']).out.trim();
  const v = validarRama(rama);
  if (!v.ok) { anota('a. rama', false, `${v.motivo}. Detenido: no se derivó nada.`); return { codigo: 2, pasos }; }
  anota('a. rama', true, `${rama} (clave ${v.clave})`);

  // b. WIP del repo de código
  let resumenB = 'sin cambios', shaWip = null;
  try {
    const gitDir = git(repo, ['rev-parse', '--git-dir']).out.trim();
    const gd = path.resolve(repo, gitDir);
    const aMedias = ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD'].filter((f) => fs.existsSync(path.join(gd, f)));
    if (aMedias.length) throw new Error(`hay una operación a medias (${aMedias.join(', ')}): termínala o abórtala antes de derivar`);
    const st = git(repo, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
    if (!st.ok) throw new Error(`git status falló: ${ultimaLinea(st.err)}`);
    const archivos = parsearPorcelain(st.out);
    const nombres = [...new Set(archivos.map((a) => a.ruta))];
    const lista = archivos.map((a) => `${a.xy.trim() || '?'} ${a.ruta}`).join(', ');
    const origen = git(repo, ['remote', 'get-url', 'origin']);
    if (!origen.ok) throw new Error('el repo no tiene remoto «origin»');
    if (!aplicar) {
      resumenB = nombres.length ? `${nombres.length} archivo(s)` : 'sin cambios';
      anota('b. WIP y push', true, `SIMULACIÓN · ${nombres.length ? `agregaría por nombre ${nombres.length} archivo(s): ${lista.slice(0, 600)}; commit «WIP ${v.clave}: derivado al PC2»` : 'nada que commitear'}; git push -u origin ${rama}`);
    } else {
      for (let i = 0; i < nombres.length; i += 50) {
        const ad = git(repo, ['add', '--', ...nombres.slice(i, i + 50)]);
        if (!ad.ok) throw new Error(`git add falló: ${ultimaLinea(ad.err)}`);
      }
      const hayStage = !git(repo, ['diff', '--cached', '--quiet']).ok;
      let msgCommit = 'sin cambios que commitear';
      if (hayStage) {
        const cm = git(repo, ['commit', '-m', `WIP ${v.clave}: derivado al PC2`]);
        if (!cm.ok) throw new Error(`el commit falló (¿un hook lo rechazó?): ${ultimaLinea(cm.err || cm.out)}`);
        shaWip = git(repo, ['rev-parse', '--short', 'HEAD']).out.trim();
        msgCommit = `commit ${shaWip} con ${nombres.length} archivo(s)`;
      }
      const ps = git(repo, ['push', '-u', 'origin', rama], { timeout: 300000 });
      if (!ps.ok) throw new Error(`${msgCommit}, pero el push falló: ${ultimaLinea(ps.err)}`);
      resumenB = msgCommit;
      anota('b. WIP y push', true, `${msgCommit}; push de ${rama} a origin hecho`);
    }
  } catch (e) { resumenB = 'falló'; anota('b. WIP y push', false, limpiar(e.message)); }

  // c. personal-os: solo lo commiteado y solo fast-forward
  let resumenC = 'sin tocar';
  try {
    const osr = repoOS(o.os);
    if (!osr) throw new Error('no encontré el repo personal-os (ni --os ni un repo git alrededor de la carpeta de estado)');
    if (path.resolve(osr) === path.resolve(top.out.trim())) throw new Error('el repo personal-os es el mismo del frente: ya se trató en el paso b');
    const st = git(osr, ['status', '--porcelain=v1', '-z']);
    const pendientes = parsearPorcelain(st.out).map((a) => a.ruta);
    const nota = pendientes.length ? ` · ${pendientes.length} archivo(s) sin commit, NO se tocan ni viajan: ${pendientes.slice(0, 15).join(', ')}${pendientes.length > 15 ? '…' : ''}` : '';
    const ramaOs = git(osr, ['rev-parse', '--abbrev-ref', 'HEAD']).out.trim();
    const up = git(osr, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
    if (!up.ok) throw new Error(`la rama ${ramaOs} de personal-os no sigue a ninguna remota: no se empuja${nota}`);
    const remota = up.out.trim();
    if (aplicar) {
      const nombreRemoto = remota.split('/')[0];
      const f = git(osr, ['fetch', nombreRemoto], { timeout: 180000 });
      if (!f.ok) throw new Error(`git fetch falló: ${ultimaLinea(f.err)}${nota}`);
    }
    const ff = git(osr, ['merge-base', '--is-ancestor', remota, 'HEAD']);
    if (!ff.ok) throw new Error(`${remota} tiene commits que este equipo no tiene: no es fast-forward y no se empuja (haz pull primero)${nota}`);
    const adelante = Number(git(osr, ['rev-list', '--count', `${remota}..HEAD`]).out.trim()) || 0;
    if (!adelante) { resumenC = 'al día'; anota('c. personal-os', true, `${ramaOs} ya está al día con ${remota}${aplicar ? '' : ' (sin fetch: simulación)'}${nota}`); }
    else if (!aplicar) { resumenC = `${adelante} commit(s)`; anota('c. personal-os', true, `SIMULACIÓN · empujaría ${adelante} commit(s) de ${ramaOs} a ${remota} (fast-forward según la copia local; con --aplicar hace fetch antes)${nota}`); }
    else {
      const ps = git(osr, ['push'], { timeout: 300000 });
      if (!ps.ok) throw new Error(`el push de personal-os falló: ${ultimaLinea(ps.err)}${nota}`);
      resumenC = `${adelante} commit(s) empujados`;
      anota('c. personal-os', true, `${adelante} commit(s) de ${ramaOs} empujados a ${remota}${nota}`);
    }
  } catch (e) { resumenC = 'falló'; anota('c. personal-os', false, limpiar(e.message)); }

  // d. cerebro-sync
  let resumenD = 'omitido';
  if (o.sinCerebro) anota('d. cerebro-sync', true, 'omitido (--sin-cerebro)');
  else {
    const cs = path.join(C.SCRIPTS_DIR, 'cerebro-sync.js');
    if (!fs.existsSync(cs)) { resumenD = 'falló'; anota('d. cerebro-sync', false, `no existe ${cs}`); }
    else if (!aplicar) { resumenD = 'simulado'; anota('d. cerebro-sync', true, 'SIMULACIÓN · correría cerebro-sync.js --aplicar'); }
    else {
      const r = spawnSync(process.execPath, [cs, '--aplicar'], { encoding: 'utf8', windowsHide: true, timeout: 15 * 60000, maxBuffer: 16 * 1024 * 1024 });
      const ok = r.status === 0;
      resumenD = ok ? 'sincronizado' : 'falló';
      anota('d. cerebro-sync', ok, ultimaLinea(ok ? r.stdout : (r.stderr || r.stdout || (r.error && r.error.message))) || (ok ? 'hecho' : 'falló sin mensaje'));
    }
  }

  // e. bitácora
  const hora = C.ahora(o.ahora ? new Date(o.ahora) : new Date()).hm;
  const linea = `Derivado al PC2 a las ${hora}: ${path.basename(top.out.trim())} en la rama ${rama} (${resumenB}); personal-os: ${resumenC}; cerebro: ${resumenD}. Seguir en el PC2 con retomar (git pull de ${rama}).`;
  if (!aplicar) anota('e. bitácora', true, `SIMULACIÓN · anotaría: «${linea}»`);
  else {
    const r = spawnSync(process.execPath, [path.join(C.SCRIPTS_DIR, 'bitacora-append.js'), linea], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    anota('e. bitácora', r.status === 0, r.status === 0 ? linea : `bitacora-append falló: ${ultimaLinea(r.stderr || r.stdout)}`);
  }

  return { codigo: pasos.every((p) => p.ok) ? 0 : 1, pasos };
}

module.exports = { validarRama, parsearPorcelain, derivar, repoOS, RAMA_OK, PROTEGIDAS };

if (require.main === module) {
  const aplicar = process.argv.includes('--aplicar');
  const r = derivar({ repo: C.arg('--repo', null), os: C.arg('--os', null), aplicar, sinCerebro: process.argv.includes('--sin-cerebro') });
  console.log(aplicar ? 'Derivar al PC2 · APLICANDO' : 'Derivar al PC2 · SIMULACIÓN (no se escribe nada; --aplicar para hacerlo)');
  for (const p of r.pasos) console.log(`${p.ok ? '✔' : '✖'} ${p.paso}: ${p.detalle}`);
  if (r.codigo === 2) console.log('\nDetenido en la rama: no se tocó nada.');
  else if (r.codigo === 1) console.log('\nAlgún paso falló (arriba). Lo que sí salió, salió; corrige y vuelve a correrlo.');
  else if (!aplicar) console.log('\nTodo listo para --aplicar.');
  process.exit(r.codigo);
}
