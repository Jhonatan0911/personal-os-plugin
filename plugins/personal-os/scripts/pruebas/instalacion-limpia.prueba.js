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
    v('destilado nocturno apagado por defecto (hora 22:00)', !!(cfg.cerebro && cfg.cerebro.destilar_auto) && cfg.cerebro.destilar_auto.activo === false && cfg.cerebro.destilar_auto.hora === '22:00', JSON.stringify(cfg.cerebro));
    v('corteza con carpeta que existe', !!(cfg.conocimiento && cfg.conocimiento.dir && fs.existsSync(cfg.conocimiento.dir)), cfg.conocimiento && cfg.conocimiento.dir);
    v('state.flag activo', fs.readFileSync(path.join(HOME, 'state.flag'), 'utf8').trim() === 'active');
    cfg.servidor = Object.assign({}, cfg.servidor, { puerto: PUERTO });
    // Una hora distinta de la de por defecto: si el servidor no la lee, el control del estado lo detecta.
    cfg.cerebro = Object.assign({}, cfg.cerebro, { destilar_auto: Object.assign({}, (cfg.cerebro || {}).destilar_auto, { hora: '23:15' }) });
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

    // 2-quinquies-bis. Nodos de código (4.21.0): `repo` y `objetos` del frontmatter (lista en bloque o en línea)
    // son nodos del grafo; un prompt que nombra el identificador trae sus hechos antes que la búsqueda de texto.
    const HE = path.join(ESTADO, 'hechos', '2026-01');
    fs.mkdirSync(HE, { recursive: true });
    fs.writeFileSync(path.join(HE, 'H-20260101-01 — El guardado de pedidos valida el cupo.md'),
      '---\ntipo: hecho\nid: H-20260101-01\nrepo: [ventas-api]\nobjetos:\n  - Ventas_GuardarPedido\n  - "dbo.Ventas_Pedido"\nmetadata:\n  origen: prueba\n---\n# El guardado de pedidos valida el cupo\nEl SP revisa el cupo del cliente.\n');
    fs.writeFileSync(path.join(HE, 'H-20260101-02 — El pedido se audita.md'),
      '---\ntipo: hecho\nid: H-20260101-02\nobjetos: [Ventas_GuardarPedido, src/app/pedidos/pedidos.service.ts]\n---\n# El pedido se audita\nCada pedido deja su auditoría. Ventas_SoloEnTexto no es un objeto declarado.\n');
    fs.writeFileSync(path.join(HE, 'H-20260101-03 — Temporal.md'), '---\ntipo: hecho\nid: H-20260101-03\nobjetos: [Ventas_Temporal]\n---\n# Temporal\nx\n');
    correr('cerebro-grafo.js', []);
    const vObj = JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'ventas_guardarpedido', '--json']).stdout || '{}');
    const idsObj = (vObj.vecinos || []).map((x) => x.id).sort().join(',');
    v('código: el objeto lista los dos hechos que lo nombran (bloque y en línea)', idsObj === 'H-20260101-01,H-20260101-02', JSON.stringify(vObj).slice(0, 240));
    const vRepo = JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'repo:ventas-api', '--json']).stdout || '{}');
    v('código: el repo es nodo y cuelga su hecho', (vRepo.vecinos || []).some((x) => x.id === 'H-20260101-01'), JSON.stringify(vRepo).slice(0, 200));
    const vRuta = JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'obj:src/app/pedidos/pedidos.service.ts', '--json']).stdout || '{}');
    v('código: un archivo con «/» y «.» es nodo', (vRuta.vecinos || []).some((x) => x.id === 'H-20260101-02'), JSON.stringify(vRuta).slice(0, 200));
    v('control: lo que solo sale en el texto no es nodo', JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'Ventas_SoloEnTexto', '--json']).stdout || '{}').nota === null);
    correr('cerebro-grafo.js', []);
    v('control: los nodos de código sobreviven a una actualización sin cambios',
      (JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'Ventas_GuardarPedido', '--json']).stdout || '{}').vecinos || []).length === 2);
    fs.rmSync(path.join(HE, 'H-20260101-03 — Temporal.md'));
    correr('cerebro-grafo.js', []);
    v('control: un objeto que ya nadie nombra se quita', JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'Ventas_Temporal', '--json']).stdout || '{}').nota === null);
    const pObj = Gx.notasParaPrompt('revisa ventas_guardarpedido');
    v('código en el prompt: el identificador (sin mayúsculas) trae sus hechos aunque el prompt sea corto',
      /Objeto de código «Ventas_GuardarPedido»/.test(pObj) && /H-20260101-01/.test(pObj) && /H-20260101-02/.test(pObj), pObj.slice(0, 300));
    // A4: el checkpoint escribe sus hechos de código con hecho-nuevo.js y el grafo los vuelve nodos.
    v('hecho-nuevo: autocomprobación', correr('hecho-nuevo.js', ['--probar']).status === 0);
    const propuesta = path.join(T, 'propuesta.json');
    fs.writeFileSync(propuesta, JSON.stringify([{ titulo: 'El SP de facturar cierra el pedido', ambito: 'laboral', tema: 'facturación',
      repo: ['ventas-api'], objetos: ['Ventas_FacturarPedido', 'Ventas_GuardarPedido'], enlaces: ['PROY-2'], cuerpo: 'Línea uno.\nLínea dos.' }]));
    const sim = correr('hecho-nuevo.js', ['--archivo', propuesta, '--hoy', '2026-01-02']);
    v('hecho-nuevo: la simulación no escribe y avisa del hecho previo del mismo objeto',
      sim.status === 0 && !fs.existsSync(path.join(ESTADO, 'hechos', '2026-01', 'H-20260102-01 — El SP de facturar cierra el pedido.md'))
      && /ya hay hechos que nombran lo mismo: H-20260101-0/.test(sim.stdout), sim.stdout + sim.stderr);
    correr('hecho-nuevo.js', ['--archivo', propuesta, '--hoy', '2026-01-02', '--aplicar']);
    correr('cerebro-grafo.js', []);
    const vNuevo = JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'Ventas_FacturarPedido', '--json']).stdout || '{}');
    v('hecho-nuevo: lo escrito entra al grafo como nodo de código', (vNuevo.vecinos || []).some((x) => x.id === 'H-20260102-01'), JSON.stringify(vNuevo).slice(0, 200));
    const pDos = Gx.notasParaPrompt('¿por qué Ventas_GuardarPedido escribe en dbo.Ventas_Pedido sin validar el cupo del cliente?');
    v('código en el prompt: dos objetos sin repetir notas', (pDos.match(/H-20260101-01 —/g) || []).length === 1 && (pDos.match(/H-20260101-02 —/g) || []).length === 1, pDos.slice(0, 400));
    v('control: un identificador más largo no dispara el corto', !/Ventas_GuardarPedido»/.test(Gx.notasParaPrompt('¿qué hace Ventas_GuardarPedidoMasivo con los pedidos?')));
    v('control: un prompt sin identificadores da lo mismo que antes', Gx.notasParaPrompt('¿qué habíamos decidido sobre la zanahoria en el proyecto?') === inj, inj.slice(0, 200));
    v('control: un prompt corto sin identificadores sigue sin inyectar', Gx.notasParaPrompt('hola, sigue') === '');

    // B1: la pasada nocturna destila la bitácora del día en hechos generales (respuesta simulada: no se llama a claude).
    v('destilar-bitacora: autocomprobación', correr('destilar-bitacora.js', ['--probar']).status === 0);
    fs.writeFileSync(path.join(ESTADO, 'bitacora', '2026-01-02.md'), '## 10:00\n- se acordó que los pedidos se auditan cada noche (ver D-001)\n');
    const respuestaSim = JSON.stringify([
      { titulo: 'Los pedidos se auditan cada noche', ambito: 'laboral', tema: 'pedidos', importancia: 'alta', enlaces: ['D-001'], cuerpo: 'Se acordó auditar los pedidos cada noche.\nLo decidió el equipo.', fuente: 'bitacora/2026-01-02.md (## 10:00)' },
      { titulo: 'El SP de facturar cierra el pedido', ambito: 'laboral', tema: 'facturación', cuerpo: 'Ya lo dejó el checkpoint.\nNo debe duplicarse.' }]);
    const dest = spawnSync(process.execPath, [path.join(SCRIPTS, 'destilar-bitacora.js'), '--fecha', '2026-01-02', '--hoy', '2026-01-02', '--aplicar'],
      { env: Object.assign({}, env, { PERSONAL_OS_DESTILAR_SIMULADO: respuestaSim }), encoding: 'utf8', timeout: 90000 });
    const hG = fs.readdirSync(path.join(ESTADO, 'hechos', '2026-01')).filter((n) => /^H-20260102-\d+ — Los pedidos se auditan/.test(n));
    v('destilado: escribe el hecho general y descarta el duplicado del día', dest.status === 0 && hG.length === 1
      && /1 hecho\(s\) escrito\(s\), 1 descartado/.test(dest.stdout), dest.stdout + dest.stderr);
    const regD = JSON.parse(fs.readFileSync(path.join(ESTADO, 'hechos', '_destilado.json'), 'utf8'));
    v('destilado: deja _destilado.json y la línea en la bitácora', regD.ok === true && regD.ultimo_ymd === '2026-01-02' && regD.escritos.length === 1
      && /destilado nocturno: 1 hecho/.test(fs.readFileSync(path.join(ESTADO, 'bitacora', '2026-01-02.md'), 'utf8')), JSON.stringify(regD));
    correr('cerebro-grafo.js', []);
    const vGen = JSON.parse(correr('cerebro-grafo.js', ['--vecinos', 'D-001', '--con-hechos', '--json']).stdout || '{}');
    v('destilado: el hecho general entra al grafo (enlaza a D-001)', (vGen.vecinos || []).some((x) => x.id === regD.escritos[0]), JSON.stringify(vGen).slice(0, 240));
    const rota = spawnSync(process.execPath, [path.join(SCRIPTS, 'destilar-bitacora.js'), '--fecha', '2026-01-02', '--hoy', '2026-01-02', '--aplicar'],
      { env: Object.assign({}, env, { PERSONAL_OS_DESTILAR_SIMULADO: 'no pude' }), encoding: 'utf8', timeout: 90000 });
    v('destilado: una respuesta rota falla con mensaje claro y no escribe', rota.status === 1 && /arreglo JSON/.test(rota.stdout)
      && fs.readdirSync(path.join(ESTADO, 'hechos', '2026-01')).filter((n) => n.startsWith('H-20260102-')).length === 2, rota.stdout + rota.stderr);

    // 2-quinquies-ter. Notas importadas (4.26.0): `importado` en el frontmatter pesa menos que una propia igual, y
    // `duplica: "[[ID]]"` se omite si su original también salió.
    const HM1 = path.join(ESTADO, 'hechos', '2026-01'); const HM2 = path.join(ESTADO, 'hechos', '2026-02');
    fs.mkdirSync(HM2, { recursive: true });
    const cuerpoM = '# Mandarina\nLa mandarina se guarda en frío.\n';
    fs.writeFileSync(path.join(HM1, 'E-900 — Mandarina.md'), '---\ntipo: hecho\nid: E-900\nimportado: otra-herramienta\n---\n' + cuerpoM);
    fs.writeFileSync(path.join(HM2, 'H-20260203-01 — Mandarina.md'), '---\ntipo: hecho\nid: H-20260203-01\n---\n' + cuerpoM);
    fs.writeFileSync(path.join(HM1, 'E-901 — Mandarina copia.md'), '---\ntipo: hecho\nid: E-901\nimportado: otra-herramienta\nduplica: "[[H-20260203-01]]"\n---\n' + cuerpoM);
    fs.writeFileSync(path.join(HM1, 'E-902 — Mandarina huérfana.md'), '---\ntipo: hecho\nid: E-902\nimportado: otra-herramienta\nduplica: "[[H-20269999-99]]"\n---\n' + cuerpoM);
    const man = (correr('os-buscar.js', ['mandarina', '--sin-vecinos', '--sin-significado']).stdout.match(/^ {2}\S.*\(\d+\)$/gm) || []).filter((l) => /Mandarina/.test(l));
    v('importadas: con dos notas iguales la propia sale antes que la importada',
      /H-20260203-01/.test(man[0] || '') && man.findIndex((l) => /E-900/.test(l)) > 0, man.join(' | '));
    v('importadas: la que duplica a una que salió se omite', !man.some((l) => /E-901/.test(l)), man.join(' | '));
    v('control: la que duplica a una que no existe se conserva', man.some((l) => /E-902/.test(l)), man.join(' | '));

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

    // 2-septies. Cerebro en la nube (4.25.0), sin red: cifrado, llave, motor local intacto y sincronización contra
    // el motor falso en memoria. La prueba contra Supabase real es aparte (cerebro-nube.prueba.js).
    require(path.join(__dirname, 'cerebro-nube-sin-red.js')).probar(v, T);
    // 2-octies. Desde el celular se usa el bot de Telegram: la página «Mi cerebro» y su trabajador ya no vienen en el
    // plugin, y el bot responde con lib/cerebro-respuestas.js (búsqueda y redacción locales).
    v('celular: el trabajador de la página vieja ya no viene en el plugin', !fs.existsSync(path.join(SCRIPTS, 'cerebro-movil.js')) && !fs.existsSync(path.join(SCRIPTS, 'lib', 'movil-cifrado.js')));
    v('telegram: responde con lib/cerebro-respuestas.js', /require\('\.\/lib\/cerebro-respuestas\.js'\)/.test(fs.readFileSync(path.join(SCRIPTS, 'telegram.js'), 'utf8'))
      && typeof require(path.join(SCRIPTS, 'lib', 'cerebro-respuestas.js')).buscarNotas === 'function');
    // Bot de Telegram, sin red: API falsa, claude falso y ssh simulado. Su propio proceso y su propia carpeta temporal.
    const tgp = spawnSync(process.execPath, [path.join(__dirname, 'telegram.prueba.js')], { encoding: 'utf8', env: Object.assign({}, process.env), timeout: 120000 });
    v('telegram: pruebas sin red en verde', tgp.status === 0, (tgp.stdout || '').split('\n').filter((l) => /FALLO/.test(l)).join(' | ') || tgp.stderr);
    const Mx = require(path.join(SCRIPTS, 'lib', 'cerebro-motores.js'));
    v('motor local: la búsqueda por palabra da lo mismo que el grafo', JSON.stringify(Mx.crear().buscarPalabra('zanahoria', { tope: 3 }).map((x) => x.ruta))
      === JSON.stringify(Gx.relevantes('zanahoria', { tope: 3, minTerminos: 1 }).map((x) => x.ruta)) && /D-003/.test(JSON.stringify(Mx.crear().buscarPalabra('zanahoria'))));

    // 2-nonies. Dos equipos (5.1.0), sin red: vigía de RAM (nivel sostenido, notificación solo al subir, aviso del
    // prompt y testigo de latido), modo worker y derivar.js (rama válida, simulación que no escribe nada).
    v('setup: equipo.rol principal y umbrales de RAM por defecto', (leerCfg().equipo || {}).rol === 'principal' && (leerCfg().ram || {}).rojo_pct === 8, JSON.stringify([leerCfg().equipo, leerCfg().ram]));
    v('ram-vigia: autocomprobación', correr('ram-vigia.js', ['--probar']).status === 0);
    const Rv = require(path.join(SCRIPTS, 'ram-vigia.js'));
    const avisos = [];
    const t0 = Date.parse('2026-01-05T15:00:00Z');
    const unCiclo = (min, libreGb) => Rv.ciclo({ ahora: t0 + min * 60000, medir: () => ({ libre: libreGb * 1024 ** 3, total: 16 * 1024 ** 3 }),
      procesos: async () => Rv.topProcesos([{ nombre: 'C:\\Programas\\editor.exe', kb: 3 * 1024 * 1024 }, { nombre: 'navegador.exe', kb: 1024 * 1024 }, { nombre: 'navegador.exe', kb: 1024 * 1024 }]),
      notificar: (e) => { avisos.push(e.nivel); return true; } });
    const ram1 = await unCiclo(0, 0.8), ram2 = await unCiclo(1, 0.8), ram3 = await unCiclo(2, 0.8), ram4 = await unCiclo(3, 0.8);
    v('ram: un minuto en rojo no sube (sostenido 2 min)', ram1.estado.nivel === 'verde' && ram2.estado.nivel === 'verde', `${ram1.estado.nivel} ${ram2.estado.nivel}`);
    v('ram: dos minutos en rojo = rojo y notifica una sola vez', ram3.estado.nivel === 'rojo' && ram4.estado.nivel === 'rojo' && JSON.stringify(avisos) === '["rojo"]', JSON.stringify(avisos));
    const rj = JSON.parse(fs.readFileSync(path.join(HOME, '_hooks', 'ram.json'), 'utf8'));
    v('ram.json: latido, nivel, GB y 5 procesos como máximo, sin rutas', rj.latido && rj.nivel === 'rojo' && rj.libre_gb === 0.8 && rj.total_gb === 16
      && rj.procesos.length <= 5 && rj.procesos[0].nombre === 'editor.exe' && rj.procesos[1].mb === 2048 && rj.procesos.every((p) => !/[\\/:]/.test(p.nombre)), JSON.stringify(rj.procesos));
    const aRojo = Rv.avisoPrompt(t0 + 3 * 60000 + 30000);
    v('ram: en rojo con latido fresco el prompt propone checkpoint, sin otro equipo no nombra derivar', /MEMORIA CRÍTICA \(0,8 GB libres\)/.test(aRojo) && /checkpoint/.test(aRojo) && !/derivar\.js|PC2/.test(aRojo), aRojo);
    { const cfgD = leerCfg(), antes = JSON.stringify(cfgD); cfgD.equipo = Object.assign({}, cfgD.equipo, { worker: { ssh: 'otro-equipo' } });
      fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify(cfgD, null, 2));
      const aRojoW = Rv.avisoPrompt(t0 + 3 * 60000 + 30000);
      fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify(JSON.parse(antes), null, 2));
      v('ram: con un segundo equipo configurado el prompt además propone derivar.js', /checkpoint/.test(aRojoW) && /derivar\.js/.test(aRojoW), aRojoW); }
    v('ram: con el latido de hace 4 min no dice nada (ni rojo viejo ni testigo)', Rv.avisoPrompt(t0 + 7 * 60000) === '');
    v('ram: con el latido de hace más de 5 min el testigo dice que no late', /VIGÍA DE RAM SIN LATIDO/.test(Rv.avisoPrompt(t0 + 9 * 60000)));
    await unCiclo(4, 8);
    v('ram: baja a verde en cuanto mejora y en verde el prompt calla', JSON.parse(fs.readFileSync(path.join(HOME, '_hooks', 'ram.json'), 'utf8')).nivel === 'verde'
      && Rv.avisoPrompt(t0 + 4 * 60000 + 10000) === '' && JSON.stringify(avisos) === '["rojo"]');
    // Modo worker: en otro proceso (el config de este está en caché).
    const cfgW = leerCfg(); cfgW.equipo = { rol: 'worker' }; fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify(cfgW, null, 2));
    const siW = correr('session-init.js', [], ev);
    v('worker: el arranque dice «equipo worker: vigías apagados»', /equipo worker: vigías apagados/.test(siW.stdout), siW.stdout.slice(-300));
    await unCiclo(5, 0.8);   // el ciclo lee config.json fresco: en worker no mide
    v('worker: el reloj de RAM no mide', (await Rv.ciclo({ medir: () => { throw new Error('no debía medir'); } })).omitido === 'equipo worker');
    const phW = correr('prompt-hook.js', [], ev);
    v('worker: el hook del prompt no trae RAM, correo ni hitos', phW.status === 0 && !/RAM|CORREO|HITOS/.test(phW.stdout), phW.stdout.slice(0, 300));
    v('worker: los vigías de arranque (alcances, correo) callan', correr('alcances-scan.js', [], ev).stdout.trim() === '' && correr('correo-scan.js', [], ev).stdout.trim() === '');
    cfgW.equipo = { rol: 'servidor' }; fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify(cfgW, null, 2));
    v('control: un rol desconocido se denuncia y cuenta como principal', /equipo\.rol = «servidor»/.test(correr('session-init.js', [], ev).stdout));
    cfgW.equipo = { rol: 'principal' }; fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify(cfgW, null, 2));
    fs.rmSync(path.join(HOME, '_hooks', 'ram.json'), { force: true });   // el servidor de la prueba vuelve a empezar
    // derivar.js
    const Dv = require(path.join(SCRIPTS, 'derivar.js'));
    v('derivar: feature/PROY-12-algo es válida y saca la clave', Dv.validarRama('feature/PROY-12-algo').clave === 'PROY-12');
    v('derivar: bugfix y hotfix también', Dv.validarRama('bugfix/AB-1').ok && Dv.validarRama('hotfix/AB-2-x').ok);
    v('derivar: las protegidas se detienen', ['develop', 'qa', 'staging', 'main', 'master'].every((r) => !Dv.validarRama(r).ok && /protegida/.test(Dv.validarRama(r).motivo)));
    v('derivar: sin clave de Jira se detiene', !Dv.validarRama('feature/sin-clave').ok && !Dv.validarRama('feature/proy-12').ok && !Dv.validarRama('PROY-12').ok && !Dv.validarRama('HEAD').ok);
    v('derivar: porcelain con renombre y espacios', JSON.stringify(Dv.parsearPorcelain(' M a.txt\0R  nuevo.txt\0viejo.txt\0?? con espacio.txt\0')) === '[{"xy":" M","ruta":"a.txt"},{"xy":"R ","ruta":"nuevo.txt"},{"xy":"??","ruta":"con espacio.txt"}]');
    const hayGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
    if (!hayGit) v('derivar: prueba con repo temporal (requiere git)', false, 'git no está en el PATH');
    else {
      const G = (cwd, ...a) => spawnSync('git', ['-C', cwd, ...a], { encoding: 'utf8' });
      const bare = path.join(T, 'remoto.git'), rep = path.join(T, 'repo-frente');
      spawnSync('git', ['init', '-q', '--bare', bare]); fs.mkdirSync(rep);
      G(rep, 'init', '-q', '-b', 'main'); G(rep, 'config', 'user.email', 'prueba@example.invalid'); G(rep, 'config', 'user.name', 'Prueba'); G(rep, 'config', 'commit.gpgsign', 'false');
      fs.writeFileSync(path.join(rep, 'a.txt'), 'uno\n'); G(rep, 'add', 'a.txt'); G(rep, 'commit', '-qm', 'base'); G(rep, 'remote', 'add', 'origin', bare);
      G(rep, 'checkout', '-qb', 'feature/PROY-7-prueba');
      fs.writeFileSync(path.join(rep, 'a.txt'), 'dos\n'); fs.writeFileSync(path.join(rep, 'nuevo.txt'), 'n\n');
      const bitDir = path.join(ESTADO, 'bitacora');
      const fotoD = () => JSON.stringify([G(rep, 'status', '--porcelain').stdout, G(rep, 'rev-parse', 'HEAD').stdout, G(bare, 'branch', '--list').stdout,
        fs.readdirSync(bitDir).map((f) => `${f}:${fs.statSync(path.join(bitDir, f)).size}`)]);
      const antesD = fotoD();
      const sd = correr('derivar.js', ['--repo', rep]);
      v('derivar: la simulación lista los archivos y no escribe nada', /SIMULACIÓN/.test(sd.stdout) && /nuevo\.txt/.test(sd.stdout) && /WIP PROY-7: derivado al PC2/.test(sd.stdout) && fotoD() === antesD, sd.stdout + sd.stderr);
      G(rep, 'checkout', '-q', 'main');
      const pd = correr('derivar.js', ['--repo', rep, '--aplicar']);
      v('derivar: en una rama protegida se detiene con --aplicar y no toca nada', pd.status === 2 && /protegida/.test(pd.stdout) && G(bare, 'branch', '--list').stdout.trim() === '', pd.stdout);
      // probar-en-worker.js (5.3.0): sin alias configurado se detiene con 2 y dice cómo; con --alias simula sin conectarse.
      const plantillaEq = (JSON.parse(fs.readFileSync(path.join(SCRIPTS, '..', 'plantillas', 'config.json'), 'utf8')).equipo || {});
      v('plantilla: equipo.worker.ssh vacío y con _que_es', (plantillaEq.worker || {}).ssh === '' && !!(plantillaEq.worker || {})._que_es, JSON.stringify(plantillaEq));
      const pwSin = correr('probar-en-worker.js', ['--repo', rep, '--simular']);
      v('probar-en-worker: sin alias sale 2 y dice cómo configurarlo', pwSin.status === 2 && /equipo.*worker.*ssh/.test(pwSin.stdout), pwSin.stdout + pwSin.stderr);
      const pwSim = correr('probar-en-worker.js', ['--repo', rep, '--alias', 'pc-prueba', '--simular']);
      v('probar-en-worker: --simular no se conecta ni crea logs (el repo con cambios sin commit detiene en el paso 0)', pwSim.status === 2 && /sin commit/.test(pwSim.stdout) && /SIMULACIÓN/.test(pwSim.stdout)
        && !fs.existsSync(path.join(HOME, '_worker')), pwSim.stdout + pwSim.stderr);
    }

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
    v('la app trae el banner de RAM (ram-consola.js inyectado y servido)', app.d.includes('ram-consola.js') && (await pedir('/plantillas/ram-consola.js')).codigo === 200);
    v('la app trae la salud del sistema (salud.js inyectado y servido)', app.d.includes('/plantillas/salud.js') && (await pedir('/plantillas/salud.js')).codigo === 200);
    const sal = await pedir('/api/salud/sistema');
    v('salud del sistema responde con componentes', sal.codigo === 200 && (JSON.parse(sal.d || '{}').componentes || []).length > 0, `${sal.codigo} ${sal.d.slice(0, 120)}`);
    v('la oficina 3D viene en el plugin (sin copia en el estado)', (await pedir('/estado/oficina.html')).codigo === 200 && (await pedir('/_vendor/three/three.module.js')).codigo === 200);
    // El reloj de RAM del servidor late a los 5 s de arrancar (equipo principal, sin notificar si está en verde).
    let re = {};
    for (let i = 0; i < 20 && !re.latido; i++) { await new Promise((ok) => setTimeout(ok, 1000)); re = JSON.parse((await pedir('/api/ram/estado')).d || '{}'); }
    v('el reloj de RAM del servidor late y escribe ram.json', !!re.latido && re.rol === 'principal' && ['verde', 'amarillo', 'rojo'].includes(re.nivel) && re.total_gb > 0, JSON.stringify(re).slice(0, 200));
    for (const r of ['/api/estado', '/api/config/agentes', '/api/config/skills', '/api/config/bd', '/api/config/paso-produccion', '/api/config/marcas', '/api/config/terminal', '/api/destilado/estado', '/api/ram/estado']) {
      const x = await pedir(r);
      v(`${r} responde`, x.codigo === 200, `${x.codigo} ${x.d.slice(0, 120)}`);
    }
    const de = JSON.parse((await pedir('/api/destilado/estado')).d || '{}');
    v('destilado: el estado dice apagado y con su hora', de.activo === false && de.hora === '23:15' && de.en_curso === false, JSON.stringify(de).slice(0, 200));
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

    // 6. Llevar el OS a otro equipo (5.2.0): --exportar en el origen, --importar en el destino. Cada equipo con su
    // propio home (USERPROFILE/HOME) y su PERSONAL_OS_HOME temporales; el ~/.claude real no se toca.
    const ORIG = path.join(T, 'origen-home'); const ORIG_OS = path.join(T, 'origen-os');
    const DEST = path.join(T, 'destino-home'); const DEST_OS = path.join(T, 'destino-os');
    [ORIG, ORIG_OS, DEST, DEST_OS, path.join(DEST, 'estado-os')].forEach((d) => fs.mkdirSync(d, { recursive: true }));
    const envDe = (home, osHome) => Object.assign({}, env, { PERSONAL_OS_HOME: osHome, USERPROFILE: home, HOME: home });
    const correrEn = (e, args) => spawnSync(process.execPath, [path.join(SCRIPTS, 'os-setup.js'), ...args], { env: e, encoding: 'utf8', input: '', timeout: 60000 });
    const slash = (p) => p.replace(/\\/g, '/');
    fs.writeFileSync(path.join(ORIG_OS, 'config.json'), JSON.stringify({
      owner: 'Persona de Prueba', zonaHoraria: 'America/Bogota', festivos: ['2026-12-25'],
      stateDir: slash(path.join(ORIG, 'estado-os')),
      conocimiento: { dir: slash(path.join(ORIG, 'estado-os', 'conocimiento')), salida: '~/.claude/rules/conocimiento' },
      busqueda: { fuentes: [path.join(ORIG, 'Documentos', 'equipo')] },   // con «\» en Windows
      equipo: { rol: 'principal' },
      jira: { api_token: 'no-debe-viajar', path: slash(path.join(ORIG, 'jira')) },
      azure: { pat: 'no-debe-viajar', azurePat: 'no-debe-viajar', patrones: ['feature/*'] },
      correo: { smtpPassword: 'no-debe-viajar', clientSecret: 'no-debe-viajar' },
      cerebro: { llave_respaldo: 'no-debe-viajar', motor: 'local' },
      externo: 'Z:/otra/unidad/no-se-toca',
    }, null, 2));
    const PORT = path.join(T, 'portatil.json');
    const ex = correrEn(envDe(ORIG, ORIG_OS), ['--exportar', PORT]);
    const pj = JSON.parse(fs.existsSync(PORT) ? fs.readFileSync(PORT, 'utf8') : '{}');
    v('exportar termina bien y escribe el encabezado', ex.status === 0 && pj._personal_os_portatil === 1 && !!pj.exportado && slash(pj.home || '').toLowerCase() === slash(ORIG).toLowerCase(), ex.stdout + ex.stderr);
    v('exportar quita los secretos (token, pat, password, secret, llave)', !/no-debe-viajar/.test(JSON.stringify(pj)) && /\(6\)/.test(ex.stdout), ex.stdout);
    v('control: «path» y «patrones» no cuentan como secreto', pj.jira && pj.jira.path && pj.azure && Array.isArray(pj.azure.patrones), JSON.stringify(pj.azure));
    v('exportar no lleva equipo.rol', !(pj.equipo && pj.equipo.rol), JSON.stringify(pj.equipo));

    // Destino con un config.json previo: se respalda, no se pisa a ciegas.
    fs.writeFileSync(path.join(DEST_OS, 'config.json'), JSON.stringify({ owner: 'Config previa del destino' }, null, 2));
    const im = correrEn(envDe(DEST, DEST_OS), ['--importar', PORT]);
    const ci = JSON.parse(fs.readFileSync(path.join(DEST_OS, 'config.json'), 'utf8'));
    const resp = fs.readdirSync(DEST_OS).filter((f) => /^config\.antes-importar-\d{8}-\d{6}\.json$/.test(f));
    v('importar termina bien', im.status === 0, im.stdout + im.stderr);
    v('importar reescribe las rutas al home de este equipo (con / y con \\)',
      slash(ci.stateDir).toLowerCase() === slash(path.join(DEST, 'estado-os')).toLowerCase()
      && slash(ci.conocimiento.dir).toLowerCase() === slash(path.join(DEST, 'estado-os', 'conocimiento')).toLowerCase()
      && ci.busqueda.fuentes[0].toLowerCase() === path.join(DEST, 'Documentos', 'equipo').toLowerCase()
      && !JSON.stringify(ci).toLowerCase().includes(slash(ORIG).toLowerCase()), JSON.stringify(ci).slice(0, 300));
    v('control: lo que no está bajo el home de origen no se toca', ci.externo === 'Z:/otra/unidad/no-se-toca' && ci.conocimiento.salida === '~/.claude/rules/conocimiento');
    v('importar deja el rol worker por defecto y sin encabezado', ci.equipo && ci.equipo.rol === 'worker' && ci._personal_os_portatil === undefined && ci.home === undefined);
    v('importar respalda el config.json previo', resp.length === 1 && JSON.parse(fs.readFileSync(path.join(DEST_OS, resp[0]), 'utf8')).owner === 'Config previa del destino', resp.join(', '));
    v('importar escribe state.flag y exigencia.json', fs.existsSync(path.join(DEST_OS, 'state.flag')) && fs.existsSync(path.join(DEST_OS, 'exigencia.json')));
    v('importar avisa de las rutas que no existen aquí', /no existen en este equipo/.test(im.stdout) && /Documentos/.test(im.stdout), im.stdout);
    const im2 = correrEn(envDe(DEST, DEST_OS), ['--importar', PORT]);
    v('importar es idempotente (sin cambios, sin otro respaldo)', im2.status === 0 && /ya era igual/.test(im2.stdout)
      && fs.readdirSync(DEST_OS).filter((f) => /^config\.antes-importar-/.test(f)).length === 1, im2.stdout);
    const OTRO = path.join(T, 'otro-estado');
    const im3 = correrEn(envDe(DEST, DEST_OS), ['--importar', PORT, '--estado', OTRO, '--rol', 'principal']);
    const c3 = JSON.parse(fs.readFileSync(path.join(DEST_OS, 'config.json'), 'utf8'));
    v('--estado y --rol mandan sobre lo importado', im3.status === 0 && slash(c3.stateDir).toLowerCase() === slash(OTRO).toLowerCase()
      && slash(c3.conocimiento.dir).toLowerCase() === slash(path.join(OTRO, 'conocimiento')).toLowerCase() && c3.equipo.rol === 'principal', im3.stdout + im3.stderr);
    const antes = fs.readFileSync(path.join(DEST_OS, 'config.json'), 'utf8');
    fs.writeFileSync(path.join(T, 'no-portatil.json'), JSON.stringify({ owner: 'x' }));
    const mal = correrEn(envDe(DEST, DEST_OS), ['--importar', path.join(T, 'no-portatil.json')]);
    v('control: un archivo sin encabezado se rechaza y no toca nada', mal.status !== 0 && /no es una exportación/.test(mal.stdout)
      && fs.readFileSync(path.join(DEST_OS, 'config.json'), 'utf8') === antes, mal.stdout);
  } catch (e) {
    v('la prueba corre sin excepciones', false, e && e.stack);
  } finally {
    try { fs.rmSync(T, { recursive: true, force: true }); } catch (_) { /* Windows puede tardar en soltar */ }
  }
  console.log(fallos ? `\n${fallos} control(es) fallan: NO publicar.` : '\nInstalación limpia: todo funciona.');
  process.exit(fallos ? 1 : 0);
})();
