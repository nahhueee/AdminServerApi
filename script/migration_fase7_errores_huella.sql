-- =====================================================================
-- Migration fase 7 — Errores: agrupación por huella + detalle técnico
--
-- Problema que resuelve:
--   errores_instalaciones era UNIQUE(terminal, idApp, codigo), así que
--   TODOS los errores de un mismo código colapsaban en una fila por
--   terminal y el mensaje se pisaba con el último que llegara.
--   INTERNAL_ERROR se usa en decenas de rutas distintas en EasySalesApi:
--   una fila con 12 ocurrencias podían ser 12 problemas diferentes.
--
--   Además solo se guardaba codigo + mensaje: sin ruta, módulo, causa ni
--   stack no había forma de replicar el error sin entrar a la terminal.
--
-- Qué cambia:
--   1. Nueva columna `huella` (la calcula EasySalesApi: sha1 corto de
--      código + mensaje normalizado + módulo/ruta). Pasa a formar parte
--      de la clave única → un problema distinto = una fila distinta.
--   2. Columnas de detalle del último evento de esa huella.
--
-- Compatibilidad:
--   Las filas existentes quedan con huella = '' y siguen agrupando como
--   antes. Las terminales con EasySalesApi viejo (sin huella) también
--   caen en '' y no rompen: el default cubre el caso.
--
-- Idempotente: NO. ALTER TABLE no soporta IF NOT EXISTS en MySQL 5.7 —
-- aplicar una sola vez, igual que fase5 y fase6.
-- =====================================================================

USE dbadminserver;

-- 1. Huella + detalle técnico -----------------------------------------
ALTER TABLE errores_instalaciones
  ADD COLUMN huella      VARCHAR(16)  NOT NULL DEFAULT '' AFTER codigo,
  ADD COLUMN route       VARCHAR(255) NULL AFTER mensaje,
  ADD COLUMN metodo_http VARCHAR(10)  NULL AFTER route,
  ADD COLUMN modulo      VARCHAR(150) NULL AFTER metodo_http,
  ADD COLUMN metodo      VARCHAR(150) NULL AFTER modulo,
  ADD COLUMN pantalla    VARCHAR(255) NULL AFTER metodo,
  ADD COLUMN causa       VARCHAR(400) NULL AFTER pantalla,
  ADD COLUMN stack       TEXT         NULL AFTER causa;

-- 2. La huella entra en la clave de agregación ------------------------
-- Sin esto el AdminServer volvería a colapsar por código lo que la
-- terminal ya se tomó el trabajo de separar.
ALTER TABLE errores_instalaciones
  DROP INDEX uq_terminal_app_codigo,
  ADD UNIQUE KEY uq_terminal_app_codigo_huella (terminal, idApp, codigo, huella);

-- 3. Limpieza opcional (NO ejecutar ahora) ----------------------------
-- Las filas anteriores a esta migración quedan con huella = '' y conviven
-- con las nuevas: el mismo problema aparece dos veces (una sin detalle)
-- hasta que la fila vieja deje de recibir ocurrencias. Cuando TODAS las
-- terminales estén actualizadas y ya no llegue nada con huella vacía,
-- se puede correr:
--
--   DELETE FROM errores_instalaciones WHERE huella = '';
