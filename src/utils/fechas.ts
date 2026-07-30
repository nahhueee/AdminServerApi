// El frontend manda fechas como Date de Angular, que al serializarse a JSON
// llegan acá como ISO string completo con hora ("2026-07-20T12:14:09.356Z").
// Las columnas DATE (fecha, fecha_pago, fecha_vencimiento) no aceptan ese
// formato en modo estricto de MySQL. Se normaliza a 'YYYY-MM-DD' antes de
// pasarlo a la query.
export function soloFecha(valor: any): string | null {
    if (valor == null || valor === '') return null;
    return String(valor).slice(0, 10);
}
