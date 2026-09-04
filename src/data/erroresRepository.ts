import db from '../db';

class ErroresRepository {

    async registrarBatch(terminal: string, idApp: number, errores: any[]): Promise<void> {
        if (!errores || errores.length === 0) return;
        const connection = await db.getConnection();
        try {
            for (const error of errores) {
                // huella: la calcula la terminal (schema 2). Las terminales con
                // EasySalesApi viejo no la mandan y caen en '' — agrupan como antes.
                // El detalle refleja siempre la ocurrencia mas reciente, por eso se
                // pisa en el ON DUPLICATE igual que el mensaje.
                await connection.query(
                    `INSERT INTO errores_instalaciones
                        (terminal, idApp, codigo, huella, mensaje,
                         route, metodo_http, modulo, metodo, pantalla, causa, stack,
                         cantidad, fecha_primero, fecha_ultimo)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        cantidad     = cantidad + VALUES(cantidad),
                        mensaje      = VALUES(mensaje),
                        route        = VALUES(route),
                        metodo_http  = VALUES(metodo_http),
                        modulo       = VALUES(modulo),
                        metodo       = VALUES(metodo),
                        pantalla     = VALUES(pantalla),
                        causa        = VALUES(causa),
                        stack        = VALUES(stack),
                        fecha_ultimo = VALUES(fecha_ultimo)`,
                    [
                        terminal,
                        idApp,
                        error.codigo,
                        error.huella       ?? '',
                        error.mensaje      ?? null,
                        error.route        ?? null,
                        error.metodoHttp   ?? null,
                        error.modulo       ?? null,
                        error.metodo       ?? null,
                        error.pantalla     ?? null,
                        error.causa        ?? null,
                        error.stack        ?? null,
                        error.cantidad     ?? 1,
                        error.fechaPrimero ?? new Date(),
                        error.fechaUltimo  ?? new Date(),
                    ]
                );
            }
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    async verificarBatchProcesado(terminal: string, batchId: string): Promise<boolean> {
        const connection = await db.getConnection();
        try {
            const [rows]: any = await connection.query(
                'SELECT 1 FROM batches_procesados WHERE terminal = ? AND batch_id = ?',
                [terminal, batchId]
            );
            return rows.length > 0;
        } finally {
            connection.release();
        }
    }

    async registrarBatchId(terminal: string, batchId: string): Promise<void> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                'INSERT IGNORE INTO batches_procesados (terminal, batch_id) VALUES (?, ?)',
                [terminal, batchId]
            );
        } finally {
            connection.release();
        }
    }

    async limpiarBatchesViejos(): Promise<void> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                'DELETE FROM batches_procesados WHERE fecha < DATE_SUB(NOW(), INTERVAL 7 DAY)'
            );
        } finally {
            connection.release();
        }
    }

    // Errores agregados por codigo para una app.
    // Suma cantidades y cuenta instalaciones (DNI) distintas afectadas.
    async ObtenerErroresAgregados(idApp: number): Promise<any[]> {
        const connection = await db.getConnection();
        try {
            const [rows]: any = await connection.query(
                `SELECT
                    ei.codigo,
                    SUM(ei.cantidad)       AS cantidad_total,
                    COUNT(DISTINCT ac.DNI) AS instalaciones_afectadas,
                    MIN(ei.fecha_primero)  AS primera_ocurrencia,
                    MAX(ei.fecha_ultimo)   AS ultima_ocurrencia
                FROM errores_instalaciones ei
                INNER JOIN apps_cliente ac
                    ON ei.terminal = ac.terminal AND ei.idApp = ac.idApp
                WHERE ei.idApp = ?
                GROUP BY ei.codigo
                ORDER BY cantidad_total DESC`,
                [idApp]
            );
            return rows;
        } finally {
            connection.release();
        }
    }

    // Detalle de un codigo de error: que instalaciones lo reportaron y cuantas veces.
    // Agrupa por instalacion (DNI) Y POR HUELLA: un mismo codigo puede venir de
    // problemas distintos (INTERNAL_ERROR se usa en decenas de rutas), asi que
    // una instalacion con dos problemas distintos aparece en dos filas.
    //
    // Los MAX() sobre texto son validos porque dentro de una huella los mensajes
    // son equivalentes por construccion (la huella se calcula sobre el mensaje
    // normalizado). Para las filas viejas, con huella = '', vale la salvedad de
    // siempre: el texto es el de una ocurrencia cualquiera del grupo.
    async ObtenerDetalleError(idApp: number, codigo: string): Promise<any[]> {
        const connection = await db.getConnection();
        try {
            const [rows]: any = await connection.query(
                `SELECT
                    c.nombre               AS cliente,
                    ac.DNI,
                    ei.huella,
                    SUM(ei.cantidad)       AS cantidad,
                    MIN(ei.fecha_primero)  AS primera_ocurrencia,
                    MAX(ei.fecha_ultimo)   AS ultima_ocurrencia,
                    MAX(ei.mensaje)        AS mensaje,
                    MAX(ei.route)          AS route,
                    MAX(ei.metodo_http)    AS metodo_http,
                    MAX(ei.modulo)         AS modulo,
                    MAX(ei.metodo)         AS metodo,
                    MAX(ei.pantalla)       AS pantalla,
                    MAX(ei.causa)          AS causa,
                    MAX(ei.stack)          AS stack
                FROM errores_instalaciones ei
                INNER JOIN apps_cliente ac
                    ON ei.terminal = ac.terminal AND ei.idApp = ac.idApp
                INNER JOIN clientes c
                    ON ac.DNI = c.DNI
                WHERE ei.idApp = ? AND ei.codigo = ?
                GROUP BY ac.DNI, c.nombre, ei.huella
                ORDER BY cantidad DESC`,
                [idApp, codigo]
            );
            return rows;
        } finally {
            connection.release();
        }
    }

    // Problemas distintos dentro de un codigo, sin abrir por instalacion.
    // Responde "que esta fallando realmente detras de este codigo" — que es la
    // pregunta que el panel no podia contestar cuando todo colapsaba por codigo.
    async ObtenerHuellasPorCodigo(idApp: number, codigo: string): Promise<any[]> {
        const connection = await db.getConnection();
        try {
            const [rows]: any = await connection.query(
                `SELECT
                    ei.huella,
                    SUM(ei.cantidad)       AS cantidad_total,
                    COUNT(DISTINCT ac.DNI) AS instalaciones_afectadas,
                    MIN(ei.fecha_primero)  AS primera_ocurrencia,
                    MAX(ei.fecha_ultimo)   AS ultima_ocurrencia,
                    MAX(ei.mensaje)        AS mensaje,
                    MAX(ei.route)          AS route,
                    MAX(ei.metodo_http)    AS metodo_http,
                    MAX(ei.modulo)         AS modulo,
                    MAX(ei.metodo)         AS metodo,
                    MAX(ei.pantalla)       AS pantalla,
                    MAX(ei.causa)          AS causa,
                    MAX(ei.stack)          AS stack
                FROM errores_instalaciones ei
                INNER JOIN apps_cliente ac
                    ON ei.terminal = ac.terminal AND ei.idApp = ac.idApp
                WHERE ei.idApp = ? AND ei.codigo = ?
                GROUP BY ei.huella
                ORDER BY cantidad_total DESC`,
                [idApp, codigo]
            );
            return rows;
        } finally {
            connection.release();
        }
    }
}

export const ErroresRepo = new ErroresRepository();
