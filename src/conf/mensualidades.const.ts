// Configuración y lógica de estado de cuenta para mensualidades.
// Ver handoff_mensualidades_pagos.md §4 y §6.3.
//
// DIA_VENCIMIENTO: día del mes en que vence la mensualidad (global para
// toda la flota; convertible a columna por cliente si algún día hiciera
// falta — no se hace ahora, YAGNI).
// DIA_VENCIDO: día a partir del cual, sin pago, pasa a VENCIDA.
export const DIA_VENCIMIENTO = 5;
export const DIA_VENCIDO = 15;

export type EstadoCuenta = 'PAGADA' | 'AL_DIA' | 'POR_VENCER' | 'VENCIDA';

/**
 * Calcula el estado de una mensualidad a partir de su fecha de vencimiento
 * y su fecha de pago (si la tiene).
 *
 * Se compara por diferencia de días contra fechaVencimiento (no contra el
 * día-del-mes de "hoy"), para que una mensualidad de un período pasado siga
 * vencida aunque hoy sea, por ejemplo, el día 2 del mes siguiente.
 *
 * Ventana: hoy <= vencimiento -> AL_DIA.
 * 1 a (DIA_VENCIDO - DIA_VENCIMIENTO - 1) días de atraso -> POR_VENCER.
 * (DIA_VENCIDO - DIA_VENCIMIENTO) días de atraso en adelante -> VENCIDA.
 */
export function calcularEstado(fechaVencimiento: Date, fechaPago: Date | null | undefined, hoy: Date = new Date()): EstadoCuenta {
    if (fechaPago) return 'PAGADA';

    const msPorDia = 24 * 60 * 60 * 1000;
    const hoyUTC = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const vencUTC = Date.UTC(fechaVencimiento.getFullYear(), fechaVencimiento.getMonth(), fechaVencimiento.getDate());
    const diasAtraso = Math.floor((hoyUTC - vencUTC) / msPorDia);

    if (diasAtraso <= 0) return 'AL_DIA';
    if (diasAtraso <= (DIA_VENCIDO - DIA_VENCIMIENTO - 1)) return 'POR_VENCER';
    return 'VENCIDA';
}

// Orden de severidad para el estado agregado del cliente (el peor entre
// sus mensualidades no pagadas). Ver §4.
const SEVERIDAD: Record<EstadoCuenta, number> = {
    'AL_DIA': 0,
    'POR_VENCER': 1,
    'VENCIDA': 2,
    'PAGADA': -1, // no participa del agregado (se filtran las no pagadas antes)
};

export function peorEstado(estados: EstadoCuenta[]): EstadoCuenta {
    if (estados.length === 0) return 'AL_DIA';
    return estados.reduce((peor, actual) => (SEVERIDAD[actual] > SEVERIDAD[peor] ? actual : peor));
}
