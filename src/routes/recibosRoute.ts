import {RecibosRepo} from '../data/recibosRepository';
import {generarReciboPdf} from '../services/reciboPdfService';
import {Router, Request, Response} from 'express';
import logger from '../log/logger';
const router : Router  = Router();

//#region EMISIÓN
router.post('/emitir', async (req:Request, res:Response) => {
    try{
        const { tipo, ref_id } = req.body;

        if (tipo !== 'mensualidad' && tipo !== 'pago') {
            res.status(400).send("El tipo debe ser 'mensualidad' o 'pago'.");
            return;
        }

        const resultado = await RecibosRepo.Emitir(tipo, ref_id);
        res.json(resultado);

    } catch(error:any){
        let msg = "Error al emitir el recibo.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});
//#endregion

//#region DESCARGA
// Regenera el PDF desde el snapshot guardado (no depende de ruta_pdf salvo
// que en el futuro se decida persistir el archivo, ver §7).
router.get('/descargar/:id', async (req:Request, res:Response) => {
    try{
        const recibo = await RecibosRepo.ObtenerPorId(req.params.id);

        if (!recibo) {
            res.status(404).send("No se encontró el recibo solicitado.");
            return;
        }

        const buffer = await generarReciboPdf(recibo.snapshot, recibo.numero!);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="recibo-${recibo.numero}.pdf"`);
        res.send(buffer);

    } catch(error:any){
        let msg = "Error al generar el PDF del recibo.";
        logger.error(msg + " " + error.message);
        res.status(500).send(msg);
    }
});
//#endregion

// Export the router
export default router;
