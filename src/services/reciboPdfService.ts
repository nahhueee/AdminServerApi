import PDFDocument from 'pdfkit';
import * as fs from 'fs';
import { MARCA } from '../conf/marca.const';

const PAGE_WIDTH = 595.28; // A4
const MARGEN = 50;
const ANCHO_CONTENIDO = PAGE_WIDTH - MARGEN * 2;
const GRIS_TEXTO = '#555555';
const GRIS_CLARO = '#888888';
const GRIS_FONDO = '#f4f6f7';
const OSCURO = '#1a1a1a';

// Genera el PDF del recibo a partir del snapshot guardado en la fila de
// `recibos`. Reproducible: mismo snapshot -> mismo PDF, sin depender del
// estado actual del cliente (ver handoff §7). Usa la identidad de marca de
// Creation Code (conf/marca.const.ts) para que no sea un recibo genérico.
export function generarReciboPdf(snapshot: any, numero: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({ size: 'A4', margin: MARGEN });
            const chunks: Uint8Array[] = [];

            doc.on('data', (chunk) => chunks.push(chunk as Uint8Array));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));

            //#region Barra superior con el gradiente de marca
            const gradiente = doc.linearGradient(0, 0, PAGE_WIDTH, 0);
            gradiente.stop(0, MARCA.colorPrimario).stop(1, MARCA.colorSecundario);
            doc.rect(0, 0, PAGE_WIDTH, 8).fill(gradiente);
            //#endregion

            //#region Encabezado
            // Producto grande arriba (Easy Sales / Easy Resto, según la app
            // del cliente — ver recibosRepository), "Creation Code" chico
            // debajo como marca emisora.
            const nombreProducto = snapshot.producto || MARCA.nombreProductoDefault;
            const hayLogo = fs.existsSync(MARCA.logoPath);
            const xTexto = hayLogo ? MARGEN + 55 : MARGEN;

            if (hayLogo) {
                doc.image(MARCA.logoPath, MARGEN, 34, { width: 45 });
            }
            // "Creation Code" arriba (chico) y el producto abajo (grande),
            // el bloque de texto centrado verticalmente contra el logo.
            doc.fillColor(GRIS_TEXTO).font('Helvetica').fontSize(9).text(MARCA.empresa, xTexto, 38);
            doc.fillColor(OSCURO).font('Helvetica-Bold').fontSize(19).text(nombreProducto, xTexto, 50);

            // Bloque "RECIBO N°" a la derecha
            doc.fillColor(GRIS_CLARO).font('Helvetica').fontSize(9)
                .text('RECIBO', MARGEN, 34, { width: ANCHO_CONTENIDO, align: 'right' });
            doc.fillColor(OSCURO).font('Helvetica-Bold').fontSize(16)
                .text(`N° ${String(numero).padStart(6, '0')}`, MARGEN, 46, { width: ANCHO_CONTENIDO, align: 'right' });
            doc.fillColor(GRIS_TEXTO).font('Helvetica').fontSize(9)
                .text(`Emitido: ${formatearFecha(new Date())}`, MARGEN, 68, { width: ANCHO_CONTENIDO, align: 'right' });
            //#endregion

            //#region Línea divisoria de marca
            doc.moveTo(MARGEN, 95).lineTo(PAGE_WIDTH - MARGEN, 95)
                .lineWidth(1.5).strokeColor(MARCA.colorSecundario).stroke();
            //#endregion

            //#region Datos del cliente
            const yCliente = 115;
            doc.roundedRect(MARGEN, yCliente, ANCHO_CONTENIDO, 60, 6).fill(GRIS_FONDO);

            doc.fillColor(GRIS_CLARO).font('Helvetica').fontSize(8).text('CLIENTE', MARGEN + 15, yCliente + 12);
            doc.fillColor(OSCURO).font('Helvetica-Bold').fontSize(12).text(snapshot.cliente?.nombre ?? '-', MARGEN + 15, yCliente + 25);

            doc.fillColor(GRIS_CLARO).font('Helvetica').fontSize(8).text('DNI / CUIT', MARGEN + 260, yCliente + 12);
            doc.fillColor(OSCURO).font('Helvetica').fontSize(11).text(String(snapshot.cliente?.DNI ?? '-'), MARGEN + 260, yCliente + 25);

            if (snapshot.cliente?.email) {
                doc.fillColor(GRIS_CLARO).font('Helvetica').fontSize(8).text('EMAIL', MARGEN + 15, yCliente + 42);
                doc.fillColor(GRIS_TEXTO).font('Helvetica').fontSize(9).text(snapshot.cliente.email, MARGEN + 15, yCliente + 52, { width: 220 });
            }
            //#endregion

            //#region Detalle del concepto
            const yDetalle = yCliente + 80;
            const filas: [string, string][] = [
                ['Concepto', snapshot.concepto ?? '-'],
                ['Método de pago', snapshot.metodoPago ?? '-'],
                ['Fecha de pago', snapshot.fecha ? formatearFecha(new Date(snapshot.fecha)) : '-'],
            ];

            let y = yDetalle;
            filas.forEach(([label, valor]) => {
                doc.fillColor(GRIS_CLARO).font('Helvetica').fontSize(9).text(label, MARGEN, y);
                doc.fillColor(OSCURO).font('Helvetica-Bold').fontSize(11).text(valor, MARGEN, y + 12);
                doc.moveTo(MARGEN, y + 32).lineTo(PAGE_WIDTH - MARGEN, y + 32).lineWidth(0.5).strokeColor('#e0e0e0').stroke();
                y += 42;
            });
            //#endregion

            //#region Total — variante B: sin recuadro, solo línea + texto
            const yTotal = y + 15;
            doc.moveTo(MARGEN, yTotal).lineTo(PAGE_WIDTH - MARGEN, yTotal)
                .lineWidth(1.5).strokeColor(MARCA.colorPrimario).stroke();
            doc.fillColor(GRIS_CLARO).font('Helvetica').fontSize(10).text('TOTAL', MARGEN, yTotal + 14);
            doc.fillColor(MARCA.colorPrimario).font('Helvetica-Bold').fontSize(24)
                .text(formatearMonto(snapshot.monto), MARGEN, yTotal + 10, { width: ANCHO_CONTENIDO, align: 'right' });
            //#endregion

            //#region Footer
            const yFooter = 740;
            doc.moveTo(MARGEN, yFooter).lineTo(PAGE_WIDTH - MARGEN, yFooter).lineWidth(1).strokeColor(MARCA.colorSecundario).stroke();

            const contacto = [MARCA.telefono ? `Tel: ${MARCA.telefono}` : null, MARCA.email].filter(Boolean).join('   ·   ');
            doc.fillColor(GRIS_TEXTO).font('Helvetica').fontSize(9)
                .text(contacto, MARGEN, yFooter + 12, { width: ANCHO_CONTENIDO, align: 'center' });

            doc.fillColor(GRIS_CLARO).font('Helvetica-Oblique').fontSize(8)
                .text('Recibo comercial interno — no válido como factura ni comprobante fiscal.', MARGEN, yFooter + 26, { width: ANCHO_CONTENIDO, align: 'center' });
            //#endregion

            doc.end();

        } catch (error) {
            reject(error);
        }
    });
}

function formatearFecha(fecha: Date): string {
    const dd = String(fecha.getDate()).padStart(2, '0');
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${fecha.getFullYear()}`;
}

function formatearMonto(monto: any): string {
    const numero = Number(monto ?? 0);
    return '$ ' + numero.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
