import db from '../db';
import { randomUUID } from 'crypto';
import { PuestoFlota } from '../models/Puesto';
import { ErrorNegocio } from '../utils/errorNegocio';

// Una terminal sin nombre se muestra como "Principal" (handoff multisucursal §3).
const NOMBRE_SIN_ASIGNAR = 'Principal';

// Backups (alias b) de la terminal ac. Los que no tienen terminal son de instalaciones
// viejas y se le atribuyen solo a la primera terminal del comercio.
const BACKUPS_DE_LA_TERMINAL = `b.idApp = ac.idApp AND (b.terminal = ac.terminal
    OR (b.terminal IS NULL AND b.DNI = ac.DNI
        AND ac.id = (SELECT MIN(p.id) FROM apps_cliente p WHERE p.DNI = ac.DNI AND p.idApp = ac.idApp)))`;

class AppsClienteRepository{

    async ObtenerAppClienteMac(data:any){
        const connection = await db.getConnection();
        
        try {
            let consulta = "SELECT ac.terminal, ac.habilitado, ac.mac, c.DNI, c.nombre FROM apps_cliente ac " +
                           "INNER JOIN clientes c on ac.DNI = c.DNI " +
                           "WHERE ac.DNI = ? && ac.idApp = ? ";

            const rows = await connection.query(consulta, [data.dni, data.idApp]);
            if(rows[0][0]){
                if(rows[0][0].mac == data.mac) //Existe la terminal y se está conectando de la maquina correcta
                    return rows[0][0]
                else
                    return {terminal:0, mac:""} //Existe la terminal pero no es correcta la mac
            }

            return null; //No existe terminal, se procede a generar una 

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async ObtenerAppCliente(data:any){
        const connection = await db.getConnection();
        
        try {
            let consulta = "SELECT ac.id, ac.terminal, ac.habilitado, c.DNI, c.nombre cliente FROM apps_cliente ac " +
                           "INNER JOIN clientes c on ac.DNI = c.DNI " +
                           "WHERE ac.DNI = ? && ac.idApp = ? " +
                           "ORDER BY ac.id";

            const rows = await connection.query(consulta, [data.dni, data.idApp]);
            if(rows[0][0]){
               return rows[0][0]
            }

            return null; //No existe terminal, se procede a generar una 

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async EstaHabilitado(data:any){
        const connection = await db.getConnection();
        try {
            let consulta = "SELECT habilitado FROM apps_cliente " +
                           "WHERE DNI = ? && idApp = ? && mac = ? ";

            const rows = await connection.query(consulta, [data.dni, data.idApp, data.mac]);
            if(rows[0][0]){
                if(rows[0][0].habilitado==1)
                    return true;
            }

            return false;

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async TerminalHabilitada(data:any){
        const connection = await db.getConnection();
        try {
            let consulta = "SELECT habilitado FROM apps_cliente " +
                           "WHERE terminal = ? && idApp = ? ";

            const rows = await connection.query(consulta, [data.terminal, data.idApp]);
            if(rows[0][0]){
                if(rows[0][0].habilitado==1)
                    return true;
            }

            return false;

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async TerminalPausada(data: any): Promise<boolean> {
        const connection = await db.getConnection();
        try {
            const [rows]: any = await connection.query(
                'SELECT pausado FROM apps_cliente WHERE terminal = ? AND idApp = ?',
                [data.terminal, data.idApp]
            );
            return rows[0]?.pausado === 1;
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    async PausarTerminal(terminal: string, idApp: string): Promise<string> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                'UPDATE apps_cliente SET pausado = 1 WHERE terminal = ? AND idApp = ?',
                [terminal, idApp]
            );
            return 'OK';
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    async DespausarTerminal(terminal: string, idApp: string): Promise<string> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                'UPDATE apps_cliente SET pausado = 0 WHERE terminal = ? AND idApp = ?',
                [terminal, idApp]
            );
            return 'OK';
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    // Da de alta la terminal como canary, o la reactiva si ya estuvo antes
    // (UNIQUE KEY uq_terminal_app permite resolver alta y reactivación con la misma query).
    async MarcarCanary(terminal: string, idApp: string): Promise<string> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                'INSERT INTO canary_terminals (terminal, idApp, activo) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE activo = 1',
                [terminal, idApp]
            );
            return 'OK';
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    async DesmarcarCanary(terminal: string, idApp: string): Promise<string> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                'UPDATE canary_terminals SET activo = 0 WHERE terminal = ? AND idApp = ?',
                [terminal, idApp]
            );
            return 'OK';
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    async GenerarAppCliente(data:any): Promise<any>{
        const connection = await db.getConnection();
        try {
            let existeAppCliente = await ValidarExistencia(connection, data);
            if(!existeAppCliente){//Verificamos si ya existe una app para este cliente
                const terminal = randomUUID();
                const [cli]: any = await connection.query("SELECT id FROM clientes WHERE DNI = ? LIMIT 1", [data.dni]);
                const idCliente = cli[0]?.id ?? null;
                const consulta = "INSERT INTO apps_cliente(idCliente, DNI, idApp, terminal, habilitado) VALUES (?,?,?,?,?)";
                const parametros = [idCliente, data.dni, data.idApp, terminal, 1];
                
                //Insertamos la app 
                await connection.query(consulta, parametros);
    
                //Obtenemos la app insertada para devolverla
                return await this.ObtenerAppCliente(data)
            }

            return null;

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    //#region Multisucursal
    async ObtenerTerminales(dni: string, idApp: string): Promise<any[]> {
        const [rows]: any = await db.query(
            `SELECT terminal, nombre, habilitado, ultimo_heartbeat,
                    (ultimo_heartbeat >= NOW() - INTERVAL 24 HOUR) AS viva
             FROM apps_cliente
             WHERE DNI = ? AND idApp = ?
             ORDER BY id`,
            [dni, idApp]
        );
        return rows.map((r: any) => ({
            terminal: r.terminal,
            nombre: r.nombre,
            habilitado: r.habilitado,
            ultimoHeartbeat: r.ultimo_heartbeat,
            vivaEnOtraPc: r.viva === 1
        }));
    }

    // Alta de una sucursal aunque el comercio ya tenga otras. La primera nace
    // habilitada; las siguientes, deshabilitadas y pendientes de habilitar.
    async GenerarSucursal(data: any): Promise<any> {
        const nombre = ValidarNombre(data.nombre);
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            // El lock sobre el comercio serializa dos altas simultáneas.
            const [clientes]: any = await connection.query(
                'SELECT id, DNI, nombre FROM clientes WHERE DNI = ? LIMIT 1 FOR UPDATE', [data.dni]
            );
            const cliente = clientes[0];
            if (!cliente) throw new ErrorNegocio(400, 'CLIENTE_NO_ENCONTRADO', 'No existe un cliente con ese DNI.');

            const [terminales]: any = await connection.query(
                'SELECT nombre FROM apps_cliente WHERE DNI = ? AND idApp = ?', [data.dni, data.idApp]
            );
            await VerificarNombreLibre(connection, nombre, data.dni, data.idApp);

            const primera = terminales.length === 0;
            const terminal = randomUUID();
            const [resultado]: any = await connection.query(
                `INSERT INTO apps_cliente(idCliente, DNI, idApp, terminal, nombre, habilitado, pendiente)
                 VALUES (?,?,?,?,?,?,?)`,
                [cliente.id, data.dni, data.idApp, terminal, nombre, primera ? 1 : 0, primera ? 0 : 1]
            );

            await connection.commit();
            return {
                id: resultado.insertId, terminal, nombre, habilitado: primera ? 1 : 0,
                DNI: cliente.DNI, cliente: cliente.nombre
            };

        } catch (error: any) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    // Cambia una sola terminal (a diferencia de ActualizarEstadoTerminal, que va por DNI).
    async ActualizarTerminal(data: any): Promise<string> {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            const [rows]: any = await connection.query(
                'SELECT id, DNI FROM apps_cliente WHERE terminal = ? AND idApp = ? FOR UPDATE',
                [data.terminal, data.idApp]
            );
            const actual = rows[0];
            if (!actual) throw new ErrorNegocio(404, 'TERMINAL_NO_ENCONTRADA', 'No existe la terminal.');

            // null = no cambia esa columna
            let nombre: string | null = null;
            if (data.nombre !== undefined) {
                nombre = ValidarNombre(data.nombre);
                await VerificarNombreLibre(connection, nombre, actual.DNI, data.idApp, actual.id);
            }
            const habilitado = data.habilitado === undefined ? null : (data.habilitado ? 1 : 0);
            const monto = data.montoMensual ?? null;
            if (monto !== null && (typeof monto !== 'number' || !Number.isFinite(monto) || monto < 0))
                throw new ErrorNegocio(400, 'MONTO_INVALIDO', 'El monto mensual no es válido.');

            await connection.query(
                `UPDATE apps_cliente
                 SET nombre        = COALESCE(?, nombre),
                     habilitado    = COALESCE(?, habilitado),
                     pendiente     = IF(? = 1, 0, pendiente),
                     monto_mensual = COALESCE(?, monto_mensual)
                 WHERE id = ?`,
                [nombre, habilitado, habilitado, monto, actual.id]
            );

            await connection.commit();
            return 'OK';

        } catch (error: any) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    async ContarPendientes(): Promise<{ total: number }> {
        const [rows]: any = await db.query(
            'SELECT COUNT(*) AS total FROM apps_cliente WHERE pendiente = 1 AND habilitado = 0'
        );
        return { total: rows[0].total };
    }
    //#endregion

    //Quitar luego
    async InformarActualizacion(DNI:string, idApp:string, version:string): Promise<any>{
        const connection = await db.getConnection();
        
        try {
            const consulta = "UPDATE apps_cliente SET " + 
                             "version = ?, " +
                             "actualizacion = NOW() " +
                             "WHERE DNI = ? && idApp = ? ";

            const parametros = [version, DNI, idApp];
            
            await connection.query(consulta, parametros);

            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }
    async InformarVersionBackend(terminal:string, version:string): Promise<any>{
        const connection = await db.getConnection();
        
        try {
            const consulta = "UPDATE apps_cliente SET " + 
                             "version_back = ?, " +
                             "fecha_back = NOW() " +
                             "WHERE terminal = ? ";

            const parametros = [version, terminal];
            
            await connection.query(consulta, parametros);

            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }
    async InformarVersionFrontend(terminal:string, version:string): Promise<any>{
        const connection = await db.getConnection();
        
        try {
            const consulta = "UPDATE apps_cliente SET " + 
                             "version_front = ?, " +
                             "fecha_front = NOW() " +
                             "WHERE terminal = ? ";

            const parametros = [version, terminal];
            
            await connection.query(consulta, parametros);

            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async ActualizarEstadoTerminal(data:any){
        const connection = await db.getConnection();
        try {
            let consulta = "UPDATE apps_cliente SET " + 
                           "habilitado = ? " +
                           "WHERE DNI = ? && idApp = ?";

            await connection.query(consulta, [data.habilitado ? 1 : 0, data.DNI, data.idApp]);
            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async EliminarTerminal(idTerminal:string){
        const connection = await db.getConnection();
        try {
            let consulta = "DELETE FROM apps_cliente " +
                           "WHERE id = ?";

            await connection.query(consulta, [idTerminal]);
            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async OrdenarRollback(terminal: string, idApp: string, versionOrigen: string): Promise<void> {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            // Cancela órdenes previas pendientes antes de insertar la nueva.
            await connection.query(
                `UPDATE ordenes_rollback SET estado = 'cancelada'
                 WHERE terminal = ? AND idApp = ? AND estado = 'pendiente'`,
                [terminal, idApp]
            );
            await connection.query(
                `INSERT INTO ordenes_rollback (terminal, idApp, version_origen)
                 VALUES (?, ?, ?)`,
                [terminal, idApp, versionOrigen]
            );
            // Pausa la terminal: AdminServer no le ofrecerá updates hasta que se despausa.
            await connection.query(
                `UPDATE apps_cliente SET pausado = 1 WHERE terminal = ? AND idApp = ?`,
                [terminal, idApp]
            );
            await connection.commit();
        } catch (error: any) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    async CancelarRollback(terminal: string, idApp: string): Promise<void> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                `UPDATE ordenes_rollback SET estado = 'cancelada'
                 WHERE terminal = ? AND idApp = ? AND estado = 'pendiente'`,
                [terminal, idApp]
            );
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    // Rollback de FRONTEND. La terminal recibe la orden en la respuesta del
    // próximo heartbeat (rollbackFront) y descarga el ZIP del installer.
    async OrdenarRollbackFront(terminal: string, idApp: string, versionDestino: string, zipUrl: string): Promise<void> {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            // Cancela órdenes previas pendientes antes de insertar la nueva.
            await connection.query(
                `UPDATE ordenes_rollback_front SET estado = 'cancelada'
                 WHERE terminal = ? AND idApp = ? AND estado = 'pendiente'`,
                [terminal, idApp]
            );
            await connection.query(
                `INSERT INTO ordenes_rollback_front (terminal, idApp, version_destino, zip_url)
                 VALUES (?, ?, ?, ?)`,
                [terminal, idApp, versionDestino, zipUrl]
            );
            // Pausa la terminal: AdminServer no le ofrecerá updates hasta que se despausa.
            await connection.query(
                `UPDATE apps_cliente SET pausado = 1 WHERE terminal = ? AND idApp = ?`,
                [terminal, idApp]
            );
            await connection.commit();
        } catch (error: any) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    async CancelarRollbackFront(terminal: string, idApp: string): Promise<void> {
        const connection = await db.getConnection();
        try {
            await connection.query(
                `UPDATE ordenes_rollback_front SET estado = 'cancelada'
                 WHERE terminal = ? AND idApp = ? AND estado = 'pendiente'`,
                [terminal, idApp]
            );
        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }

    // Puestos (PCs) de una terminal, el mas recientemente visto primero.
    async ObtenerPuestos(terminal: string, idApp: string): Promise<PuestoFlota[]> {
        const connection = await db.getConnection();
        try {
            const [rows]: any = await connection.query(
                `SELECT puestoId, nombre, hostname, so, version_front, es_servidor, ultimo_visto,
                        (ultimo_visto >= NOW() - INTERVAL 24 HOUR) AS activo
                 FROM puestos
                 WHERE terminal = ? AND idApp = ?
                 ORDER BY ultimo_visto DESC`,
                [terminal, idApp]
            );
            return rows.map((r: any) => ({
                puestoId:     r.puestoId,
                nombre:       r.nombre,
                hostname:     r.hostname,
                so:           r.so,
                versionFront: r.version_front,
                esServidor:   !!r.es_servidor,
                ultimoVisto:  r.ultimo_visto,
                activo:       !!r.activo,
            }));
        } finally {
            connection.release();
        }
    }

    async ObtenerFlota(idApp: string) {
        const connection = await db.getConnection();
        try {
            const sql = `
                SELECT
                    ac.terminal,
                    ac.nombre,
                    ac.habilitado,
                    ac.pausado,
                    ac.ultimo_heartbeat,
                    c.nombre            AS cliente,
                    c.DNI,
                    h.version_back,
                    COALESCE(h.version_front, ac.version_front) AS version_front,
                    h.db_status,
                    h.tiempo_activo,
                    h.errores_recientes,
                    h.terminales_lan_activas,
                    (SELECT COUNT(*) FROM puestos p
                      WHERE p.terminal = ac.terminal AND p.idApp = ac.idApp) AS puestos_total,
                    (SELECT COUNT(*) FROM puestos p
                      WHERE p.terminal = ac.terminal AND p.idApp = ac.idApp
                        AND p.ultimo_visto >= NOW() - INTERVAL 24 HOUR) AS puestos_activos,
                    h.ultimo_backup_fecha,
                    h.ultimo_backup_ok,
                    h.confirmacion_front_pendiente,
                    COALESCE(e.total_errores, 0) AS total_errores,
                    evb.tipo         AS evento_back_tipo,
                    evb.version      AS evento_back_version,
                    evb.fecha        AS evento_back_fecha,
                    evf.tipo         AS evento_front_tipo,
                    evf.maquina      AS evento_front_maquina,
                    evf.version      AS evento_front_version,
                    evf.error        AS evento_front_error,
                    evf.fecha        AS evento_front_fecha,
                    (ct.terminal IS NOT NULL) AS es_canary,
                    (SELECT COUNT(*) FROM backups_registro b WHERE ${BACKUPS_DE_LA_TERMINAL}) AS total_backups,
                    (SELECT MAX(b.fecha) FROM backups_registro b WHERE ${BACKUPS_DE_LA_TERMINAL}) AS ultimo_backup,
                    br_lat.validacion_estado  AS backup_validacion_estado,
                    br_lat.validacion_detalle AS backup_validacion_detalle
                FROM apps_cliente ac
                INNER JOIN clientes c ON ac.DNI = c.DNI
                LEFT JOIN heartbeats h
                    ON  h.terminal = ac.terminal
                    AND h.idApp    = ac.idApp
                    AND h.id = (
                        SELECT MAX(id) FROM heartbeats
                        WHERE terminal = ac.terminal AND idApp = ac.idApp
                    )
                LEFT JOIN (
                    SELECT terminal, idApp, COUNT(*) AS total_errores
                    FROM errores_instalaciones
                    WHERE idApp = ?
                    GROUP BY terminal, idApp
                ) e ON e.terminal = ac.terminal AND e.idApp = ac.idApp
                LEFT JOIN eventos_actualizacion evb
                    ON evb.terminal = ac.terminal
                    AND evb.idApp   = ac.idApp
                    AND evb.id = (
                        SELECT MAX(id) FROM eventos_actualizacion
                        WHERE terminal = ac.terminal AND idApp = ac.idApp
                          AND tipo NOT LIKE 'front\\_%'
                    )
                LEFT JOIN eventos_actualizacion evf
                    ON evf.terminal = ac.terminal
                    AND evf.idApp   = ac.idApp
                    AND evf.id = (
                        SELECT MAX(id) FROM eventos_actualizacion
                        WHERE terminal = ac.terminal AND idApp = ac.idApp
                          AND tipo LIKE 'front\\_%'
                    )
                LEFT JOIN canary_terminals ct
                    ON  ct.terminal = ac.terminal
                    AND ct.idApp    = ac.idApp
                    AND ct.activo   = 1
                LEFT JOIN backups_registro br_lat
                    ON br_lat.id = (SELECT MAX(b.id) FROM backups_registro b WHERE ${BACKUPS_DE_LA_TERMINAL})
                WHERE ac.idApp = ?
                ORDER BY c.nombre ASC
            `;

            const [rows] = await connection.query(sql, [idApp, idApp]);
            return rows;

        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }
}

async function ValidarExistencia(connection, data:any):Promise<boolean>{
    try {
        let consulta = "SELECT terminal FROM apps_cliente " +
                       "WHERE idApp = ? AND DNI = ? ";
        const rows = await connection.query(consulta,[data.idApp, data.dni,  data.mac]);
        if(rows[0].length > 0) return true;

        return false;
    } catch (error) {
        throw error; 
    }
}

function ValidarNombre(valor: any): string {
    const nombre = typeof valor === 'string' ? valor.trim() : '';
    if (nombre.length < 1 || nombre.length > 60)
        throw new ErrorNegocio(400, 'NOMBRE_INVALIDO', 'El nombre de la sucursal debe tener entre 1 y 60 caracteres.');
    return nombre;
}

// El nombre no se repite dentro del mismo comercio y app. La terminal sin nombre ocupa "Principal".
async function VerificarNombreLibre(connection: any, nombre: string, dni: any, idApp: any, idPropio: number = 0) {
    const [rows]: any = await connection.query(
        `SELECT id FROM apps_cliente
         WHERE DNI = ? AND idApp = ? AND id <> ? AND COALESCE(nombre, ?) = ? LIMIT 1`,
        [dni, idApp, idPropio, NOMBRE_SIN_ASIGNAR, nombre]
    );
    if (rows.length > 0)
        throw new ErrorNegocio(400, 'NOMBRE_DUPLICADO', 'Ya existe una sucursal con ese nombre.');
}

export const AppsClienteRepo = new AppsClienteRepository();





