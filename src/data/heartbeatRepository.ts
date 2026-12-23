import db from '../db';
import logger from '../log/logger';

export interface HeartbeatRespuesta {
    rollback:      true | null;
    rollbackFront: { version: string; zipUrl: string } | null;
    pausado:       boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PUESTOS = 50;

function recortar(valor: any, largo: number): string | null {
    if (typeof valor !== 'string') return null;
    const v = valor.trim().slice(0, largo);
    return v.length > 0 ? v : null;
}

class HeartbeatRepository {

    async registrar(data: any): Promise<HeartbeatRespuesta> {
        const connection = await db.getConnection();

        try {
            // Actualiza el timestamp en apps_cliente.
            await connection.query(
                `UPDATE apps_cliente SET ultimo_heartbeat = NOW()
                 WHERE terminal = ? AND idApp = ?`,
                [data.terminal, data.idApp]
            );

            // Inserta en el historial de heartbeats.
            await connection.query(
                `INSERT INTO heartbeats (
                    terminal, idApp, version_back, version_front,
                    confirmacion_front_pendiente,
                    db_status, tiempo_activo, errores_recientes,
                    ultimo_backup_fecha, ultimo_backup_ok, terminales_lan_activas
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    data.terminal,
                    data.idApp,
                    data.versionBack ?? null,
                    data.versionFront ?? null,
                    data.confirmacionFrontPendiente ? 1 : 0,
                    data.dbStatus ?? null,
                    data.tiempoActivo ?? null,
                    data.erroresRecientes ?? 0,
                    data.ultimoBackupFecha ?? null,
                    data.ultimoBackupOk !== undefined ? (data.ultimoBackupOk ? 1 : 0) : null,
                    data.terminalesLanActivas ?? 1,
                ]
            );

            // Persiste el evento de actualización si viene en el payload.
            if (data.eventoActualizacion) {
                const ev = data.eventoActualizacion;
                await connection.query(
                    `INSERT INTO eventos_actualizacion
                        (terminal, idApp, tipo, version, error, reintentos, fecha)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        data.terminal,
                        data.idApp,
                        ev.tipo        ?? 'desconocido',
                        ev.version     ?? null,
                        ev.error       ?? null,
                        ev.reintentos  ?? 0,
                        ev.fecha ? new Date(ev.fecha) : new Date(),
                    ]
                );
            }

            // Persiste el evento de actualización del FRONTEND si viene en el payload.
            // Se distingue del back con el prefijo 'front_' en la columna tipo.
            if (data.eventoActualizacionFront) {
                const evf = data.eventoActualizacionFront;
                await connection.query(
                    `INSERT INTO eventos_actualizacion
                        (terminal, maquina, idApp, tipo, version, error, reintentos, fecha)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        data.terminal,
                        evf.maquina ?? null,
                        data.idApp,
                        'front_' + (evf.resultado ?? 'desconocido'),
                        evf.versionActual ?? evf.versionOrigen ?? null,
                        evf.error ?? null,
                        0,
                        evf.timestamp ? new Date(evf.timestamp) : new Date(),
                    ]
                );

                // Si el front booteó OK, una orden de rollback de front pendiente
                // se considera aplicada (confirmación automática).
                if (evf.resultado === 'ok') {
                    await connection.query(
                        `UPDATE ordenes_rollback_front
                         SET estado = 'aplicada', fecha_aplicada = NOW()
                         WHERE terminal = ? AND idApp = ? AND estado = 'pendiente'`,
                        [data.terminal, data.idApp]
                    );
                }
            }

            // Puestos (PCs) de la terminal. Nunca hace fallar el heartbeat:
            // las instrucciones de rollback se tienen que devolver igual.
            try {
                await this.guardarPuestos(connection, data.terminal, data.idApp, data.puestos);
            } catch (e: any) {
                logger.error('Error al guardar los puestos del heartbeat. ' + e.message);
            }

            // --- Rollback de BACKEND ---------------------------------------
            const [rows]: any = await connection.query(
                `SELECT id, version_origen FROM ordenes_rollback
                 WHERE terminal = ? AND idApp = ? AND estado = 'pendiente'
                 LIMIT 1`,
                [data.terminal, data.idApp]
            );

            const orden = rows[0] ?? null;
            let rollback: true | null = null;

            if (orden) {
                // Si la versión reportada ya es distinta a la versión "mala" → rollback aplicado.
                if (data.versionBack && data.versionBack !== orden.version_origen) {
                    await connection.query(
                        `UPDATE ordenes_rollback
                         SET estado = 'aplicada', fecha_aplicada = NOW()
                         WHERE id = ?`,
                        [orden.id]
                    );
                } else {
                    // Aún sigue en la versión mala → seguir instruyendo rollback.
                    rollback = true;
                }
            }

            // --- Rollback de FRONTEND --------------------------------------
            const [rowsFront]: any = await connection.query(
                `SELECT id, version_destino, zip_url FROM ordenes_rollback_front
                 WHERE terminal = ? AND idApp = ? AND estado = 'pendiente'
                 ORDER BY fecha DESC LIMIT 1`,
                [data.terminal, data.idApp]
            );
            const ordenFront = rowsFront[0] ?? null;

            // --- Pausa de actualizaciones ----------------------------------
            const [rowsPausa]: any = await connection.query(
                `SELECT pausado FROM apps_cliente WHERE terminal = ? AND idApp = ? LIMIT 1`,
                [data.terminal, data.idApp]
            );

            return {
                rollback,
                rollbackFront: ordenFront
                    ? { version: ordenFront.version_destino, zipUrl: ordenFront.zip_url }
                    : null,
                pausado: !!rowsPausa[0]?.pausado,
            };

        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    // Upsert de la lista de puestos que manda la terminal. Si no viene o no es
    // un array (terminal sin actualizar) no hace nada. Nunca borra puestos.
    private async guardarPuestos(connection: any, terminal: string, idApp: number, puestos: any): Promise<void> {
        if (!Array.isArray(puestos)) return;

        for (const p of puestos.slice(0, MAX_PUESTOS)) {
            if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !UUID_RE.test(p.id)) {
                logger.warn('Heartbeat: puesto descartado por formato invalido. terminal=' + terminal);
                continue;
            }

            const seg = Number.isInteger(p.segundosDesdeVisto) && p.segundosDesdeVisto >= 0
                ? p.segundosDesdeVisto : null;

            await connection.query(
                `INSERT INTO puestos
                    (terminal, idApp, puestoId, nombre, hostname, so, version_front,
                     es_servidor, ultimo_visto)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?,
                         IF(? IS NULL, NULL, NOW() - INTERVAL ? SECOND))
                 ON DUPLICATE KEY UPDATE
                    nombre        = VALUES(nombre),
                    hostname      = VALUES(hostname),
                    so            = VALUES(so),
                    version_front = VALUES(version_front),
                    es_servidor   = VALUES(es_servidor),
                    ultimo_visto  = VALUES(ultimo_visto),
                    fecha_reporte = NOW()`,
                [
                    terminal,
                    idApp,
                    p.id.toLowerCase(),
                    recortar(p.nombre, 60),
                    recortar(p.hostname, 100),
                    recortar(p.so, 100),
                    recortar(p.versionFront, 20),
                    p.esServidor ? 1 : 0,
                    seg,
                    seg,
                ]
            );
        }
    }
}

export const HeartbeatRepo = new HeartbeatRepository();
