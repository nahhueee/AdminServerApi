-- =====================================================================
-- Migration fase 5 — Estado de pausa por terminal
-- Ver handoff_adminserver_fixes_pausa_gating.md
--
-- Cubre:
--   1. Columna `pausado` en apps_cliente.
--      Semántica: pausado = 1 → terminal sigue operando pero AdminServer
--      NO le ofrece updates en los endpoints de update-check.
--      Es distinto de `habilitado` (que bloquea la terminal por completo).
--
-- Default 0: todas las terminales existentes quedan no-pausadas.
-- Idempotente: usar IF NOT EXISTS no aplica a ALTER TABLE; aplicar una sola vez.
-- =====================================================================

-- 1. Pausa de actualizaciones por terminal ----------------------------
ALTER TABLE apps_cliente
  ADD COLUMN pausado TINYINT(1) NOT NULL DEFAULT 0 AFTER habilitado;
