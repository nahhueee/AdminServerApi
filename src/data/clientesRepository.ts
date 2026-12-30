import db from '../db';
import { App } from '../models/App';
import { Appcliente } from '../models/AppCliente';
import { Cliente } from '../models/Cliente';
import { calcularEstado, EstadoCuenta } from '../conf/mensualidades.const';

class ClientesRepository{

     async Obtener(filtros:any){
        const connection = await db.getConnection();
        
        try {
             //Obtengo la query segun los filtros
            let queryRegistros = await ObtenerQuery(filtros,false);
            let queryTotal = await ObtenerQuery(filtros,true);

            //Obtengo la lista de registros y el total
            const [rows] = await connection.query(queryRegistros);
            const resultado = await connection.query(queryTotal);

            const clientes:Cliente[] = [];
            if (Array.isArray(rows)) {
                // Un solo query para el estado de cuenta de toda la página,
                // en vez de uno por cliente. Ver handoff §6.5.
                const estadoCuentaMap = await ObtenerEstadoCuentaMap(connection);

                for (let i = 0; i < rows.length; i++) {
                    const row = rows[i];

                    let cliente:Cliente = new Cliente();
                    cliente.id = row['id'];
                    cliente.nombre = row['nombre'];
                    cliente.DNI = row['DNI'];
                    cliente.email = row['email'];
                    cliente.descripcion = row['descripcion'];
                    cliente.montoMensual = row['monto_mensual'] != null ? parseFloat(row['monto_mensual']) : undefined;
                    cliente.fechaAlta = row['fechaAlta'];
                    cliente.estadoCuenta = estadoCuentaMap.get(cliente.id!) ?? 'AL_DIA';
                    cliente.apps = await ObtenerApps(connection, cliente.DNI!);
                    clientes.push(cliente)
                }
            }

            return {total:resultado[0][0].total, registros:clientes};

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async ObtenerCliente(DNI:string){
        const connection = await db.getConnection();
        
        try {
            let consulta = "SELECT * FROM clientes " +
                           "WHERE dni = ? ";

            const rows = await connection.query(consulta, [DNI]);

            if(rows[0][0] == undefined) return null;

            const row = rows[0][0];
            let cliente:Cliente = new Cliente({
                id: row['id'],
                nombre: row['nombre'],
                DNI: row['DNI'],
                email: row['email'],
                descripcion: row['descripcion'],
                montoMensual: row['monto_mensual'] != null ? parseFloat(row['monto_mensual']) : undefined,
                fechaAlta: row['fechaAlta']
            });

            cliente.apps = await ObtenerApps(connection, DNI);
            
            return cliente;

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    //#region ABM
    async Agregar(data:any): Promise<string>{
        const connection = await db.getConnection();
        
        try {
            let existe = await ValidarExistencia(connection, data, false);
            if(existe)//Verificamos si ya existe un cliente con el mismo DNI 
                return "Ya existe un cliente con el mismo DNI.";
            
            const consulta = "INSERT INTO clientes(DNI, nombre, email, descripcion, monto_mensual, fechaAlta) VALUES (?,?,?,?,?,NOW())";
            const parametros = [data.DNI, data.nombre.toUpperCase(), data.email, data.descripcion, data.montoMensual ?? 0];
            
            await connection.query(consulta, parametros);
            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }

    async Modificar(data:any): Promise<string>{
        const connection = await db.getConnection();
        
        try {
            let existe = await ValidarExistencia(connection, data, true);
            if(existe)//Verificamos si ya existe un cliente con el mismo DNI 
                return "Ya existe un cliente con el mismo DNI.";
            
            const consulta = `UPDATE clientes
                            SET DNI = ?, nombre = ?, email = ?, descripcion = ?, monto_mensual = ?
                            WHERE id = ? `;

            const parametros = [data.DNI, data.nombre.toUpperCase(), data.email, data.descripcion, data.montoMensual ?? 0, data.id];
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
            await connection.query("UPDATE clientes SET fechaBaja = NOW() WHERE id = ?", [id]);
            return "OK";

        } catch (error:any) {
            throw error;
        } finally{
            connection.release();
        }
    }
    //#endregion
}

async function ObtenerQuery(filtros:any,esTotal:boolean):Promise<string>{
    try {
        //#region VARIABLES
        let query:string;
        let filtro:string = "";
        let paginado:string = "";
    
        let count:string = "";
        let endCount:string = "";
        //#endregion

        // #region FILTROS
        if (filtros.busqueda != null && filtros.busqueda != "") 
            filtro += " WHERE c.nombre LIKE '%"+ filtros.busqueda + "%' ";
        if (filtros.idCliente != null && filtros.idCliente != 0) 
            filtro += " WHERE c.id = "+ filtros.idCliente;
        // #endregion

        if (esTotal)
        {//Si esTotal agregamos para obtener un total de la consulta
            count = "SELECT COUNT(*) AS total FROM ( ";
            endCount = " ) as subquery";
        }
        else
        {//De lo contrario paginamos
            if (filtros.tamanioPagina != null)
                paginado = " LIMIT " + filtros.tamanioPagina + " OFFSET " + ((filtros.pagina - 1) * filtros.tamanioPagina);
        }
            
        //Arma la Query con el paginado y los filtros correspondientes
        query = count +
            " SELECT c.* " +
            " FROM clientes c" +
            filtro +
            " ORDER BY c.id DESC" +
            paginado +
            endCount;

        return query;
            
    } catch (error) {
        throw error; 
    }
}

async function ObtenerApps(connection, DNI:string){
    try {
        const consulta = "SELECT ac.*, ac.id idTerminal, a.nombre nombreApp, a.version versionApp, a.id idApp FROM apps_cliente ac " +
                         "INNER JOIN aplicaciones a on ac.idApp = a.id " +
                         "WHERE ac.DNI = ?" ;

        const [rows] = await connection.query(consulta, [DNI]);
        const apps:Appcliente[] = [];

        if (Array.isArray(rows)) {
            for (let i = 0; i < rows.length; i++) { 
                const row = rows[i];
                
                let aplicacion:Appcliente = new Appcliente();
                aplicacion.id = row['idTerminal'];
                aplicacion.terminal = row['terminal'];
                aplicacion.mac = row['mac'];
                aplicacion.version = row['version'];
                aplicacion.actualizacion = row['actualizacion'];
                aplicacion.habilitado = row['habilitado'] == 1 ? true : false;
                aplicacion.nombre = row['nombre'];
                aplicacion.montoMensual = parseFloat(row['monto_mensual']);
                aplicacion.pendiente = row['pendiente'] == 1 && row['habilitado'] != 1;
               
                aplicacion.app = new App({
                    id: row['idApp'],
                    nombre: row['nombreApp'],
                    version: await ObtenerUltimaVersion(connection, row['idApp'])
                });


                apps.push(aplicacion)
              }
        }

        return apps;

    } catch (error) {
        throw error; 
    }
}

async function ObtenerUltimaVersion(connection, idApp) {
    try {
        let consulta = "SELECT version FROM actualizaciones WHERE idApp = ? ORDER BY fecha_publicacion DESC, id DESC LIMIT 1";
        const rows = await connection.query(consulta, [idApp]);
        if(rows[0] && rows[0].length > 0){
            return rows[0][0].version;
        }else{
            return "1.0.0";
        }
    }catch(error){
        throw error;
    }
}

// Estado de cuenta = peor estado entre las mensualidades no pagadas del
// cliente (ver §4 del handoff). Como el estado empeora monotónicamente con
// los días de atraso, alcanza con la mensualidad impaga más antigua
// (MIN fecha_vencimiento) por cliente para saber su peor estado — no hace
// falta traer todas las mensualidades ni una query por cliente.
async function ObtenerEstadoCuentaMap(connection): Promise<Map<number, EstadoCuenta>> {
    try {
        const consulta = `
            SELECT idCliente, MIN(fecha_vencimiento) AS fecha_vencimiento_min
            FROM mensualidades
            WHERE fecha_pago IS NULL
            GROUP BY idCliente
        `;

        const [rows]: any = await connection.query(consulta);
        const mapa = new Map<number, EstadoCuenta>();

        if (Array.isArray(rows)) {
            for (const row of rows) {
                mapa.set(row['idCliente'], calcularEstado(row['fecha_vencimiento_min'], null));
            }
        }

        return mapa;
    } catch (error) {
        throw error;
    }
}

async function ValidarExistencia(connection, data:any, modificando:boolean):Promise<boolean>{
    try {
        let consulta = " SELECT id FROM clientes WHERE DNI = ? ";
        if(modificando) consulta += " AND id <> ? ";

        const parametros = [data.DNI, data.id];

        const rows = await connection.query(consulta,parametros);
        if(rows[0].length > 0) return true;

        return false;
    } catch (error) {
        throw error; 
    }
}

export const ClienteRepo = new ClientesRepository();


