import {MensualidadesRepo} from '../data/mensualidadesRepository';
import {Router, Request, Response} from 'express';
import logger from '../log/logger';
const router : Router  = Router();

//#region OBTENER
router.post('/obtener', async (req:Request, res:Response) => {
    try{
        res.json(await MensualidadesRepo.Obtener(req.body));

    } catch(error:any){
        let msg = "Error al obtener el listado de mensualidades.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});
//#endregion

//#region GENERACIÓN
// Genera manualmente las mensualidades del mes en curso. Idempotente:
// respaldo del cron por si el proceso estuvo caído el día 1.
router.post('/generar', async (req:Request, res:Response) => {
    try{
        await MensualidadesRepo.generarMesActual();
        res.json("OK");

    } catch(error:any){
        let msg = "Error al generar las mensualidades del mes.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});
//#endregion

//#region ABM
router.post('/pagar/:id', async (req:Request, res:Response) => {
    try{
        res.json(await MensualidadesRepo.Pagar(req.params.id, req.body));

    } catch(error:any){
        let msg = "Error al registrar el pago de la mensualidad.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});

router.put('/modificar', async (req:Request, res:Response) => {
    try{
        res.json(await MensualidadesRepo.Modificar(req.body));

    } catch(error:any){
        let msg = "Error al modificar la mensualidad.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});

router.delete('/eliminar/:id', async (req:Request, res:Response) => {
    try{
        res.json(await MensualidadesRepo.Eliminar(req.params.id));

    } catch(error:any){
        let msg = "Error al eliminar la mensualidad.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});
//#endregion

// Export the router
export default router;
