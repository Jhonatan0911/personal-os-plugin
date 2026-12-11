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
