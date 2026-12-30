// Error esperado de una regla de negocio: la ruta lo responde como { code, message } con su status.
export class ErrorNegocio extends Error {
    constructor(public status: number, public code: string, message: string) {
        super(message);
    }
}
