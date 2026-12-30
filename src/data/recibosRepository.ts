import db from '../db';
import { Recibo } from '../models/Recibo';

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

class RecibosRepository{

    // Emite un recibo para una mensualidad o un pago puntual. Arma el
    // snapshot (cliente, concepto, monto, método) en el momento, y lo
    // persiste junto con un número correlativo. El PDF no se guarda acá:
    // se regenera desde el snapshot en /descargar (ver reciboPdfService).
    //
    // Correlativo y transacción: en un solo operador el riesgo de carrera es
    // mínimo, pero igual se resuelve con SELECT ... FOR UPDATE dentro de una
    // transacción para no depender de la suerte (ver handoff §11).
    async Emitir(tipo:'mensualidad'|'pago', refId:number): Promise<{id:number, numero:number}>{
        const connection = await db.getConnection();

        try {
            await connection.beginTransaction();

            const datos = tipo === 'mensualidad'
                ? await ObtenerDatosMensualidad(connection, refId)
                : await ObtenerDatosPago(connection, refId);

            if (!datos) {
                await connection.rollback();
                throw new Error('No se encontró ' + (tipo === 'mensualidad' ? 'la mensualidad' : 'el pago') + ' indicado.');
            }

            const [numeroRows]: any = await connection.query(
                "SELECT COALESCE(MAX(numero), 0) + 1 AS siguiente FROM recibos FOR UPDATE"
            );
            const numero = numeroRows[0].siguiente;

            const snapshot = {
                cliente: { nombre: datos.nombre, DNI: datos.DNI, email: datos.email },
                producto: datos.producto ?? null, // se resuelve por la app del cliente; ver reciboPdfService para el fallback
                concepto: datos.concepto,
                monto: datos.monto,
                metodoPago: datos.metodoPago ?? null,
                fecha: datos.fecha,
                tipo,
                refId,
                // Detalle por sucursal (solo mensualidades; ver ObtenerDetalleSucursales)
                detalle: tipo === 'mensualidad'
                    ? await ObtenerDetalleSucursales(connection, datos.idCliente, datos.monto)
                    : undefined
            };

            const consulta = `
                INSERT INTO recibos (numero, tipo, ref_id, idCliente, monto, fecha_emision, snapshot)
                VALUES (?, ?, ?, ?, ?, NOW(), ?)
            `;
            const [resultado]: any = await connection.query(consulta, [
                numero, tipo, refId, datos.idCliente, datos.monto, JSON.stringify(snapshot)
            ]);

            await connection.commit();

            return { id: resultado.insertId, numero };

        } catch (error:any) {
            await connection.rollback();
            throw error;
        } finally{
            connection.release();
        }
    }

    async ObtenerPorId(id:string): Promise<Recibo|null>{
        const connection = await db.getConnection();

        try {
            const [rows]: any = await connection.query("SELECT * FROM recibos WHERE id = ?", [id]);
            if (!rows[0]) return null;

            const row = rows[0];
            const snapshot = typeof row['snapshot'] === 'string' ? JSON.parse(row['snapshot']) : row['snapshot'];

            return new Recibo({
                id: row['id'],
                numero: row['numero'],
                tipo: row['tipo'],
                refId: row['ref_id'],
                idCliente: row['idCliente'],
                monto: parseFloat(row['monto']),
                fechaEmision: row['fecha_emision'],
                snapshot,
                rutaPdf: row['ruta_pdf']
            });

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }
}

// Producto (Easy Sales / Easy Resto) según la app de la terminal más
// reciente del cliente. Un cliente puede tener varias terminales; en el
// caso normal todas son del mismo producto. Si tuviera terminales de
// productos distintos, se toma la más reciente como criterio simple y
// determinístico (no hay caso de negocio hoy que mezcle productos).
const SUBQUERY_PRODUCTO = `(
    SELECT a.nombre FROM apps_cliente ac
    INNER JOIN aplicaciones a ON a.id = ac.idApp
    WHERE ac.DNI = c.DNI
    ORDER BY ac.id DESC LIMIT 1
) AS producto`;

// Sucursales habilitadas del comercio y su monto. Si no suman el monto de la
// mensualidad (cambió un monto, o se editó a mano) no se informa detalle: sería falso.
async function ObtenerDetalleSucursales(connection, idCliente:number, total:number): Promise<{nombre:string, monto:number}[]|undefined> {
    const [rows]: any = await connection.query(
        `SELECT COALESCE(nombre, 'Principal') AS nombre, monto_mensual
         FROM apps_cliente WHERE idCliente = ? AND habilitado = 1 ORDER BY id`,
        [idCliente]
    );
    const detalle = rows.map((r: any) => ({ nombre: r.nombre, monto: parseFloat(r.monto_mensual) }));
    const suma = detalle.reduce((s: number, d: any) => s + d.monto, 0);
    return Math.abs(suma - total) < 0.01 ? detalle : undefined;
}

async function ObtenerDatosMensualidad(connection, id:number): Promise<any>{
    const consulta = `
        SELECT m.idCliente, m.periodo, m.monto, m.metodo_pago, m.fecha_pago,
               c.nombre, c.DNI, c.email,
               ${SUBQUERY_PRODUCTO}
        FROM mensualidades m
        INNER JOIN clientes c ON m.idCliente = c.id
        WHERE m.id = ?
    `;
    const [rows]: any = await connection.query(consulta, [id]);
    if (!rows[0]) return null;

    const row = rows[0];
    const periodo: Date = row['periodo'];
    const concepto = `Mensualidad ${MESES[periodo.getMonth()]} ${periodo.getFullYear()}`;

    return {
        idCliente: row['idCliente'],
        nombre: row['nombre'],
        DNI: row['DNI'],
        email: row['email'],
        producto: row['producto'],
        concepto,
        monto: parseFloat(row['monto']),
        metodoPago: row['metodo_pago'],
        fecha: row['fecha_pago']
    };
}

async function ObtenerDatosPago(connection, id:number): Promise<any>{
    const consulta = `
        SELECT p.idCliente, p.monto, p.fecha, p.metodo_pago, p.obs,
               c.nombre, c.DNI, c.email,
               ${SUBQUERY_PRODUCTO}
        FROM pagos_cliente p
        INNER JOIN clientes c ON p.idCliente = c.id
        WHERE p.id = ?
    `;
    const [rows]: any = await connection.query(consulta, [id]);
    if (!rows[0]) return null;

    const row = rows[0];

    return {
        idCliente: row['idCliente'],
        nombre: row['nombre'],
        DNI: row['DNI'],
        email: row['email'],
        producto: row['producto'],
        concepto: row['obs'] || 'Pago',
        monto: parseFloat(row['monto']),
        metodoPago: row['metodo_pago'],
        fecha: row['fecha']
    };
}

export const RecibosRepo = new RecibosRepository();
