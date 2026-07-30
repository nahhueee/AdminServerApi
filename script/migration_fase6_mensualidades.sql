-- =====================================================================
-- Migration fase 6 — Mensualidades, extensión de pagos, recibos
-- Ver handoff_mensualidades_pagos.md
--
-- Cubre:
--   1. monto_mensual por cliente (0 = comodato, no genera mensualidad).
--   2. Tabla mensualidades: cargo recurrente mensual, monto congelado
--      (snapshot) al generar. UNIQUE(idCliente, periodo) garantiza
--      idempotencia de la generación automática/manual.
--   3. Extensión de pagos_cliente: metodo_pago + obs más rica.
--   4. Tabla recibos: comercial, NO fiscal (no reemplaza AFIP). snapshot
--      JSON permite reemitir el PDF idéntico aunque el cliente cambie después.
--
-- Idempotente: usar IF NOT EXISTS no aplica a ALTER TABLE; aplicar una sola
-- vez, igual que fase5.
-- =====================================================================

-- 1. Monto de mensualidad por cliente ---------------------------------
ALTER TABLE clientes
  ADD COLUMN monto_mensual DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER descripcion;

-- 2. Mensualidades (cargo recurrente) ---------------------------------
CREATE TABLE mensualidades (
    id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    idCliente         INT NOT NULL,
    periodo           DATE NOT NULL,           -- primer día del mes: 2026-07-01
    monto             DECIMAL(10,2) NOT NULL,  -- snapshot al generar
    fecha_vencimiento DATE NOT NULL,           -- día 5 del período
    fecha_pago        DATE NULL,
    metodo_pago       VARCHAR(30) NULL,
    obs               VARCHAR(200) NULL,
    fecha_generacion  DATETIME NOT NULL,
    UNIQUE KEY uq_cliente_periodo (idCliente, periodo),
    KEY idx_periodo (periodo),
    KEY idx_venc (fecha_vencimiento)
);

-- 3. Extensión de pagos puntuales -------------------------------------
ALTER TABLE pagos_cliente
  ADD COLUMN metodo_pago VARCHAR(30) NULL AFTER monto,
  MODIFY COLUMN obs VARCHAR(200);   -- descripción más rica para el recibo

-- 4. Recibos (archivo reproducible, comercial NO fiscal) --------------
CREATE TABLE recibos (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    numero        INT NOT NULL,                    -- correlativo interno
    tipo          ENUM('mensualidad','pago') NOT NULL,
    ref_id        INT NOT NULL,                    -- id de mensualidad o pago
    idCliente     INT NOT NULL,
    monto         DECIMAL(10,2) NOT NULL,
    fecha_emision DATETIME NOT NULL,
    snapshot      JSON NOT NULL,                   -- cliente, concepto, metodo al emitir
    ruta_pdf      VARCHAR(255) NULL,               -- opcional: PDF persistido
    UNIQUE KEY uq_numero (numero),
    KEY idx_ref (tipo, ref_id)
);
