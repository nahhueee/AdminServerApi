-- =====================================================================
-- Migration fase 8 — Comercio -> terminal -> puestos
--
-- Problema que resuelve:
--   1. La relacion comercio-terminal era por DNI (apps_cliente.DNI = clientes.DNI)
--      y con tipos distintos: clientes.DNI es BIGINT y apps_cliente.DNI era INT,
--      asi que un CUIT de 11 digitos no entraba.
--   2. AdminServer solo recibia un numero (terminales_lan_activas) y no sabia
--      que PCs (puestos) tiene cada terminal ni que version de front corre cada una.
--
-- Que cambia:
--   1. apps_cliente.DNI pasa a BIGINT y se agrega apps_cliente.idCliente (FK a
--      clientes.id) con backfill por DNI. DNI se mantiene (lo usan la URL
--      obtener/:dni/:idApp y el instalador).
--   2. Tabla nueva `puestos`: espejo de la tabla local `puestos` de cada
--      terminal, alimentada desde el heartbeat. Nunca se borran filas.
--
-- Antes de aplicar:
--   * Correr script/diagnostico_fase8.sql y resolver cualquier fila de las
--     consultas 3, 4 y 5.
--   * Backup previo de la base. Se aplica UNA sola vez; si se corta a la
--     mitad hay que terminarla a mano.
-- =====================================================================

-- 0. Fechas cero ('0000-00-00'): el ALTER reconstruye la tabla y MySQL en modo
--    estricto (NO_ZERO_DATE) rechaza esas filas. Se normalizan a NOW().
UPDATE apps_cliente SET fecha_back  = NOW() WHERE CAST(fecha_back  AS CHAR) LIKE '0000%';
UPDATE apps_cliente SET fecha_front = NOW() WHERE CAST(fecha_front AS CHAR) LIKE '0000%';

-- 1. Relacion por id
-- (DNI forma parte de la PK (id, DNI, idApp): debe seguir siendo NOT NULL)
ALTER TABLE apps_cliente
  MODIFY COLUMN DNI BIGINT NOT NULL,
  ADD COLUMN idCliente INT UNSIGNED NULL AFTER id,
  ADD INDEX idx_apps_cliente_idCliente (idCliente);

UPDATE apps_cliente ac JOIN clientes c ON c.DNI = ac.DNI SET ac.idCliente = c.id;

ALTER TABLE apps_cliente
  ADD CONSTRAINT fk_apps_cliente_cliente FOREIGN KEY (idCliente) REFERENCES clientes(id);

-- 2. Puestos (espejo de la tabla local `puestos` de cada terminal)
CREATE TABLE IF NOT EXISTS puestos (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  terminal      VARCHAR(36)  NOT NULL,
  idApp         INT          NOT NULL,
  puestoId      CHAR(36)     NOT NULL,
  nombre        VARCHAR(60)  NULL,
  hostname      VARCHAR(100) NULL,
  so            VARCHAR(100) NULL,
  version_front VARCHAR(20)  NULL,
  es_servidor   TINYINT(1)   NOT NULL DEFAULT 0,
  ultimo_visto  DATETIME     NULL,              -- NOW() - segundosDesdeVisto (decision 4)
  fecha_alta    DATETIME     NOT NULL DEFAULT NOW(),
  fecha_reporte DATETIME     NOT NULL DEFAULT NOW(),  -- ultimo heartbeat que lo trajo
  UNIQUE KEY uq_puestos_terminal_puesto (terminal, idApp, puestoId),
  INDEX idx_puestos_terminal (terminal, idApp, ultimo_visto)
) ENGINE=InnoDB;
