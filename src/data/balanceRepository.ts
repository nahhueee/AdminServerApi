import db from '../db';

// Balance temporal: cuánto se cobra por mes, cobrado vs pendiente (ver
// handoff §1 y §6.2). Dos miradas distintas conviven a propósito:
//   - "cobrado" de un mes = lo que efectivamente entró ese mes (fecha de
//     pago real de mensualidades + fecha de pagos puntuales). Es flujo de caja.
//   - "pendiente" de un mes = mensualidades de ESE período que siguen sin
//     pagar, sin importar cuándo se consulte. Es antigüedad de deuda.
// Por eso una mensualidad de julio pagada en agosto aparece como pendiente
// en julio (mientras no se pague) y como cobrado en agosto (cuando se paga).
// No es inconsistencia: son dos ejes distintos del mismo hecho.
class BalanceRepository {

    async Resumen(desde: string, hasta: string) {
        const connection = await db.getConnection();

        try {
            const fechaDesde = `${desde}-01`;
            const fechaHastaExclusiva = sumarUnMes(hasta);

            const [pendienteRows]: any = await connection.query(
                `SELECT DATE_FORMAT(periodo, '%Y-%m') AS mes, SUM(monto) AS total
                 FROM mensualidades
                 WHERE fecha_pago IS NULL AND periodo >= ? AND periodo < ?
                 GROUP BY DATE_FORMAT(periodo, '%Y-%m')`,
                [fechaDesde, fechaHastaExclusiva]
            );

            const [cobradoMensualidadesRows]: any = await connection.query(
                `SELECT DATE_FORMAT(fecha_pago, '%Y-%m') AS mes, SUM(monto) AS total
                 FROM mensualidades
                 WHERE fecha_pago IS NOT NULL AND fecha_pago >= ? AND fecha_pago < ?
                 GROUP BY DATE_FORMAT(fecha_pago, '%Y-%m')`,
                [fechaDesde, fechaHastaExclusiva]
            );

            const [cobradoPagosRows]: any = await connection.query(
                `SELECT DATE_FORMAT(fecha, '%Y-%m') AS mes, SUM(monto) AS total
                 FROM pagos_cliente
                 WHERE fecha >= ? AND fecha < ?
                 GROUP BY DATE_FORMAT(fecha, '%Y-%m')`,
                [fechaDesde, fechaHastaExclusiva]
            );

            const pendientePorMes = new Map<string, number>();
            for (const row of pendienteRows) pendientePorMes.set(row.mes, parseFloat(row.total));

            const cobradoPorMes = new Map<string, number>();
            const acumular = (rows: any[]) => {
                for (const row of rows) {
                    cobradoPorMes.set(row.mes, (cobradoPorMes.get(row.mes) ?? 0) + parseFloat(row.total));
                }
            };
            acumular(cobradoMensualidadesRows);
            acumular(cobradoPagosRows);

            return generarMeses(desde, hasta).map(mes => {
                const cobrado = cobradoPorMes.get(mes) ?? 0;
                const pendiente = pendientePorMes.get(mes) ?? 0;
                return { mes, cobrado, pendiente, total: cobrado + pendiente };
            });

        } catch (error: any) {
            throw error;
        } finally {
            connection.release();
        }
    }
}

// Lista de meses 'YYYY-MM' entre desde y hasta, inclusive.
function generarMeses(desde: string, hasta: string): string[] {
    const meses: string[] = [];
    let [anio, mes] = desde.split('-').map(Number);
    const [anioHasta, mesHasta] = hasta.split('-').map(Number);

    while (anio < anioHasta || (anio === anioHasta && mes <= mesHasta)) {
        meses.push(`${anio}-${String(mes).padStart(2, '0')}`);
        mes++;
        if (mes > 12) { mes = 1; anio++; }
    }

    return meses;
}

// Primer día del mes siguiente a 'YYYY-MM', como 'YYYY-MM-01'. Se usa como
// límite exclusivo en los rangos de fecha (evita problemas de fin de mes).
function sumarUnMes(periodoYYYYMM: string): string {
    let [anio, mes] = periodoYYYYMM.split('-').map(Number);
    mes++;
    if (mes > 12) { mes = 1; anio++; }
    return `${anio}-${String(mes).padStart(2, '0')}-01`;
}

export const BalanceRepo = new BalanceRepository();
