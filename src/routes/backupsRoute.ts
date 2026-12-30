import { BackupServ } from '../services/backupsService';
import { Router, Request, Response } from 'express';
import logger from '../log/logger';
import multer from 'multer';
import path from 'path';
import { unlink } from 'fs/promises';

const router: Router = Router();

// La terminal termina siendo el nombre de una carpeta: solo se acepta un UUID.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, path.join(__dirname, '../uploads'));
    },
    filename: (req, file, cb) => {
        cb(null, file.originalname);
    }
});
const upload = multer({ storage });

// Recibe y almacena un backup enviado por EasySalesApi
router.post('/upload', upload.single('backup'), async (req: Request, res: Response) => {
    try {
        const { app, dni, terminal } = req.body;
        if (!app || !dni) {
            return res.status(400).send('app y dni son requeridos');
        }
        if (terminal && !UUID.test(terminal)) {
            if (req.file) await unlink(req.file.path); // no dejar el archivo rechazado en uploads
            return res.status(400).send('terminal no es válida');
        }
        res.json(await BackupServ.GuardarRespaldo(app, dni, terminal || undefined, req.file?.filename));
    } catch (error: any) {
        const msg = 'No se pudo guardar el respaldo.';
        logger.error(msg + ' ' + error.message);
        res.status(500).send(msg);
    }
});

// Lista los backups disponibles para un cliente
router.get('/listar/:idApp/:dni', async (req: Request, res: Response) => {
    try {
        const terminal = typeof req.query.terminal === 'string' ? req.query.terminal : undefined;
        res.json(await BackupServ.ListarBackups(req.params.dni, Number(req.params.idApp), terminal));
    } catch (error: any) {
        const msg = 'No se pudo obtener el listado de backups.';
        logger.error(msg + ' ' + error.message);
        res.status(500).send(msg);
    }
});

export default router;
