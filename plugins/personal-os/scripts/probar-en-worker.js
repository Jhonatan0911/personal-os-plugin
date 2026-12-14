#!/usr/bin/env node
/*
 * Personal OS — probar en el segundo equipo (5.3.0, plan «Dos equipos»).
 *
 * El equipo principal se queda sin RAM compilando; el worker (config.json → equipo.rol = "worker") compila y prueba.
 * Este script hace el flujo que antes se hacía a mano: lo empujado en el principal se trae en el worker, se compila y
 * se prueba allá, y el resultado vuelve resumido. Los repos viven en LA MISMA RUTA en los dos equipos.
 *
 *   node probar-en-worker.js --repo <ruta> [--repo <ruta> ...] [--alias pc2] [--sin-npm-ci] [--simular]
 *
 *   --alias       alias de ~/.ssh/config del worker; por defecto config.json → equipo.worker.ssh
 *   --sin-npm-ci  no corre `npm ci` aunque cambie package-lock.json
 *   --simular     dice qué haría (paso 0 local, sin fetch) y no se conecta al worker
 *
 * Pasos:
 *   0. En ESTE equipo, por cada repo: rama (no HEAD separado), árbol limpio (lo que no está en el remoto el worker
 *      no lo ve), `git fetch` y nada sin subir ni por traer respecto a su upstream. Si algo falla se detiene y lo
 *      dice; nunca empuja (el push lo decide el usuario o derivar.js).
 *   1. En el worker, por cada repo: la carpeta existe y es repo (no clona); sin cambios en archivos rastreados (los
 *      no rastreados e ignorados no cuentan ni se tocan); si está en otra rama, `git checkout <rama>`; `git pull --ff-only`; queda en el MISMO commit que este equipo.
 *   2. Lo que corresponde al repo, según el árbol del commit: un .sln en la raíz (o uno solo en el primer nivel) →
 *      `dotnet build` + `dotnet test --no-build`; package.json → `npm ci` (salvo --sin-npm-ci, o si package-lock.json
 *      no cambió y existe node_modules) + `npm test` (`-- --silent` si es jest) y `npm run lint` si existen.
 *      No levanta servidores.
 *   3. RAM libre del worker al terminar.
 * La salida completa de cada paso queda en <OS_HOME>/_worker/<fecha-hora>/<repo>-<paso>.log de ESTE equipo.
 * Salida: 0 todo OK · 1 algún paso falló · 2 detenido en el paso 0.
 *
 * Los comandos remotos van así (PowerShell 5.1 en los dos lados): ssh <alias> "powershell -NoProfile
 * -EncodedCommand <base64 UTF-16LE>", y de la salida se quitan las líneas de CLIXML. El ejecutor se inyecta
 * (o.ejecutor) para probarlo sin red. En el worker git no puede pedir credenciales (GIT_TERMINAL_PROMPT=0,
 * GCM_INTERACTIVE=never). Los archivos ignorados del worker (appsettings locales, node_modules) no se tocan.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('./lib/comun.js');

const MIN = 60000;
const TIEMPOS = { sincronizar: 5 * MIN, 'dotnet-build': 20 * MIN, 'dotnet-test': 20 * MIN, 'npm-ci': 20 * MIN, 'npm-test': 20 * MIN, 'npm-lint': 10 * MIN, ram: 2 * MIN };
const SEGURO = /^[A-Za-z0-9._\/-]+$/;          // ramas y remotos que pasan a cmd sin comillas
const ALIAS_OK = /^[A-Za-z0-9][A-Za-z0-9._-]*$/; // un alias que empiece por «-» sería una opción de ssh

/** Quita usuario/clave de URLs y valores de claves sensibles de cualquier texto que se imprima o guarde (CO-018). */
const limpiar = (s) => String(s || '')
  .replace(/(https?:\/\/)[^@\s/]+@/gi, '$1***@')
  .replace(/\b(password|pwd|passwd|token|secret|apikey|api_key|clave)(\s*[=:]\s*)("[^"]*"|[^;\s,"]+)/gi, '$1$2***');

/** Quita las líneas de serialización de PowerShell (CLIXML) que llegan por ssh. */
const filtrarClixml = (s) => String(s || '').split(/\r?\n/).filter((l) => !/^#< CLIXML/.test(l) && !/^<Objs/.test(l)).join('\n');

const cola = (s, n = 15) => limpiar(s).split(/\r?\n/).filter((l) => l.trim()).slice(-n).join('\n');
const ultimaLinea = (s) => limpiar(s).split(/\r?\n/).filter(Boolean).slice(-2).join(' · ').slice(0, 300);
const duracion = (ms) => (ms >= MIN ? `${Math.floor(ms / MIN)} min ${Math.round((ms % MIN) / 1000)} s` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
const comillasPs = (s) => `'${String(s).replace(/'/g, "''")}'`;

function git(cwd, args, o = {}) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true, timeout: o.timeout || 120000, maxBuffer: 32 * 1024 * 1024,
    env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }) });
  return { ok: r.status === 0, codigo: r.status, out: String(r.stdout || ''), err: limpiar(r.stderr || (r.error && r.error.message) || '') };
}

/* ---------------------------------------------------------------------------------------------------------------
 * Cifras de las pruebas
 * ------------------------------------------------------------------------------------------------------------- */

const num = (l, re) => { const m = l.match(re); return m ? Number(m[m.length - 1]) : null; };

/**
 * `dotnet test` en español o inglés → { pasadas, fallidas, total } o null si no hay cifras.
 * Formato clásico (una línea por ensamblado, se suman): «Passed!  - Failed: 0, Passed: 12, Skipped: 0, Total: 12» ·
 * «Correcto! - Con error: 0, Superado: 12, Omitido: 0, Total: 12». Si hay una línea de resumen general
 * («Test summary: total: 12, failed: 0, succeeded: 12» · «Resumen de pruebas: …») manda esa.
 */
function cifrasDotnet(salida) {
  const lineas = C.sinTildes(salida).split(/\r?\n/);
  const RE_TOTAL = /\btotal\s*:\s*(\d+)/;
  const RE_PASA = /\b(passed|succeeded|superado|superadas|correcto|correctas|aprobadas?)\s*:\s*(\d+)/;
  const RE_FALLA = /\b(failed|con errore?s?|errores|fallidas?|incorrectas?)\s*:\s*(\d+)/;
  const resumen = lineas.filter((l) => /(test summary|resumen de (las )?pruebas)/.test(l) && RE_TOTAL.test(l));
  const usar = resumen.length ? resumen.slice(-1) : lineas.filter((l) => RE_TOTAL.test(l) && RE_PASA.test(l));
  if (!usar.length) return null;
  let pasadas = 0, fallidas = 0, total = 0;
  for (const l of usar) { total += num(l, RE_TOTAL) || 0; pasadas += num(l, RE_PASA) || 0; fallidas += num(l, RE_FALLA) || 0; }
  return { pasadas, fallidas, total };
}

/** jest: «Tests:       1 failed, 2 skipped, 11 passed, 14 total» → { pasadas, fallidas, total } o null. */
function cifrasJest(salida) {
  const l = String(salida || '').split(/\r?\n/).filter((x) => /^\s*Tests:\s/.test(x)).pop();
  if (!l) return null;
  const total = num(l, /(\d+)\s+total/);
  if (total === null) return null;
  return { pasadas: num(l, /(\d+)\s+passed/) || 0, fallidas: num(l, /(\d+)\s+failed/) || 0, total };
}

const textoCifras = (c) => (c ? `${c.pasadas}/${c.total} pruebas pasadas${c.fallidas ? `, ${c.fallidas} con error` : ''}` : '');

/* ---------------------------------------------------------------------------------------------------------------
 * Paso 0 y detección (en este equipo, sobre el commit que se va a probar)
 * ------------------------------------------------------------------------------------------------------------- */

/** Salida de `git status --porcelain=v1 -z` → rutas (los renombres traen la de origen aparte). */
function rutasPorcelain(texto) {
  const partes = String(texto || '').split('\0');
  const out = [];
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (p.length < 4) continue;
    out.push(`${p.slice(0, 2).trim() || '?'} ${p.slice(3)}`);
    if (p[0] === 'R' || p[0] === 'C') i++;
  }
  return out;
}

/** Qué correr según el árbol del commit: { sln, slnNota, npm: { test, jest, lint } | null }. */
function detectar(repo, ref = 'HEAD') {
  const archivos = git(repo, ['ls-tree', '-r', '--name-only', ref]).out.split(/\r?\n/).filter(Boolean);
  const esSln = (f) => /\.slnx?$/i.test(f);
  const raiz = archivos.filter((f) => !f.includes('/') && esSln(f));
  const nivel1 = archivos.filter((f) => f.split('/').length === 2 && esSln(f));
  let sln = null, slnNota = '';
  if (raiz.length === 1) sln = raiz[0];
  else if (raiz.length > 1) slnNota = `hay ${raiz.length} soluciones en la raíz (${raiz.join(', ')}): no se sabe cuál compilar`;
  else if (nivel1.length === 1) sln = nivel1[0];
  else if (nivel1.length > 1) slnNota = `hay ${nivel1.length} soluciones en el primer nivel (${nivel1.join(', ')}) y ninguna en la raíz: no se sabe cuál compilar`;
  let npm = null;
  if (archivos.includes('package.json')) {
    let pkg = {};
    try { pkg = JSON.parse(git(repo, ['show', `${ref}:package.json`]).out.replace(/^﻿/, '')); } catch (e) { pkg = {}; }
    const s = pkg.scripts || {};
    const test = typeof s.test === 'string' && s.test.trim() && !/no test specified/i.test(s.test) ? s.test : null;
    const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);
    npm = { test: !!test, jest: !!test && (/\bjest\b/.test(test) || !!deps.jest), lint: typeof s.lint === 'string' && !!s.lint.trim(), lock: archivos.includes('package-lock.json') };
  }
  return { sln, slnNota, npm };
}

/** Paso 0 de un repo. { ok, detalle, repo, nombre, rama, remoto, sha, plan }. */
function paso0(rutaRepo, o = {}) {
  const repo = path.resolve(rutaRepo);
  const base = { ok: false, repo, nombre: path.basename(repo) };
  if (!fs.existsSync(repo)) return Object.assign(base, { detalle: `${repo} no existe en este equipo` });
  const top = git(repo, ['rev-parse', '--show-toplevel']);
  if (!top.ok) return Object.assign(base, { detalle: `${repo} no es un repositorio git (${ultimaLinea(top.err)})` });
  const raiz = path.resolve(top.out.trim());
  base.repo = raiz; base.nombre = path.basename(raiz);
  const rama = git(raiz, ['rev-parse', '--abbrev-ref', 'HEAD']).out.trim();
  if (!rama || rama === 'HEAD') return Object.assign(base, { detalle: 'HEAD separado: no hay rama que el worker pueda traer' });
  if (!SEGURO.test(rama)) return Object.assign(base, { detalle: `la rama «${rama}» tiene caracteres que no se pasan al worker sin riesgo` });
  base.rama = rama;
  const st = git(raiz, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (!st.ok) return Object.assign(base, { detalle: `git status falló: ${ultimaLinea(st.err)}` });
  const sucios = rutasPorcelain(st.out);
  if (sucios.length) {
    return Object.assign(base, { sucios, detalle: `${sucios.length} archivo(s) sin commit (lo que no está en el remoto el worker no lo ve): ${sucios.slice(0, 20).join(', ')}${sucios.length > 20 ? '…' : ''}` });
  }
  const remoto = git(raiz, ['config', `branch.${rama}.remote`]).out.trim();
  const up = git(raiz, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  if (!remoto || !up.ok) return Object.assign(base, { detalle: `la rama ${rama} no sigue a ninguna remota: súbela primero (git push -u <remoto> ${rama})` });
  if (!SEGURO.test(remoto)) return Object.assign(base, { detalle: `el remoto «${remoto}» tiene caracteres que no se pasan al worker sin riesgo` });
  base.remoto = remoto;
  let notaFetch = '';
  if (o.simular) notaFetch = ' (sin fetch: simulación)';
  else {
    const f = git(raiz, ['fetch', remoto], { timeout: 180000 });
    if (!f.ok) return Object.assign(base, { detalle: `git fetch ${remoto} falló: ${ultimaLinea(f.err)}` });
  }
  const lr = git(raiz, ['rev-list', '--left-right', '--count', '@{u}...HEAD']).out.trim().split(/\s+/).map(Number);
  const [detras, adelante] = [lr[0] || 0, lr[1] || 0];
  base.sha = git(raiz, ['rev-parse', 'HEAD']).out.trim();
  if (adelante) return Object.assign(base, { adelante, detalle: `${adelante} commit(s) sin subir a ${up.out.trim()}${notaFetch}: el worker no los ve. Empuja primero (este script no empuja)` });
  if (detras) return Object.assign(base, { detras, detalle: `${up.out.trim()} tiene ${detras} commit(s) que este equipo no tiene${notaFetch}: el worker probaría otra cosa. Haz pull primero` });
  base.plan = detectar(raiz);
  return Object.assign(base, { ok: true, detalle: `${rama} @ ${base.sha.slice(0, 8)}, al día con ${up.out.trim()}${notaFetch}` });
}

/* ---------------------------------------------------------------------------------------------------------------
 * Scripts remotos (PowerShell 5.1). Todo comando nativo va por `cmd /c "… 2>&1"`: en 5.1 redirigir el stderr de un
 * ejecutable dentro de PowerShell lo envuelve en ErrorRecords.
 * ------------------------------------------------------------------------------------------------------------- */

const CABECERA = [
  "$ErrorActionPreference='Continue'", "$ProgressPreference='SilentlyContinue'",
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  "$env:GIT_TERMINAL_PROMPT='0'", "$env:GCM_INTERACTIVE='never'", "$env:CI='true'",
  "function X([string]$c){ cmd /c \"chcp 65001>nul & $c 2>&1\" }",
  "function Q([string]$c){ cmd /c \"chcp 65001>nul & $c 2>nul\" }",
].join('\n');

function psEnRepo(repo, cuerpo) {
  return [CABECERA, `$r=${comillasPs(repo)}`,
    "if (-not (Test-Path -LiteralPath $r)) { \"@@POS error=no-existe\"; exit 3 }",
    'Set-Location -LiteralPath $r', cuerpo].join('\n');
}

function psSincronizar(p) {
  return psEnRepo(p.repo, [
    "X 'git rev-parse --show-toplevel' | Out-Null",
    "if ($LASTEXITCODE -ne 0) { \"@@POS error=no-repo\"; exit 3 }",
    "$antes=(Q 'git rev-parse HEAD' | Select-Object -First 1)",
    '"@@POS antes=$antes"',
    "$sucio=@(Q 'git status --porcelain --untracked-files=no')",
    "if ($sucio.Count -gt 0) { \"@@POS error=sucio\"; $sucio; exit 4 }",
    "$actual=(Q 'git rev-parse --abbrev-ref HEAD' | Select-Object -First 1)",
    `if ($actual -ne '${p.rama}') {`,
    `  X 'git fetch ${p.remoto}'`,
    `  X 'git checkout ${p.rama}'; if ($LASTEXITCODE -ne 0) { "@@POS error=checkout"; exit 5 }`,
    '}',
    "X 'git pull --ff-only'; if ($LASTEXITCODE -ne 0) { \"@@POS error=pull\"; exit 6 }",
    "$despues=(Q 'git rev-parse HEAD' | Select-Object -First 1)",
    '"@@POS despues=$despues"',
    "if ($antes -and $antes -match '^[0-9a-f]{40}$') { X \"git diff --quiet $antes $despues -- package-lock.json\" | Out-Null; \"@@POS lock_cambio=$LASTEXITCODE\" } else { \"@@POS lock_cambio=1\" }",
    "\"@@POS node_modules=$([int](Test-Path -LiteralPath 'node_modules'))\"",
    `if ($despues -ne '${p.sha}') { "@@POS error=otro-commit"; exit 7 }`,
    'exit 0',
  ].join('\n'));
}

const psComando = (repo, comando) => psEnRepo(repo, `X ${comillasPs(comando)}\nexit $LASTEXITCODE`);

const PS_RAM = [CABECERA,
  '$o=Get-CimInstance Win32_OperatingSystem',
  '"@@POS ram_libre_kb=$($o.FreePhysicalMemory) ram_total_kb=$($o.TotalVisibleMemorySize)"', 'exit 0'].join('\n');

/** Marcas «@@POS clave=valor» de la salida remota. */
function marcas(salida) {
  const m = {};
  for (const l of String(salida || '').split(/\r?\n/)) {
    if (!/^@@POS /.test(l)) continue;
    for (const par of l.slice(6).trim().split(/\s+/)) { const i = par.indexOf('='); if (i > 0) m[par.slice(0, i)] = par.slice(i + 1); }
  }
  return m;
}

const MOTIVOS = {
  'no-existe': 'la carpeta no existe en el worker (este script no clona: clónala ahí en la misma ruta)',
  'no-repo': 'la carpeta existe en el worker pero no es un repositorio git',
  sucio: 'el worker tiene cambios sin commit en archivos rastreados: no se toca (revísalos allá)',
  checkout: 'git checkout de la rama falló en el worker',
  pull: 'git pull --ff-only falló en el worker (¿divergió o pide credenciales?)',
  'otro-commit': 'después del pull el worker quedó en otro commit que este equipo',
};

/* ---------------------------------------------------------------------------------------------------------------
 * Ejecutor real
 * ------------------------------------------------------------------------------------------------------------- */

/** ssh <alias> "powershell -NoProfile -NonInteractive -EncodedCommand <b64>" → { codigo, salida, ms, timeout }. */
function ejecutorSsh(alias, script, o = {}) {
  const codificado = Buffer.from(script, 'utf16le').toString('base64');
  const remoto = `powershell -NoProfile -NonInteractive -EncodedCommand ${codificado}`;
  if (remoto.length > 8000) return { codigo: -1, salida: `el comando codificado mide ${remoto.length} caracteres y cmd del worker acepta 8.191`, ms: 0 };
  const t0 = Date.now();
  const r = spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', alias, remoto],
    { encoding: 'utf8', windowsHide: true, timeout: o.timeoutMs || 20 * MIN, maxBuffer: 256 * 1024 * 1024 });
  const timeout = !!(r.error && r.error.code === 'ETIMEDOUT');
  let salida = filtrarClixml(String(r.stdout || '') + (r.stderr ? `\n${r.stderr}` : ''));
  if (r.error && !timeout) salida += `\n${r.error.message}`;
  return { codigo: r.status === null ? -1 : r.status, salida, ms: Date.now() - t0, timeout };
}

/* ---------------------------------------------------------------------------------------------------------------
 * Flujo
 * ------------------------------------------------------------------------------------------------------------- */

function aliasDeConfig() {
  const e = C.config().equipo || {};
  const w = e.worker && typeof e.worker === 'object' ? e.worker : {};
  return w.ssh ? String(w.ssh).trim() : '';
}

function sello(d = new Date()) {
  const a = C.ahora(d);
  return `${a.ymd.replace(/-/g, '')}-${a.hm.replace(':', '')}${C.pad(d.getSeconds())}`;
}

/**
 * Corre el flujo. o = { repos: [rutas], alias, sinNpmCi, simular, ejecutor, ahora }.
 * Devuelve { codigo, alias, simular, repos: [{ …paso0, pasos: [{ paso, estado, cifras, ms, cola, log, nota }] }], ram, dirLogs, error }.
 */
function probar(o = {}) {
  const res = { codigo: 0, simular: !!o.simular, repos: [], ram: null, dirLogs: null, error: null };
  const rutas = [].concat(o.repos || []).filter(Boolean);
  if (!rutas.length) { res.codigo = 2; res.error = 'falta --repo <ruta> (uno o varios)'; return res; }
  const alias = String(o.alias || aliasDeConfig() || '').trim();
  if (!alias) {
    res.codigo = 2;
    res.error = `no sé a qué equipo conectarme: pasa --alias <alias de ~/.ssh/config> o pon en ${path.join(C.OS_HOME, 'config.json').replace(/\\/g, '/')} → "equipo": { "worker": { "ssh": "<alias>" } }`;
    return res;
  }
  if (!ALIAS_OK.test(alias)) { res.codigo = 2; res.error = `alias «${alias}» no válido (letras, números, punto, guion y guion bajo; sin «-» al inicio)`; return res; }
  res.alias = alias;

  // 0. este equipo
  for (const r of rutas) res.repos.push(Object.assign(paso0(r, { simular: o.simular }), { pasos: [] }));
  if (res.repos.some((r) => !r.ok)) { res.codigo = 2; return res; }

  const planDe = (r) => {
    const pl = [{ paso: 'sincronizar', que: `checkout ${r.rama} si hace falta · git pull --ff-only · comprobar ${r.sha.slice(0, 8)}` }];
    if (r.plan.sln) pl.push({ paso: 'dotnet-build', que: `dotnet build "${r.plan.sln}"` }, { paso: 'dotnet-test', que: `dotnet test "${r.plan.sln}" --no-build` });
    if (r.plan.npm) {
      pl.push({ paso: 'npm-ci', que: o.sinNpmCi ? 'omitido (--sin-npm-ci)' : 'npm ci (salvo que package-lock.json no cambie y exista node_modules)' });
      if (r.plan.npm.test) pl.push({ paso: 'npm-test', que: r.plan.npm.jest ? 'npm test -- --silent' : 'npm test' });
      if (r.plan.npm.lint) pl.push({ paso: 'npm-lint', que: 'npm run lint' });
    }
    return pl;
  };

  if (o.simular) {
    for (const r of res.repos) r.pasos = planDe(r).map((p) => ({ paso: p.paso, estado: 'SIMULADO', nota: p.que }));
    return res;
  }

  const ejecutor = o.ejecutor || ejecutorSsh;
  res.dirLogs = path.join(C.OS_HOME, '_worker', sello(o.ahora ? new Date(o.ahora) : new Date()));
  fs.mkdirSync(res.dirLogs, { recursive: true });
  let sinConexion = null;

  const correr = (r, paso, script) => {
    if (sinConexion) return { paso, estado: 'OMITIDO', nota: `sin conexión con ${alias}` };
    const t0 = Date.now();
    let x;
    try { x = ejecutor(alias, script, { timeoutMs: TIEMPOS[paso], paso, repo: r.repo }) || {}; } catch (e) { x = { codigo: -1, salida: e.message }; }
    const ms = Number.isFinite(x.ms) ? x.ms : Date.now() - t0;
    const salida = limpiar(filtrarClixml(x.salida));
    const log = path.join(res.dirLogs, `${r.nombre}-${paso}.log`);
    try { fs.writeFileSync(log, salida, 'utf8'); } catch (e) { /* el resumen igual sale */ }
    const p = { paso, estado: x.codigo === 0 ? 'OK' : 'FALLO', ms, log, salida, codigo: x.codigo };
    if (x.timeout) p.nota = `se cortó a los ${duracion(TIEMPOS[paso])} (puede seguir corriendo en el worker)`;
    if (x.codigo === 255) { sinConexion = ultimaLinea(salida) || 'ssh devolvió 255'; p.nota = `no se pudo conectar por ssh a ${alias}: ${sinConexion}`; }
    if (p.estado === 'FALLO') p.cola = cola(salida);
    return p;
  };

  for (const r of res.repos) {
    const s = correr(r, 'sincronizar', psSincronizar(r));
    const m = marcas(s.salida);
    if (s.estado === 'FALLO' && !s.nota) s.nota = MOTIVOS[m.error] || `código ${s.codigo}`;
    if (m.error === 'otro-commit') s.nota += ` (worker ${String(m.despues || '?').slice(0, 8)}, este equipo ${r.sha.slice(0, 8)})`;
    if (s.estado === 'OK') {
      const antes = /^[0-9a-f]{40}$/.test(m.antes || '') ? m.antes : null;
      s.nota = antes === m.despues ? `ya estaba en ${r.sha.slice(0, 8)}` : `${antes ? antes.slice(0, 8) : '(sin commit)'} → ${String(m.despues || r.sha).slice(0, 8)}`;
    }
    r.pasos.push(s);
    const omitir = (paso, nota) => r.pasos.push({ paso, estado: 'OMITIDO', nota });
    if (s.estado !== 'OK') {
      for (const p of planDe(r).slice(1)) omitir(p.paso, 'la sincronización falló');
      continue;
    }
    if (r.plan.slnNota) omitir('dotnet', r.plan.slnNota);
    if (r.plan.sln) {
      const b = correr(r, 'dotnet-build', psComando(r.repo, `dotnet build "${r.plan.sln}"`));
      if (b.estado === 'FALLO' && /\bNU19\d\d\b/.test(b.salida || '')) b.nota = 'avisos de vulnerabilidad de NuGet (NU19xx) tratados como error: es un hallazgo real del repo, no del worker';
      r.pasos.push(b);
      if (b.estado !== 'OK') omitir('dotnet-test', 'el build falló');
      else {
        const t = correr(r, 'dotnet-test', psComando(r.repo, `dotnet test "${r.plan.sln}" --no-build`));
        t.cifras = cifrasDotnet(t.salida);
        r.pasos.push(t);
      }
    }
    if (r.plan.npm) {
      let ciOk = true;
      const lockCambio = m.lock_cambio !== '0';
      const hayModulos = m.node_modules === '1';
      if (o.sinNpmCi) omitir('npm-ci', '--sin-npm-ci');
      else if (!lockCambio && hayModulos) omitir('npm-ci', 'package-lock.json sin cambios y node_modules presente');
      else {
        const ci = correr(r, 'npm-ci', psComando(r.repo, 'npm ci'));
        r.pasos.push(ci);
        ciOk = ci.estado === 'OK';
      }
      if (r.plan.npm.test) {
        if (!ciOk) omitir('npm-test', 'npm ci falló');
        else {
          const t = correr(r, 'npm-test', psComando(r.repo, r.plan.npm.jest ? 'npm test -- --silent' : 'npm test'));
          t.cifras = cifrasJest(t.salida);
          r.pasos.push(t);
        }
      }
      if (r.plan.npm.lint) {
        if (!ciOk) omitir('npm-lint', 'npm ci falló');
        else r.pasos.push(correr(r, 'npm-lint', psComando(r.repo, 'npm run lint')));
      }
    }
    if (!r.plan.sln && !r.plan.slnNota && !r.plan.npm) omitir('detección', 'sin .sln ni package.json: no hay nada que compilar ni probar');
  }

  // 3. RAM del worker (informativa: si falla, no cambia el código de salida)
  if (!sinConexion) {
    const ram = correr({ nombre: '_worker', repo: '' }, 'ram', PS_RAM);
    const m = marcas(ram.salida);
    const libre = Number(m.ram_libre_kb), total = Number(m.ram_total_kb);
    res.ram = ram.estado === 'OK' && libre > 0 && total > 0
      ? { libre_gb: Math.round(libre / 1048576 * 10) / 10, total_gb: Math.round(total / 1048576 * 10) / 10 }
      : { error: ultimaLinea(ram.salida) || 'no se pudo leer' };
  }

  const fallo = res.repos.some((r) => r.pasos.some((p) => p.estado === 'FALLO')) || !!sinConexion;
  res.codigo = fallo ? 1 : 0;
  return res;
}

/** Resumen legible (líneas). */
function formatear(res) {
  const L = [];
  const gb = (n) => String(n).replace('.', ',');
  L.push(res.simular ? `Probar en el worker (${res.alias || '?'}) · SIMULACIÓN (no se conecta)` : `Probar en el worker (${res.alias || '?'})`);
  if (res.error) { L.push(`✖ ${res.error}`); return L; }
  for (const r of res.repos) {
    L.push('', `■ ${r.nombre}${r.rama ? ` · ${r.rama}` : ''}`);
    L.push(`  ${r.ok ? '✔' : '✖'} paso 0 (este equipo): ${r.detalle}`);
    for (const p of r.pasos) {
      const marca = p.estado === 'OK' ? '✔' : p.estado === 'FALLO' ? '✖' : '·';
      const partes = [p.estado, textoCifras(p.cifras), Number.isFinite(p.ms) ? duracion(p.ms) : '', p.nota || ''].filter(Boolean);
      L.push(`  ${marca} ${p.paso}: ${partes.join(' · ')}`);
      if (p.cola) L.push(...p.cola.split('\n').map((l) => `      │ ${l}`));
      if (p.log && p.estado === 'FALLO') L.push(`      log: ${p.log.replace(/\\/g, '/')}`);
    }
  }
  if (res.ram) L.push('', res.ram.error ? `RAM del worker: no se pudo leer (${res.ram.error})` : `RAM libre del worker al terminar: ${gb(res.ram.libre_gb)} de ${gb(res.ram.total_gb)} GB`);
  if (res.dirLogs) L.push(`Salida completa de cada paso: ${res.dirLogs.replace(/\\/g, '/')}`);
  if (res.codigo === 2) L.push('', 'Detenido en el paso 0: no se tocó el worker. Corrige lo de arriba (commit, push o pull) y vuelve a correrlo.');
  else if (res.codigo === 1) L.push('', 'Algún paso falló (arriba, con sus últimas líneas y el log completo).');
  else if (!res.simular) L.push('', 'Todo OK en el worker.');
  return L;
}

/** Todos los valores de un argumento repetible (--repo a --repo b). */
function argsMultiples(nombre, argv = process.argv) {
  const out = [];
  for (let i = 0; i < argv.length; i++) if (argv[i] === nombre && argv[i + 1] && !argv[i + 1].startsWith('--')) out.push(argv[i + 1]);
  return out;
}

module.exports = { probar, formatear, paso0, detectar, cifrasDotnet, cifrasJest, filtrarClixml, limpiar, marcas, argsMultiples,
  psSincronizar, psComando, ejecutorSsh, TIEMPOS, ALIAS_OK, comillasPs, aliasDeConfig };

if (require.main === module) {
  const res = probar({ repos: argsMultiples('--repo'), alias: C.arg('--alias', null), sinNpmCi: process.argv.includes('--sin-npm-ci'), simular: process.argv.includes('--simular') });
  console.log(formatear(res).join('\n'));
  process.exit(res.codigo);
}
