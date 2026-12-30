-- =====================================================================
-- Diagnostico fase 9 (multisucursal). SOLO LECTURA.
-- Correr en produccion antes de la migration.
-- =====================================================================

-- 1. Ya hay comercios con mas de una terminal de la misma app? (deberia dar 0 filas)
SELECT idCliente, idApp, COUNT(*) AS n FROM apps_cliente GROUP BY idCliente, idApp HAVING n > 1;

-- 2. Comercios con mensualidad y mas de una terminal (cualquier app): el backfill del monto
--    no es automatico: el paso 3 de la migration los deja en 0. Cargar el monto de cada
--    terminal apenas aplicada la migration, ANTES de levantar el AdminServer nuevo.
SELECT c.id, c.nombre, c.monto_mensual, COUNT(ac.id) AS terminales
  FROM clientes c JOIN apps_cliente ac ON ac.idCliente = c.id
 WHERE c.monto_mensual > 0 GROUP BY c.id, c.nombre, c.monto_mensual HAVING terminales > 1;

-- 3. Clientes activos con mensualidad y SIN terminal: despues de la migration el monto sale
--    de las terminales, asi que a estos se les deja de generar la mensualidad.
SELECT c.id, c.nombre, c.monto_mensual
  FROM clientes c LEFT JOIN apps_cliente ac ON ac.idCliente = c.id
 WHERE c.fechaBaja IS NULL AND c.monto_mensual > 0 AND ac.id IS NULL;

-- 4. Clientes activos con mensualidad cuyas terminales estan TODAS deshabilitadas: solo se
--    facturan las habilitadas, asi que dejan de generar la mensualidad.
SELECT c.id, c.nombre, c.monto_mensual
  FROM clientes c JOIN apps_cliente ac ON ac.idCliente = c.id
 WHERE c.fechaBaja IS NULL AND c.monto_mensual > 0
 GROUP BY c.id, c.nombre, c.monto_mensual HAVING SUM(ac.habilitado = 1) = 0;
