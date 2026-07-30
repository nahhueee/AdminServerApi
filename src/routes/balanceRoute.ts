import {BalanceRepo} from '../data/balanceRepository';
import {Router, Request, Response} from 'express';
import logger from '../log/logger';
const router : Router  = Router();

// GET /resumen?desde=YYYY-MM&hasta=YYYY-MM
// Default: últimos 6 meses (incluyendo el actual) si no se pasan parámetros.
router.get('/resumen', async (req:Request, res:Response) => {
    try{
        const { desde, hasta } = ObtenerRangoConDefaults(req.query.desde as string, req.query.hasta as string);

        res.json(await BalanceRepo.Resumen(desde, hasta));

    } catch(error:any){
        let msg = "Error al obtener el resumen de balance.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});

function ObtenerRangoConDefaults(desde?: string, hasta?: string): { desde: string, hasta: string } {
    const hoy = new Date();
    const defaultHasta = formatearYYYYMM(hoy);
    const haceCincoMeses = new Date(hoy.getFullYear(), hoy.getMonth() - 5, 1);
    const defaultDesde = formatearYYYYMM(haceCincoMeses);

    return {
        desde: desde || defaultDesde,
        hasta: hasta || defaultHasta
    };
}

function formatearYYYYMM(fecha: Date): string {
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
}

// Export the router
export default router;
