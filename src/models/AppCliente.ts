import { App } from "./App";

export class Appcliente {
    id?:number;
    terminal?:number;
    mac?:string;
    app?:App;
    version?:string;
    actualizacion?:Date;
    habilitado?:boolean;
    nombre?:string;
    montoMensual?:number;
    pendiente?:boolean;

    constructor(data?: any) {
        if (data) {
          this.id = data.id;
          this.terminal = data.terminal;
          this.mac = data.mac;
          this.app = data.app;
          this.version = data.version;
          this.actualizacion = data.actualizacion;
          this.habilitado = data.habilitado;
          this.nombre = data.nombre;
          this.montoMensual = data.montoMensual;
          this.pendiente = data.pendiente;
        }
    }
}