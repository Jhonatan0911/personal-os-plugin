'use strict';
/*
 * Pruebas SIN RED del cerebro en la nube (plan 5.0, fase 2): cifrado, llave en el almacén, motor local intacto y la
 * lógica de sincronización contra el motor falso en memoria (sube, baja, conflicto sin pisar, borrado marcado,
 * reanudación tras un fallo a mitad de lote). Las corre instalacion-limpia.prueba.js; también sueltas:
 *   node scripts/pruebas/cerebro-nube-sin-red.js
 * Notas sintéticas en carpetas temporales; nada del estado real.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const SCRIPTS = path.resolve(__dirname, '..');

function probar(v, T) {
  const Cf = require(path.join(SCRIPTS, 'lib', 'cerebro-cifrado.js'));
  const M = require(path.join(SCRIPTS, 'lib', 'cerebro-motores.js'));
  const S = require(path.join(SCRIPTS, 'lib', 'cerebro-sync.js'));
  const D = fs.mkdtempSync(path.join(T, 'nube-'));

  // ---- cifrado
  const k = Cf.llaveNuevaBytes();
  const texto = Buffer.from('\uFEFF---\r\ntipo: decision\r\n---\r\n# Nota con tildes: canción, año, ñandú\r\nSECRETO-DE-PRUEBA-123\r\n', 'utf8');
  const c1 = Cf.cifrar(k, texto, 'estado/a.md');
  v('cifrado: ida y vuelta exacta (BOM, CRLF y tildes)', Cf.descifrar(k, c1, 'estado/a.md').equals(texto));
  v('cifrado: el texto cifrado no trae el texto en claro', !c1.includes('SECRETO') && !Buffer.from(c1, 'base64').includes(Buffer.from('SECRETO-DE-PRUEBA')));
  v('cifrado: nonce aleatorio (dos cifrados del mismo texto difieren)', Cf.cifrar(k, texto, 'estado/a.md') !== c1);
  const lanza = (f) => { try { f(); return false; } catch (_) { return true; } };
  for (const pos of [1, 14, 30, 40]) {   // nonce, etiqueta y cuerpo
    const b = Buffer.from(c1, 'base64'); b[pos] ^= 0x01;
    v(`cifrado: un byte cambiado (posición ${pos}) falla al descifrar`, lanza(() => Cf.descifrar(k, b.toString('base64'), 'estado/a.md')));
  }
  v('cifrado: sin la llave correcta no se lee', lanza(() => Cf.descifrar(Cf.llaveNuevaBytes(), c1, 'estado/a.md')));
  v('cifrado: pegado en otra ruta no se lee (la ruta va autenticada)', lanza(() => Cf.descifrar(k, c1, 'estado/b.md')));
  v('control: una llave de 16 bytes se rechaza', lanza(() => Cf.cifrar(Buffer.alloc(16), 'x', 'r')));
  const resp = Cf.textoRespaldo(k);
  v('respaldo: el archivo devuelve la misma llave', Cf.leerRespaldo(resp).equals(k));
  v('respaldo: un archivo dañado se rechaza', lanza(() => Cf.leerRespaldo(resp.replace(/cerebro-llave-v1:(.)/, (m, a) => `cerebro-llave-v1:${a === 'A' ? 'B' : 'A'}`))));

  // ---- llave en el almacén de credenciales (espacio de nombres de prueba; se borra al final)
  const antes = process.env.PERSONAL_OS_CRED_SERVICIO;
  const ns = `personal-os-prueba-cerebro-${crypto.randomBytes(3).toString('hex')}`;
  process.env.PERSONAL_OS_CRED_SERVICIO = ns;
  try {
    let almacen = true;
    try { Cf.leerSecreto('sonda'); } catch (_) { almacen = false; }
    if (!almacen) v('llave: almacén de credenciales no disponible en este equipo (se omite)', true);
    else {
      const r = Cf.llaveNueva({ dirRespaldo: path.join(D, 'respaldos') });
      v('llave nueva: queda en el almacén y el respaldo trae la misma', fs.existsSync(r.archivo) && Cf.llaveDelAlmacen()
        && Cf.huellaLlave(Cf.llaveDelAlmacen()) === r.huella && Cf.huellaLlave(Cf.leerRespaldo(fs.readFileSync(r.archivo, 'utf8'))) === r.huella);
      v('llave nueva: no reemplaza una existente sin --reemplazar', lanza(() => Cf.llaveNueva({ dirRespaldo: path.join(D, 'respaldos') })));
      Cf.borrarSecreto(Cf.CUENTA_LLAVE);
      v('control: borrada del almacén, no hay llave', Cf.llaveDelAlmacen() === null);
      const imp = Cf.llaveImportar(r.archivo);
      v('llave importar: otro equipo la importa del respaldo con la misma huella', imp.huella === r.huella && Cf.huellaLlave(Cf.llaveDelAlmacen()) === r.huella);
      Cf.borrarSecreto(Cf.CUENTA_LLAVE);
    }
  } finally {
    if (antes === undefined) delete process.env.PERSONAL_OS_CRED_SERVICIO; else process.env.PERSONAL_OS_CRED_SERVICIO = antes;
  }

  // ---- motor local intacto
  const local = M.crear('local');
  v('motor local: es el de por defecto y no sincroniza', M.nombreMotor() === 'local' && local.nombre === 'local' && local.sincroniza === false);
  v('motor local: guardar se niega con un mensaje claro', lanza(() => local.guardar([], 'x')));

  // ---- sincronización contra el motor en memoria
  const motor = M.motorMemoria();
  motor.inicializar({ dim: 3 });
  const embeber = (items) => ({ vectores: Object.fromEntries(items.map((i) => [i.ruta, [[1, 0, 0]]])) });
  const equipo = (nombre) => {
    const raiz = path.join(D, nombre, 'estado');
    fs.mkdirSync(path.join(raiz, 'decisiones'), { recursive: true });
    const e = { raices: { estado: raiz }, estado: S.nuevoEstado(nombre), guardados: 0 };
    e.sync = (extra = {}) => S.sincronizar(Object.assign({ motor, raices: e.raices, estado: e.estado, llave: k, embeber, aplicar: true,
      guardarEstado: () => { e.guardados++; }, papelera: path.join(D, nombre, '_papelera'), lote: 25 }, extra));
    e.escribir = (rel, t) => { const p = path.join(raiz, ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); return p; };
    e.leer = (rel) => { try { return fs.readFileSync(path.join(raiz, ...rel.split('/')), 'utf8'); } catch (_) { return null; } };
    e.ls = (rel) => fs.readdirSync(path.join(raiz, ...rel.split('/')));
    return e;
  };
  const A = equipo('equipo-a'); const B = equipo('equipo-b');
  A.escribir('decisiones/N1.md', '# N1\nPrimera nota sintética.\n');
  A.escribir('decisiones/N2.md', '# N2\nSegunda nota sintética.\n');
  A.escribir('decisiones/N3.md', '# N3\nTercera nota con PALABRA-CLARA-777.\n');
  let r = A.sync();
  v('sync: el equipo A sube sus 3 notas', r.subidas.length === 3 && r.fallos.length === 0 && motor.estado().notas === 3, JSON.stringify(r).slice(0, 300));
  v('sync: en el motor el contenido va cifrado', !Object.values(motor.crudo(['estado/decisiones/N3.md'])).some((x) => x.includes('PALABRA') || Buffer.from(x, 'base64').includes(Buffer.from('PALABRA-CLARA'))));
  v('sync: la huella de la llave queda en el motor', motor.meta('llave_huella') === Cf.huellaLlave(k));
  const estB = JSON.stringify(B.estado);
  r = B.sync({ aplicar: false });
  v('simulación: B vería 3 bajadas y no escribe nada', r.simulacion && r.bajadas.length === 3 && !fs.existsSync(path.join(B.raices.estado, 'decisiones', 'N1.md'))
    && JSON.stringify(B.estado) === estB, JSON.stringify(r).slice(0, 300));
  r = B.sync();
  v('sync: B baja las 3 notas idénticas', r.bajadas.length === 3 && B.leer('decisiones/N3.md') === A.leer('decisiones/N3.md'), JSON.stringify(r).slice(0, 300));
  r = B.sync();
  v('control: una segunda pasada sin cambios no hace nada', r.bajadas.length === 0 && r.subidas.length === 0 && r.conflictos.length === 0);
  B.escribir('decisiones/N1.md', '# N1\nPrimera nota, editada en B.\n');
  B.sync();
  r = A.sync();
  v('sync: lo que B editó baja a A (A no lo había tocado)', r.bajadas.length === 1 && A.leer('decisiones/N1.md').includes('editada en B'));

  // equipo nuevo con las mismas notas pero en CRLF (clon de git con autocrlf): sin conflictos falsos (5.2.1)
  const Cq = equipo('equipo-c');
  ['N1', 'N2', 'N3'].forEach((n) => Cq.escribir(`decisiones/${n}.md`, A.leer(`decisiones/${n}.md`).replace(/\n/g, '\r\n')));
  Cq.escribir('decisiones/N2.md', '# N2\r\nOtra versión de verdad en C.\r\n');
  r = Cq.sync();
  v('CRLF: lo que solo difiere en finales de línea no es conflicto y queda igual a la nube', r.conflictos.length === 1
    && Cq.leer('decisiones/N1.md') === A.leer('decisiones/N1.md') && Cq.leer('decisiones/N3.md') === A.leer('decisiones/N3.md'), JSON.stringify(r.conflictos));
  v('control: un cambio real en el equipo nuevo sí sigue siendo conflicto', r.conflictos.length === 1 && r.conflictos[0].ruta === 'estado/decisiones/N2.md'
    && Cq.leer('decisiones/N2.md').includes('de verdad en C'));

  // conflicto: los dos editan N2
  A.escribir('decisiones/N2.md', '# N2\nVersión de A.\n');
  B.escribir('decisiones/N2.md', '# N2\nVersión de B.\n');
  B.sync();
  r = A.sync();
  const conf = A.ls('decisiones').filter((n) => /^N2\.conflicto-equipo-b-[0-9a-f]{6}-\d{8}-\d{4}\.md$/.test(n));
  v('conflicto: A conserva su versión y la de B queda en .conflicto-…', A.leer('decisiones/N2.md').includes('Versión de A') && conf.length === 1
    && fs.readFileSync(path.join(A.raices.estado, 'decisiones', conf[0]), 'utf8').includes('Versión de B'), JSON.stringify(r.conflictos));
  v('conflicto: se lista y A no sube encima', r.conflictos.length === 1 && r.subidas.length === 0
    && Cf.descifrar(k, motor.crudo(['estado/decisiones/N2.md'])['estado/decisiones/N2.md'], 'estado/decisiones/N2.md').toString().includes('Versión de B'));
  r = A.sync();
  v('control: el conflicto sigue abierto y no se sube mientras exista el archivo', r.subidas.length === 0 && (r.conflictos_abiertos || []).length === 1);
  A.escribir('decisiones/N2.md', '# N2\nVersión unida de A y B.\n');
  fs.unlinkSync(path.join(A.raices.estado, 'decisiones', conf[0]));
  r = A.sync();
  v('conflicto resuelto: al borrar el .conflicto, A sube su versión unida', r.resueltos.includes('estado/decisiones/N2.md') && r.subidas.length === 1);
  B.sync();
  v('conflicto resuelto: B recibe la versión unida', B.leer('decisiones/N2.md').includes('unida'));

  // borrado: A borra N3; B no lo pierde sin confirmar
  fs.unlinkSync(path.join(A.raices.estado, 'decisiones', 'N3.md'));
  r = A.sync();
  v('borrado: A sube la marca de borrado', r.borrados_subidos.length === 1 && motor.estado().borradas === 1);
  r = B.sync();
  v('borrado: en B se lista como pendiente y el archivo sigue', r.borrados_remotos.length === 1 && B.leer('decisiones/N3.md') !== null);
  r = B.sync({ confirmarBorrados: true });
  const pap = path.join(D, 'equipo-b', '_papelera');
  v('borrado: con confirmación va a la papelera, no se elimina', B.leer('decisiones/N3.md') === null && fs.existsSync(pap)
    && JSON.stringify(fs.readdirSync(pap, { recursive: true })).includes('N3.md'), JSON.stringify(r.borrados_remotos));

  // reanudación: 5 notas en lotes de 2 y el 2.º lote falla
  for (let i = 1; i <= 5; i++) A.escribir(`decisiones/L${i}.md`, `# L${i}\nNota del lote ${i}.\n`);
  motor.fallar('guardar', 2);
  r = A.sync({ lote: 2 });
  v('reanudación: un lote que falla no tumba el resto (sube 3 de 5 y anota el fallo)', r.subidas.length === 3 && r.fallos.length === 1 && r.fallos[0].fase === 'subir', JSON.stringify(r.fallos));
  v('reanudación: el estado se guardó lote por lote', A.guardados >= 3);
  r = A.sync({ lote: 2 });
  v('reanudación: la pasada siguiente sube solo las 2 que faltaban', r.subidas.length === 2 && r.fallos.length === 0, JSON.stringify(r).slice(0, 200));

  // un cambio remoto que no se puede aplicar detiene la marca (se reintenta), pero no el resto
  const marcaAntes = B.estado.marca;
  const n1 = motor._notas.get('estado/decisiones/L1.md');
  const bueno = n1.contenido;
  const malo = Buffer.from(bueno, 'base64'); malo[40] ^= 1; n1.contenido = malo.toString('base64');
  r = B.sync();
  v('reanudación al bajar: un contenido alterado falla, el resto baja y la marca no lo salta', r.fallos.length === 1 && r.bajadas.length === 4
    && B.estado.marca < n1.version && B.estado.marca >= marcaAntes && B.leer('decisiones/L1.md') === null, JSON.stringify(r).slice(0, 300));
  n1.contenido = bueno;
  r = B.sync();
  v('reanudación al bajar: arreglado, la pasada siguiente lo trae', r.fallos.length === 0 && B.leer('decisiones/L1.md') !== null, JSON.stringify(r).slice(0, 300));

  // validaciones antes de tocar nada
  v('control: con otra llave no se sincroniza nada', lanza(() => S.sincronizar({ motor, raices: A.raices, estado: A.estado, llave: Cf.llaveNuevaBytes(), embeber, aplicar: true })));
  motor._notas.set('estado/../../fuera.md', { ruta: 'estado/../../fuera.md', huella: 'x', contenido: Cf.cifrar(k, 'x', 'estado/../../fuera.md'), titulo: '', tipo: '', borrada: false, version: 9999, dispositivo: 'malo' });
  r = B.sync();
  v('control: una ruta remota que sale de su raíz se rechaza y no se escribe', r.fallos.some((x) => /ruta inválida/.test(x.error)) && !fs.existsSync(path.join(D, 'fuera.md')) && !fs.existsSync(path.join(D, 'equipo-b', 'fuera.md')));
  motor._notas.delete('estado/../../fuera.md');
  v('control: los archivos de conflicto nunca suben', !Object.keys(A.estado.base).some((x) => S.RE_CONFLICTO.test(x)));

  probarViaje53(v, D, k, embeber, lanza);
}

/*
 * 5.3.0 · Lo que viaja por el cerebro: la bitácora (el grafo la sigue dejando fuera), la memoria de Claude
 * (solo los .md de <proyecto>/memory/ en ~/.claude/projects; los .jsonl nunca) y el espejo del handoff (retomar elige el más nuevo).
 */
function probarViaje53(v, D, k, embeber) {
  const M = require(path.join(SCRIPTS, 'lib', 'cerebro-motores.js'));
  const S = require(path.join(SCRIPTS, 'lib', 'cerebro-sync.js'));
  const G = require(path.join(SCRIPTS, 'cerebro-grafo.js'));
  const motor = M.motorMemoria();
  motor.inicializar({ dim: 3 });
  const escribir = (base, rel, t) => { const p = path.join(base, ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); return p; };
  const leer = (base, rel) => { try { return fs.readFileSync(path.join(base, ...rel.split('/')), 'utf8'); } catch (_) { return null; } };
  const equipo = (nombre) => {
    const e = { estadoDir: path.join(D, `v53-${nombre}`, 'estado'), memDir: path.join(D, `v53-${nombre}`, 'projects'), estado: S.nuevoEstado(nombre) };
    fs.mkdirSync(e.estadoDir, { recursive: true }); fs.mkdirSync(e.memDir, { recursive: true });
    e.raices = { estado: e.estadoDir, memoria: e.memDir };
    e.sync = (extra = {}) => S.sincronizar(Object.assign({ motor, raices: e.raices, estado: e.estado, llave: k, embeber, aplicar: true,
      papelera: path.join(D, `v53-${nombre}`, '_papelera'), lote: 25 }, extra));   // sin `saltar`: la de la sync por defecto
    return e;
  };

  // ---- listas separadas
  v('5.3 · el grafo sigue dejando fuera la bitácora', G.SALTAR.test('bitacora'));
  v('5.3 · la sync ya no la deja fuera', !S.SALTAR_SYNC.test('bitacora'));
  v('5.3 · control: la sync sigue sin .git, _archivo, historial, correo ni _datos', ['.git', '_archivo', 'historial', 'correo', '_datos', 'node_modules', 'whatsapp', '_propuestas', '_entrada'].every((x) => S.SALTAR_SYNC.test(x)));

  // ---- bitácora y memoria suben; lo demás no
  const A = equipo('a'), B = equipo('b');
  escribir(A.estadoDir, 'bitacora/2026-01-05.md', '## 09:00\n- arranque\n');
  escribir(A.estadoDir, 'bitacora/_archivo/2025-12-01.md', '## viejo\n');
  escribir(A.estadoDir, 'historial/copia.md', 'copia vieja\n');
  escribir(A.memDir, 'C--Proyecto-uno/memory/MEMORY.md', '# Índice\n- [Nota](nota.md)\n');
  escribir(A.memDir, 'C--Proyecto-uno/memory/temas/nota.md', 'Nota de memoria sintética.\n');
  escribir(A.memDir, 'C--Proyecto-uno/abc123.jsonl', '{"transcripcion":"NO-DEBE-VIAJAR"}\n');
  escribir(A.memDir, 'C--Proyecto-uno/abc123/subagents/x.md', 'NO-DEBE-VIAJAR\n');
  escribir(A.memDir, 'C--Proyecto-uno/suelta.md', 'NO-DEBE-VIAJAR\n');
  escribir(A.memDir, 'C--Proyecto-uno/abc123/memory/x.md', 'NO-DEBE-VIAJAR (memory en tercer nivel)\n');
  let r = A.sync();
  const sub = r.subidas.map((x) => x.ruta).sort();
  v('5.3 · suben la bitácora del día y los memory/*.md (también en subcarpetas)', JSON.stringify(sub) === JSON.stringify(['estado/bitacora/2026-01-05.md',
    'memoria/C--Proyecto-uno/memory/MEMORY.md', 'memoria/C--Proyecto-uno/memory/temas/nota.md']), JSON.stringify(sub));
  v('5.3 · control: nada de .jsonl, subagentes, .md sueltos de projects, _archivo ni historial en el motor',
    !Array.from(motor._notas.keys()).some((x) => /jsonl|subagents|suelta|_archivo|historial|abc123/.test(x)), JSON.stringify(Array.from(motor._notas.keys())));
  v('5.3 · filtro de memoria: positivos y negativos', S.pasaFiltro('memoria/C--x/memory/MEMORY.md') && S.pasaFiltro('memoria/C--x/memory/a/b.md')
    && !S.pasaFiltro('memoria/C--x/a.md') && !S.pasaFiltro('memoria/C--x/s/memory/a.md') && !S.pasaFiltro('memoria/C--x/memory/a.jsonl') && S.pasaFiltro('estado/cualquier/cosa.md'));

  // ---- B: primer encuentro con su propia memoria distinta → conflicto, no se borra nada
  escribir(B.memDir, 'C--Proyecto-uno/memory/MEMORY.md', '# Índice de B\n- [Otra](otra.md)\n');
  escribir(B.memDir, 'C--Proyecto-uno/abc999.jsonl', '{"de":"B"}\n');
  r = B.sync();
  const confB = fs.readdirSync(path.join(B.memDir, 'C--Proyecto-uno', 'memory')).filter((n) => S.RE_CONFLICTO.test(n));
  v('5.3 · B baja la bitácora y la nota de memoria', leer(B.estadoDir, 'bitacora/2026-01-05.md') === '## 09:00\n- arranque\n' && leer(B.memDir, 'C--Proyecto-uno/memory/temas/nota.md') !== null);
  v('5.3 · primer encuentro: el MEMORY.md de B se conserva y el de A queda al lado como conflicto', leer(B.memDir, 'C--Proyecto-uno/memory/MEMORY.md').includes('de B')
    && confB.length === 1 && r.conflictos.length === 1, JSON.stringify(r.conflictos));
  v('5.3 · el .jsonl de B sigue ahí y no subió', leer(B.memDir, 'C--Proyecto-uno/abc999.jsonl') !== null && !motor._notas.has('memoria/C--Proyecto-uno/abc999.jsonl'));
  // una ruta remota fuera del filtro no se escribe aunque alguien la suba
  motor._notas.set('memoria/C--Proyecto-uno/colada.md', { ruta: 'memoria/C--Proyecto-uno/colada.md', huella: 'h', contenido: Cf().cifrar(k, 'x', 'memoria/C--Proyecto-uno/colada.md'),
    titulo: '', tipo: '', borrada: false, version: 99999, dispositivo: 'otro' });
  r = B.sync();
  v('5.3 · control: una nota remota fuera de */memory/ no se escribe en projects', leer(B.memDir, 'C--Proyecto-uno/colada.md') === null && r.fallos.length === 0, JSON.stringify(r.fallos));
  motor._notas.delete('memoria/C--Proyecto-uno/colada.md');

  // ---- bitácora: un anexo al final no es conflicto; dos anexos distintos sí
  const C3 = equipo('c');
  escribir(C3.estadoDir, 'bitacora/2026-01-05.md', '## 09:00\n- arranque\n## 10:00\n- más en C\n');
  r = C3.sync();
  v('5.3 · bitácora: la de aquí extiende la de la nube → sin conflicto y sube', r.conflictos.filter((x) => /bitacora/.test(x.ruta)).length === 0
    && r.subidas.some((x) => x.ruta === 'estado/bitacora/2026-01-05.md'), JSON.stringify([r.conflictos, r.subidas]));
  r = A.sync();
  v('5.3 · bitácora: A baja el anexo de C', leer(A.estadoDir, 'bitacora/2026-01-05.md').includes('más en C'), JSON.stringify(r.bajadas));
  escribir(A.estadoDir, 'bitacora/2026-01-05.md', leer(A.estadoDir, 'bitacora/2026-01-05.md') + '## 11:00\n- de A\n');
  escribir(C3.estadoDir, 'bitacora/2026-01-05.md', leer(C3.estadoDir, 'bitacora/2026-01-05.md') + '## 11:05\n- de C\n');
  A.sync(); r = C3.sync();
  const bC = leer(C3.estadoDir, 'bitacora/2026-01-05.md');
  v('5.3.1 · dos anexos distintos se unen por hora, sin conflicto', !r.conflictos.some((x) => /bitacora/.test(x.ruta))
    && bC.indexOf('## 11:00') > 0 && bC.indexOf('## 11:00') < bC.indexOf('## 11:05') && bC.includes('- de A') && bC.includes('- de C')
    && r.bajadas.some((x) => x.unida), JSON.stringify([r.conflictos, r.bajadas, bC]));
  v('5.3.1 · la unión sube', r.subidas.some((x) => x.ruta === 'estado/bitacora/2026-01-05.md'), JSON.stringify(r.subidas));
  r = A.sync();
  v('5.3.1 · el otro equipo baja la unión como anexo, sin conflicto', leer(A.estadoDir, 'bitacora/2026-01-05.md') === bC && !r.conflictos.some((x) => /bitacora/.test(x.ruta)), JSON.stringify([r.conflictos, r.bajadas]));
  r = C3.sync();
  v('5.3.1 · una pasada más queda quieta (sin subir ni bajar la bitácora)', !r.subidas.concat(r.bajadas).some((x) => /bitacora/.test(x.ruta)) && !r.conflictos.length, JSON.stringify(r));
  // Una nota que no es bitácora, cambiada en los dos lados, sigue siendo conflicto (la unión es solo para la bitácora).
  escribir(A.estadoDir, 'riesgos/R-901 — prueba.md', '---\ntipo: riesgo\n---\nversión A\n'); A.sync(); C3.sync();
  escribir(A.estadoDir, 'riesgos/R-901 — prueba.md', '---\ntipo: riesgo\n---\nversión A2\n');
  escribir(C3.estadoDir, 'riesgos/R-901 — prueba.md', '---\ntipo: riesgo\n---\nversión C2\n');
  A.sync(); r = C3.sync();
  v('5.3.1 · control: una nota que no es bitácora, cambiada en los dos, sigue en conflicto', r.conflictos.some((x) => /R-901/.test(x.ruta)), JSON.stringify(r.conflictos));
  // La función sola.
  const U = S.unirBitacora;
  const pre = '# Bitácora 2026-01-06\n\n';
  const loc = pre + '## 08:00\n- Tú: a\n- OS: a1\n\n## 09:30\n- Tú: solo local\n';
  const rem = pre + '## 08:00\n- Tú: a\n- OS: otra de la nube\n\n## 09:00\n- Tú: solo nube\n\n## 10:00\n- Tú: tarde\n';
  const u = U(loc, rem);
  v('5.3.1 · unir: el mismo bloque junta sus líneas (nube primero) y ninguna se pierde', u !== null && /## 08:00\n- Tú: a\n- OS: otra de la nube\n- OS: a1/.test(u), u);
  v('5.3.1 · unir: el bloque nuevo entra por su hora', u.indexOf('## 09:00') < u.indexOf('## 09:30') && u.indexOf('## 09:30') < u.indexOf('## 10:00'), u);
  v('5.3.1 · unir: con finales \\r\\n da lo mismo', U(loc.replace(/\n/g, '\r\n'), rem) === u);
  v('5.3.1 · unir: unir dos veces no cambia nada (idempotente)', U(u, rem) === u && U(u, u) === u);
  const pegado = '# B\n## 08:00\n- a\n## 09:00\n- b\n';
  v('5.3.1 · unir: respeta el formato sin línea en blanco entre bloques', U(pegado, pegado) === pegado && U(pegado + '## 10:00\n- c\n', pegado) === pegado + '## 10:00\n- c\n');
  const dup = '## 10:00\n- uno\n## 10:00\n- dos\n';
  v('5.3.1 · unir: encabezados repetidos se emparejan por orden, sin mezclar sus líneas', U(dup, dup) === dup && U(dup + '- tres\n', dup) === dup + '- tres\n');
  v('5.3.1 · unir: el preámbulo propio de cada lado se conserva', U('# B\nlínea local\n## 08:00\n- x\n', '# B\n## 08:00\n- x\n').includes('línea local'));

  probarEspejoHandoff(v, D);
}
const Cf = () => require(path.join(SCRIPTS, 'lib', 'cerebro-cifrado.js'));

/** handoff.js espejo / elegir con un home propio (config.json → stateDir) y procesos aparte. */
function probarEspejoHandoff(v, D) {
  const { spawnSync } = require('child_process');
  const H = path.join(D, 'v53-home'), E = path.join(D, 'v53-estado');
  fs.mkdirSync(H, { recursive: true }); fs.mkdirSync(E, { recursive: true });
  fs.writeFileSync(path.join(H, 'config.json'), JSON.stringify({ stateDir: E, zonaHoraria: 'America/Bogota' }));
  const hf = (cwd, ...a) => spawnSync(process.execPath, [path.join(SCRIPTS, 'handoff.js'), ...a], { cwd, encoding: 'utf8', env: Object.assign({}, process.env, { PERSONAL_OS_HOME: H }) });
  const P = path.join(D, 'Proyecto X_Mesa');
  fs.mkdirSync(P, { recursive: true });
  fs.writeFileSync(path.join(P, 'HANDOFF.md'), '# HANDOFF — X\n> Actualizado: 2026-01-05 10:00\n\n## Siguiente paso sugerido\nSeguir con la prueba.\n');
  let r = hf(P, 'espejo', '--root', P);
  const dirH = path.join(E, 'handoffs');
  const archivos = fs.existsSync(dirH) ? fs.readdirSync(dirH) : [];
  const esp = archivos.length === 1 ? path.join(dirH, archivos[0]) : null;
  v('5.3 · espejo: un archivo en <estado>/handoffs con clave limpia', r.status === 0 && esp && /^[a-z0-9-]+-proyecto-x-mesa\.md$/.test(archivos[0]), r.stdout + r.stderr + archivos.join(','));
  const txt = esp ? fs.readFileSync(esp, 'utf8') : '';
  v('5.3 · espejo: frontmatter ruta_origen, equipo, actualizado con zona y el cuerpo', /^---\nruta_origen: ".*Proyecto X_Mesa"\nequipo: ".+"\nactualizado: "\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00"\n---\n# HANDOFF — X/.test(txt), txt.slice(0, 300));
  const elegir = (cwd, ...a) => JSON.parse(hf(cwd, 'elegir', '--json', ...a).stdout);
  v('5.3 · elegir: con el mismo contenido, el local', elegir(P, '--root', P).usar === 'local');
  // otro equipo escribió el espejo después
  const futuro = new Date(Date.now() + 3600000).toISOString().replace(/\.\d+Z$/, '-00:00').replace(/-00:00$/, '+00:00');
  fs.writeFileSync(esp, `---\nruta_origen: "x"\nequipo: "equipo-dos"\nactualizado: "${futuro}"\n---\n# HANDOFF — X\nVersión del otro equipo.\n`);
  let x = elegir(P, '--root', P);
  v('5.3 · elegir: el espejo más nuevo gana y lo dice', x.usar === 'espejo' && /retomado del cerebro, escrito en equipo-dos a las/.test(x.motivo), JSON.stringify(x));
  r = hf(P, 'espejo', '--root', P);
  v('5.3 · espejo: no pisa un espejo más nuevo y distinto (sale 3)', r.status === 3 && /AVISO/.test(r.stdout) && fs.readFileSync(esp, 'utf8').includes('otro equipo'), r.stdout);
  // control negativo: el local es más nuevo
  fs.writeFileSync(esp, `---\nruta_origen: "x"\nequipo: "equipo-dos"\nactualizado: "2020-01-01T00:00:00-05:00"\n---\n# HANDOFF — X\nVersión vieja del otro equipo.\n`);
  x = elegir(P, '--root', P);
  v('5.3 · control: un local más nuevo no lo pisa el espejo', x.usar === 'local' && /más nuevo/.test(x.motivo), JSON.stringify(x));
  r = hf(P, 'espejo', '--root', P);
  v('5.3 · espejo: reemplaza un espejo más viejo', r.status === 0 && fs.readFileSync(esp, 'utf8').includes('Seguir con la prueba'), r.stdout);
  fs.unlinkSync(path.join(P, 'HANDOFF.md'));
  x = elegir(P, '--root', P);
  v('5.3 · elegir: sin handoff local, el espejo', x.usar === 'espejo' && /no hay handoff local/.test(x.motivo), JSON.stringify(x));
  // multi-frente: set deja el espejo del frente; --estado del frente no se confunde con la carpeta de estado
  const R = path.join(D, 'raiz-multi');
  fs.mkdirSync(R, { recursive: true });
  hf(R, 'init', '--root', R);
  fs.writeFileSync(path.join(R, 'handoff', 'fr-uno.md'), '# HANDOFF · Uno\n> Frente fr-uno · personal\n');
  r = hf(R, 'set', '--root', R, '--slug', 'fr-uno', '--titulo', 'Uno', '--ambito', 'personal', '--estado', 'texto-de-estado', '--siguiente', 'algo');
  const claveR = fs.readdirSync(dirH).find((n) => /raiz-multi$/.test(n));
  const espF = claveR ? path.join(dirH, claveR, 'fr-uno.md') : '';
  v('5.3 · multi-frente: set deja handoffs/<clave>/<frente>.md con «frente»', r.status === 0 && espF && fs.existsSync(espF) && /frente: "fr-uno"/.test(fs.readFileSync(espF, 'utf8')), r.stdout + r.stderr);
  v('5.3 · control: --estado del frente no se toma como carpeta', !fs.existsSync(path.join(R, 'texto-de-estado')) && !fs.existsSync(path.join(R, 'texto-de-estado', 'handoffs')));
  fs.writeFileSync(path.join(dirH, claveR, 'fr-dos.md'), `---\nequipo: "equipo-dos"\nactualizado: "${futuro}"\nfrente: "fr-dos"\n---\n# HANDOFF · Dos\n`);
  const lista = elegir(R, '--root', R);
  v('5.3 · elegir en multi-frente suma el frente que solo está en el cerebro', Array.isArray(lista) && lista.some((f) => f.frente === 'fr-dos' && f.usar === 'espejo')
    && lista.some((f) => f.frente === 'fr-uno' && f.usar === 'local'), JSON.stringify(lista));
}

module.exports = { probar };

if (require.main === module) {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-nube-sin-red-'));
  process.env.PERSONAL_OS_HOME = path.join(T, 'os-home');
  let fallos = 0;
  const v = (n, ok, d) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${n}${ok || !d ? '' : ' · ' + String(d).slice(0, 300)}`); };
  try { probar(v, T); } catch (e) { v('la prueba corre sin excepciones', false, e && e.stack); } finally { fs.rmSync(T, { recursive: true, force: true }); }
  console.log(fallos ? `\n${fallos} control(es) fallan.` : '\nCerebro en la nube (sin red): todo funciona.');
  process.exit(fallos ? 1 : 0);
}
