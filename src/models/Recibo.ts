export class Recibo{
    id?:number;
    numero?:number;
    tipo?:'mensualidad'|'pago';
    refId?:number;
    idCliente?:number;
    monto?:number;
    fechaEmision?:Date;
    snapshot?:any;
    rutaPdf?:string;

    constructor(data?: any) {
        if (data) {
          this.id = data.id;
          this.numero = data.numero;
          this.tipo = data.tipo;
          this.refId = data.refId;
          this.idCliente = data.idCliente;
          this.monto = data.monto;
          this.fechaEmision = data.fechaEmision;
          this.snapshot = data.snapshot;
          this.rutaPdf = data.rutaPdf;
        }
    }
}
