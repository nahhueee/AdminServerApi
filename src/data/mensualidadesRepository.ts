import db from '../db';
import { Mensualidad } from '../models/Mensualidad';
import { calcularEstado, DIA_VENCIMIENTO } from '../conf/mensualidades.const';
import { soloFecha } from '../utils/fechas';

class MensualidadesRepository{

    // Estado calculado en TS (no en SQL): dado el volumen chico (~100
    // clientes x mensualidades), es más legible que duplicar la lógica de
    // fechas en la query. Ver handoff §6.4.
    async Obtener(filtros:any){
        const connection = await db.getConnection();

        try {
            const query = ObtenerQuery(filtros);
            const [rows]: any = await connection.query(query);

            let mensualidades:Mensualidad[] = [];

            if (Array.isArray(rows)) {
                for (let i = 0; i < rows.length; i++) {
                    const row = rows[i];

                    let mensualidad:Mensualidad = new Mensualidad();
                    mensualidad.id = row['id'];
                    mensualidad.idCliente = row['idCliente'];
                    mensualidad.periodo = row['periodo'];
                    mensualidad.monto = parseFloat(row['monto']);
                    mensualidad.fechaVencimiento = row['fecha_vencimiento'];
                    mensualidad.fechaPago = row['fecha_pago'];
                    mensualidad.metodoPago = row['metodo_pago'];
                    mensualidad.obs = row['obs'];
                    mensualidad.fechaGeneracion = row['fecha_generacion'];
                    mensualidad.estado = calcularEstado(mensualidad.fechaVencimiento!, mensualidad.fechaPago);

                    mensualidades.push(mensualidad);
                }
            }

            // Filtro por estado: se aplica después de calcularlo, porque no
            // vive en la DB.
            if (filtros.estado != null && filtros.estado != '')
                mensualidades = mensualidades.filter(m => m.estado === filtros.estado);

            const total = mensualidades.length;

            // Paginado en memoria (mismo motivo: estado no persistido).
            if (filtros.tamanioPagina != null) {
                const desde = (filtros.pagina - 1) * filtros.tamanioPagina;
                mensualidades = mensualidades.slice(desde, desde + filtros.tamanioPagina);
            }

            return {total, registros:mensualidades};

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    //#region ABM
    async Pagar(id:string, data:any): Promise<string>{
        const connection = await db.getConnection();

        try {
            const consulta = "UPDATE mensualidades SET fecha_pago = ?, metodo_pago = ?, obs = ? WHERE id = ?";
            const parametros = [soloFecha(data.fecha_pago), data.metodo_pago, data.obs, id];

            await connection.query(consulta, parametros);
            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    // Ajuste manual de una mensualidad puntual (monto/vencimiento). No
    // reabre una mensualidad ya pagada por este medio; para eso existe /pagar.
    async Modificar(data:any): Promise<string>{
        const connection = await db.getConnection();

        try {
            const consulta = "UPDATE mensualidades SET monto = ?, fecha_vencimiento = ?, obs = ? WHERE id = ?";
            const parametros = [data.monto, soloFecha(data.fecha_vencimiento), data.obs, data.id];

            await connection.query(consulta, parametros);
            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async Eliminar(id:string): Promise<string>{
        const connection = await db.getConnection();

        try {
            await connection.query("DELETE FROM mensualidades WHERE id = ?", [id]);
            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }
    //#endregion

    //#region Generación
    // Genera la mensualidad del mes en curso para todos los clientes activos:
    // una por comercio, con la suma de sus terminales habilitadas (si es > 0). Idempotente por UNIQUE(idCliente, periodo):
    // INSERT IGNORE no duplica si ya corrió antes en el mes.
    async generarMesActual(): Promise<void>{
        const connection = await db.getConnection();

        try {
            const consulta = `
                INSERT IGNORE INTO mensualidades (idCliente, periodo, monto, fecha_vencimiento, fecha_generacion)
                SELECT
                    c.id,
                    DATE_FORMAT(CURDATE(), '%Y-%m-01') AS periodo,
                    SUM(ac.monto_mensual),
                    DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL (? - 1) DAY) AS fecha_vencimiento,
                    NOW()
                FROM clientes c
                INNER JOIN apps_cliente ac ON ac.idCliente = c.id AND ac.habilitado = 1
                WHERE c.fechaBaja IS NULL
                GROUP BY c.id
                HAVING SUM(ac.monto_mensual) > 0
            `;

            await connection.query(consulta, [DIA_VENCIMIENTO]);

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    // Genera la mensualidad del mes en curso para un único cliente. Se usa
    // en el alta a mitad de mes (ver §9) para que el cliente nuevo no espere
    // al próximo corrido del cron.
    async generarParaCliente(idCliente:number): Promise<void>{
        const connection = await db.getConnection();

        try {
            const consulta = `
                INSERT IGNORE INTO mensualidades (idCliente, periodo, monto, fecha_vencimiento, fecha_generacion)
                SELECT
                    c.id,
                    DATE_FORMAT(CURDATE(), '%Y-%m-01') AS periodo,
                    SUM(ac.monto_mensual),
                    DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL (? - 1) DAY) AS fecha_vencimiento,
                    NOW()
                FROM clientes c
                INNER JOIN apps_cliente ac ON ac.idCliente = c.id AND ac.habilitado = 1
                WHERE c.id = ?
                  AND c.fechaBaja IS NULL
                GROUP BY c.id
                HAVING SUM(ac.monto_mensual) > 0
            `;

            await connection.query(consulta, [DIA_VENCIMIENTO, idCliente]);

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }
    //#endregion
}

function ObtenerQuery(filtros:any):string{
    let filtro:string = "";

    // #region FILTROS
    if (filtros.idCliente != null && filtros.idCliente != 0)
        filtro += " WHERE m.idCliente = " + filtros.idCliente;
    if (filtros.periodo != null && filtros.periodo != "")
        filtro += (filtro == "" ? " WHERE " : " AND ") + "m.periodo = '" + filtros.periodo + "'";
    // #endregion

    return " SELECT m.* " +
        " FROM mensualidades m " +
        filtro +
        " ORDER BY m.periodo DESC, m.id DESC";
}

export const MensualidadesRepo = new MensualidadesRepository();
