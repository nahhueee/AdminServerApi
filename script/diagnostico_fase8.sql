-- =====================================================================
-- Diagnostico fase 8 — SOLO LECTURA. Correr en la base de produccion de
-- AdminServer ANTES de aplicar migration_fase8_terminales_puestos.sql.
--
-- Si las consultas 3, 4 o 5 devuelven filas, FRENAR: cada caso se
-- resuelve con Nahu antes de la migration.
-- =====================================================================

-- 1. Version de MySQL
SELECT VERSION();

-- 2. Motor de las tablas (la FK exige InnoDB)
SELECT TABLE_NAME AS tabla, ENGINE AS motor FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('clientes','apps_cliente');

-- 3. Terminales sin comercio (bloquean la FK)
SELECT ac.id, ac.terminal, ac.DNI, ac.idApp FROM apps_cliente ac
 LEFT JOIN clientes c ON c.DNI = ac.DNI WHERE c.id IS NULL;

-- 4. DNI repetidos en clientes (el backfill seria ambiguo)
SELECT DNI, COUNT(*) AS n FROM clientes GROUP BY DNI HAVING n > 1;

-- 5. DNI que no entran en INT (o que MySQL recorto a 2147483647)
SELECT id, DNI FROM clientes WHERE DNI > 2147483647;
SELECT id, terminal, DNI FROM apps_cliente WHERE DNI >= 2147483647;
