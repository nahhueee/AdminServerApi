import * as path from 'path';

// Datos de marca para el encabezado del recibo PDF (ver
// handoff_mensualidades_pagos.md §7 y §12).
//
// El nombre de producto (Easy Sales / Easy Resto) NO es fijo: se resuelve
// por cliente según qué app tiene asociada (ver recibosRepository). Acá
// solo vive el fallback por si un cliente todavía no tiene ninguna
// terminal cargada, y los datos de la empresa que emite (Creation Code).
export const MARCA = {
    empresa: 'Creation Code',           // marca emisora, se muestra chica debajo del producto
    nombreProductoDefault: 'Easy Sales', // fallback si el cliente no tiene apps asociadas
    telefono: '3544 562631',
    email: 'creationcodesoftware@gmail.com',
    logoPath: path.join(__dirname, '../assets/IconoLight.png'),
    // Identidad de marca (modo claro, que es el que se imprime en el PDF).
    colorPrimario: '#18c96b',
    colorSecundario: '#1aa2c9',
};
