-- =====================================================================
-- Migration fase 9 — Mas de una sucursal por comercio
--
-- Problema que resuelve:
--   Un comercio no podia tener dos instalaciones de la misma app: se pegaban
--   en la misma terminal y los backups se pisaban.
--
-- Que cambia:
--   1. apps_cliente suma nombre, monto_mensual y pendiente (sucursal creada
--      deshabilitada que todavia no se habilito nunca).
--   2. backups_registro suma terminal (NULL = instalacion vieja).
--   3. El monto del comercio pasa a la terminal (solo comercios con UNA terminal).
--      clientes.monto_mensual NO se borra.
--
-- Antes de aplicar:
--   * Correr script/diagnostico_fase9.sql. Los comercios de la consulta 2 quedan en 0:
--     cargar el monto de cada terminal antes de levantar el AdminServer nuevo.
--   * Backup previo de la base. Se aplica UNA sola vez; si se corta a la
--     mitad hay que terminarla a mano.
-- =====================================================================

-- 1. Nombre, monto y pendiente por terminal
ALTER TABLE apps_cliente
  ADD COLUMN nombre        VARCHAR(60)   NULL AFTER terminal,
  ADD COLUMN monto_mensual DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER habilitado,
  ADD COLUMN pendiente     TINYINT(1)    NOT NULL DEFAULT 0 AFTER monto_mensual;

-- 2. Backups por terminal
ALTER TABLE backups_registro
  ADD COLUMN terminal VARCHAR(36) NULL AFTER DNI,
  ADD INDEX idx_backups_terminal (terminal, idApp);

-- 3. Monto: comercios con UNA sola terminal heredan el monto del comercio
UPDATE apps_cliente ac
  JOIN (SELECT idCliente FROM apps_cliente GROUP BY idCliente HAVING COUNT(*) = 1) uno ON uno.idCliente = ac.idCliente
  JOIN clientes c ON c.id = ac.idCliente
   SET ac.monto_mensual = c.monto_mensual;
