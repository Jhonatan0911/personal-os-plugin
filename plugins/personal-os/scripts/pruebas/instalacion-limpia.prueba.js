#!/usr/bin/env node
// Prueba de INSTALACIÓN LIMPIA: el plugin como lo recibe alguien nuevo, en carpetas temporales.
// Nació el 25/11/2026: todo funcionaba en el equipo del autor (config completado a mano durante meses) y en
// el de los clientes fallaba la consola, la corteza y la app. Se corre ANTES DE CADA VERSIÓN:
//   node scripts/pruebas/instalacion-limpia.prueba.js
// No toca la instalación real: usa PERSONAL_OS_HOME y una carpeta de estado temporales y un puerto propio.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const SCRIPTS = path.resolve(__dirname, '..');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-limpia-'));
const HOME = path.join(T, 'os-home');
const ESTADO = path.join(T, 'estado');
const PUERTO = 7396;
const env = Object.assign({}, process.env, { PERSONAL_OS_HOME: HOME });
delete env.CLAUDE_PLUGIN_ROOT;

let fallos = 0;
const v = (nombre, ok, detalle) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${nombre}${ok || !detalle ? '' : ' · ' + String(detalle).slice(0, 300)}`); };
const correr = (script, args, entrada) => spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args],
  { env, encoding: 'utf8', input: entrada === undefined ? '' : entrada, timeout: 90000 });
const leerCfg = () => JSON.parse(fs.readFileSync(path.join(HOME, 'config.json'), 'utf8'));
const conEjemplos = (o) => JSON.stringify(o).match(/"\/ruta\/[^"]*"|Nombre de un cliente|nombre-de-un-servidor/g) || [];
const pedir = (ruta) => new Promise((res) => {
  const r = http.get({ host: '127.0.0.1', port: PUERTO, path: ruta, timeout: 5000 }, (x) => { let d = ''; x.on('data', (c) => { d += c; }); x.on('end', () => res({ codigo: x.statusCode, d, loc: x.headers.location })); });
  r.on('error', (e) => res({ codigo: 0, d: e.message })); r.on('timeout', () => { r.destroy(); res({ codigo: 0, d: 'timeout' }); });
});

(async () => {
  try {
    // 1. /os-setup en un equipo sin nada
    const s = correr('os-setup.js', ['--estado', ESTADO, '--owner', 'Persona de Prueba', '--zona', 'America/Bogota']);
    v('os-setup termina bien', s.status === 0, s.stdout + s.stderr);
    const cfg = leerCfg();
    v('config.json sin valores de ejemplo', conEjemplos(cfg).length === 0, conEjemplos(cfg).join(', '));
    v('corteza con carpeta que existe', !!(cfg.conocimiento && cfg.conocimiento.dir && fs.existsSync(cfg.conocimiento.dir)), cfg.conocimiento && cfg.conocimiento.dir);
    v('state.flag activo', fs.readFileSync(path.join(HOME, 'state.flag'), 'utf8').trim() === 'active');
    cfg.servidor = Object.assign({}, cfg.servidor, { puerto: PUERTO });
    fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify(cfg, null, 2));

    // 2. Arranque de sesión y hook de cada prompt
    const ev = JSON.stringify({ prompt: 'hola, prueba de instalación', cwd: ESTADO });
    const si = correr('session-init.js', [], ev);
    v('session-init sale con 0 y carga el OS', si.status === 0 && /PERSONAL OS/i.test(si.stdout), si.stderr || si.stdout.slice(0, 200));
    const ph = correr('prompt-hook.js', ['--medir'], ev);
    v('prompt-hook sale con 0', ph.status === 0, ph.stderr);
    const bit = path.join(ESTADO, 'bitacora');
    const hoy = fs.existsSync(bit) ? fs.readdirSync(bit).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)) : [];
    v('el prompt quedó en la bitácora', hoy.some((f) => fs.readFileSync(path.join(bit, f), 'utf8').includes('prueba de instalación')));
    v('prompt-hook sin errores internos', !/ERROR/.test(ph.stderr), ph.stderr);

    // 2-bis. Tope de los hooks (4.12.0): Claude Code esconde tras una vista previa de 2.000 caracteres toda salida
    // de hook de más de 10.000. Pasó en una instalación real con el preámbulo, el núcleo, el vigía y los hitos.
    process.env.PERSONAL_OS_HOME = HOME;
    const Cm = require(path.join(SCRIPTS, 'lib', 'comun.js'));
    const corto = 'línea corta\n'.repeat(10);
    const largo = Array.from({ length: 3000 }, (_, i) => `- renglón ${i} con algo de texto`).join('\n');
    const sCorto = Cm.salidaHook(corto, 'prueba-corta');
    const sLargo = Cm.salidaHook(largo, 'prueba-larga');
    v('control: lo que cabe sale intacto', sCorto === corto, sCorto.length);
    v('control: lo que no cabe queda por debajo del tope de Claude Code', sLargo.length < Cm.LIMITE_CLAUDE_CODE && sLargo.length <= Cm.topeHook('prueba-larga'), sLargo.length);
    v('control: el recorte avisa y el completo queda en su archivo', /RECORTADO/.test(sLargo) &&
      fs.readFileSync(path.join(HOME, '_hooks', 'prueba-larga.md'), 'utf8') === largo, sLargo.slice(-200));
    v('control: vacío no produce salida', Cm.salidaHook('  \n', 'prueba-vacia') === '');
    // 2-ter. Grafo del cerebro (4.13.0): se construye en una instalación nueva (SQLite o JSON) y responde vecinos.
    fs.mkdirSync(path.join(ESTADO, 'decisiones'), { recursive: true });
    fs.writeFileSync(path.join(ESTADO, 'decisiones', 'D-001 — Prueba.md'), '---\ntipo: decision\nid: D-001\n---\n# D-001 · Prueba\nVer [[D-002]].\n');
    fs.writeFileSync(path.join(ESTADO, 'decisiones', 'D-002 — Otra.md'), '---\ntipo: decision\nid: D-002\n---\n# D-002 · Otra\nNada.\n```\n[[D-001]] en un ejemplo no cuenta\n```\n');
    const gr = correr('cerebro-grafo.js', []);
    v('cerebro-grafo construye el grafo', gr.status === 0 && /Grafo \((sqlite|json)\)/.test(gr.stdout), gr.stdout + gr.stderr);
    const gv = JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'D-002', '--json']).stdout || '{}');
    v('control: D-001 enlaza a D-002 (vecino que entra)', (gv.vecinos || []).some((x) => x.id === 'D-001' && x.sentido === 'entra'), JSON.stringify(gv).slice(0, 200));
    v('control: un enlace dentro de un bloque de código no cuenta', !(gv.vecinos || []).some((x) => x.id === 'D-001' && x.sentido.includes('sale')), JSON.stringify(gv).slice(0, 200));
    v('cerebro-grafo: testigo callado tras construir', correr('cerebro-grafo.js', ['--testigo']).stdout.trim() === '');

    // 2-quater. Orden por relevancia (4.14.0): la nota cuyo título trae el término gana a una bitácora que lo repite.
    fs.mkdirSync(path.join(ESTADO, 'bitacora'), { recursive: true });
    fs.writeFileSync(path.join(ESTADO, 'bitacora', '2026-01-01.md'), '# Bitácora\n' + '- se habló de zanahoria\n'.repeat(40));
    fs.writeFileSync(path.join(ESTADO, 'decisiones', 'D-003 — Zanahoria.md'), '---\nid: D-003\n---\n# D-003 · Zanahoria\nLa zanahoria se decide aquí.\n');
    const ob = correr('os-buscar.js', ['zanahoria', '--sin-vecinos']).stdout;
    const orden = (ob.match(/^ {2}\S.*\(\d+\)$/gm) || []);
    v('control: la decisión con el término en el título sale primero', /D-003/.test(orden[0] || ''), orden.slice(0, 2).join(' | '));

    // 2-quinquies. Notas en cada prompt (4.18.0): una pregunta real trae la nota; lo corto o un comando, nada.
    correr('cerebro-grafo.js', []);
    process.env.PERSONAL_OS_HOME = HOME;
    const Gx = require(path.join(SCRIPTS, 'cerebro-grafo.js'));
    const inj = Gx.notasParaPrompt('¿qué habíamos decidido sobre la zanahoria en el proyecto?');
    v('notas en el prompt: una pregunta real trae la decisión', /D-003/.test(inj), inj.slice(0, 200));
    v('control: un prompt corto no inyecta nada', Gx.notasParaPrompt('hola, sigue') === '');
    // 4.20.0: un comando sin argumentos no inyecta nada; con argumentos, busca con ellos.
    v('control: un comando sin argumentos no inyecta nada', Gx.notasParaPrompt('/retomar') === '');
    v('un comando con tema busca con sus argumentos', /D-003/.test(Gx.notasParaPrompt('/retomar la zanahoria')));

    // 2-sexies. Testigo de contexto (4.19.0): avisa al cruzar cada umbral, una sola vez por sesión.
    const Cx = require(path.join(SCRIPTS, 'contexto.js'));
    const tr = path.join(T, 'transcripcion.jsonl');
    const uso = (n) => JSON.stringify({ message: { usage: { input_tokens: 2, cache_read_input_tokens: n, cache_creation_input_tokens: 0 } } });
    fs.writeFileSync(tr, uso(100000) + '\n');
    const ev2 = { transcript_path: tr, session_id: 'prueba-limpia' };
    v('contexto: por debajo del umbral no avisa', Cx.aviso(ev2) === '');
    fs.appendFileSync(tr, uso(250000) + '\n');
    v('contexto: al cruzar 200 mil avisa', /Contexto: 250 mil/.test(Cx.aviso(ev2)));
    v('control: el mismo umbral no se repite', Cx.aviso(ev2) === '');
    fs.appendFileSync(tr, uso(450000) + '\n');
    v('contexto: al cruzar 400 mil avisa fuerte', /CONTEXTO: 450 mil/.test(Cx.aviso(ev2)));

    for (const [nombre, salida] of [['session-init', si.stdout], ['prompt-hook', ph.stdout],
      ['alcances-scan', correr('alcances-scan.js', [], ev).stdout], ['reglas-scan', correr('reglas-scan.js', [], ev).stdout],
      ['correo-scan', correr('correo-scan.js', [], ev).stdout]]) {
      v(`${nombre}: salida dentro del tope de los hooks (${salida.length} caracteres)`, salida.length < Cm.LIMITE_CLAUDE_CODE, salida.length);
    }

    // 3. La consola
    const b = correr('build-consola.js', []);
    v('build-consola termina bien', b.status === 0, b.stderr);
    v('la consola no dice «sin configurar»', !/sin configurar/i.test(b.stdout), (b.stdout.match(/.*sin configurar.*/i) || [''])[0]);
    const datos = fs.readFileSync(path.join(ESTADO, '_datos', 'datos.js'), 'utf8');
    v('la corteza llega a la consola (vacía, no ausente)', /"notas":\s*\[\]/.test(datos), 'no hay corteza en datos.js');

    // 4. El servidor y la app
    const a = correr('os-servidor.js', ['--asegurar', '--puerto', String(PUERTO)]);
    v('el servidor arranca', a.status === 0 && /Arrancado|Ya corría|Actualizado/.test(a.stdout), a.stdout + a.stderr);
    const raiz = await pedir('/');
    v('/ lleva a la consola', raiz.codigo === 302 && /consola\.html/.test(raiz.loc || ''), raiz.codigo);
    const app = await pedir(raiz.loc || '/estado/consola.html');
    v('la app trae Oficina y ⚙ Config (consola-app.js inyectado)', app.codigo === 200 && app.d.includes('consola-app.js'), app.codigo);
    for (const r of ['/api/estado', '/api/config/agentes', '/api/config/skills', '/api/config/bd', '/api/config/paso-produccion', '/api/config/marcas', '/api/config/terminal']) {
      const x = await pedir(r);
      v(`${r} responde`, x.codigo === 200, `${x.codigo} ${x.d.slice(0, 120)}`);
    }
    // Marcas en una instalación nueva: sin marcas, con las referencias para empezar y la Terminal pidiendo una marca
    const mc = JSON.parse((await pedir('/api/config/marcas')).d || '{}');
    v('Marcas: instalación nueva sin marcas y con referencias', mc.existe === false && (mc.referencias || []).length >= 3, JSON.stringify(mc).slice(0, 160));
    const tmn = JSON.parse((await pedir('/api/config/terminal')).d || '{}');
    v('Terminal: sin marcas no inventa una activa', tmn.ok === true && (tmn.marcas || []).length === 0 && !tmn.activa, JSON.stringify(tmn).slice(0, 160));
    const cod = correr('marcas.js', ['--desbloquear'], 'codigo-que-no-existe\n');
    v('un código de acceso equivocado no abre ninguna marca', cod.status !== 0 && /no abre/.test(cod.stderr), cod.stdout + cod.stderr);
    const sk = JSON.parse((await pedir('/api/config/skills')).d || '{}');
    const lista = (sk.skills || sk.grupos || []);
    v('Skills lista las skills del plugin', JSON.stringify(sk).includes('auditar-ux-ui'), JSON.stringify(sk).slice(0, 160));
    const salud = JSON.parse((await pedir('/salud')).d || '{}');
    if (salud.pid) { try { process.kill(salud.pid); } catch (_) { /* ya no estaba */ } }
    void lista;

    // 5. Reparación: un config.json que ya traía los ejemplos de la plantilla (instalaciones de antes)
    const viejo = leerCfg();
    viejo.conocimiento = { dir: '/ruta/a/tu/estado/../conocimiento', terminosProhibidos: ['Nombre de un cliente'] };
    viejo.ambitos = { carpetas: { laboral: ['/ruta/a/los/repos/de/la/empresa'] } };
    fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify(viejo, null, 2));
    const r2 = correr('os-setup.js', ['--estado', ESTADO]);
    const rep = leerCfg();
    v('os-setup repara un config con ejemplos', r2.status === 0 && conEjemplos(rep).length === 0 && fs.existsSync(rep.conocimiento.dir), conEjemplos(rep).join(', '));
    v('la reparación no borra lo del usuario', rep.owner === 'Persona de Prueba' && rep.zonaHoraria === 'America/Bogota');
  } catch (e) {
    v('la prueba corre sin excepciones', false, e && e.stack);
  } finally {
    try { fs.rmSync(T, { recursive: true, force: true }); } catch (_) { /* Windows puede tardar en soltar */ }
  }
  console.log(fallos ? `\n${fallos} control(es) fallan: NO publicar.` : '\nInstalación limpia: todo funciona.');
  process.exit(fallos ? 1 : 0);
})();
