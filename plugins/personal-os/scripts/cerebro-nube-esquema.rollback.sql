-- Personal OS · rollback del esquema del cerebro en la nube (deshace cerebro-nube-esquema.sql).
--
-- Borra el esquema propio con TODO lo que tiene (notas cifradas, trozos, enlaces, dispositivos y marcas). No toca
-- la extensión vector (puede usarla otra cosa) ni el esquema public. Los .md de cada equipo no se tocan: son la
-- fuente; se puede volver a inicializar y subir.
-- El motor lo corre solo sobre esquemas de prueba (cerebro_prueba…); el esquema real se borra a mano.
drop schema if exists __ESQUEMA__ cascade;
