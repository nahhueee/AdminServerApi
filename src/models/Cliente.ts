import { App } from "./App";

export class Cliente {
    id?:number;
    nombre?:string;
    DNI?:string;
    email?:string;
    descripcion?:string;
    montoMensual?:number;
    fechaAlta?:Date;
    estadoCuenta?:string; // calculado en el repo (peor mensualidad impaga), no se persiste
    apps:App[] = [];

    constructor(data?: any) {
        if (data) {
          this.id = data.id;
          this.nombre = data.nombre;
          this.DNI = data.DNI;
          this.email = data.email;
          this.descripcion = data.descripcion;
          this.montoMensual = data.montoMensual;
          this.fechaAlta = data.fechaAlta;
          this.estadoCuenta = data.estadoCuenta;
          this.apps = data.apps;
        }
    }
}