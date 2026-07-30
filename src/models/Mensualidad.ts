export class Mensualidad{
    id?:number;
    idCliente?:number;
    periodo?:Date;
    monto?:number;
    fechaVencimiento?:Date;
    fechaPago?:Date;
    metodoPago?:string;
    obs?:string;
    fechaGeneracion?:Date;
    estado?:string; // calculado en el repo al leer, no se persiste

    constructor(data?: any) {
        if (data) {
          this.id = data.id;
          this.idCliente = data.idCliente;
          this.periodo = data.periodo;
          this.monto = data.monto;
          this.fechaVencimiento = data.fechaVencimiento;
          this.fechaPago = data.fechaPago;
          this.metodoPago = data.metodoPago;
          this.obs = data.obs;
          this.fechaGeneracion = data.fechaGeneracion;
          this.estado = data.estado;
        }
    }
}
