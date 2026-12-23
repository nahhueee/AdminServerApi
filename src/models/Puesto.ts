// Puesto = una PC (maquina) de una terminal (instalacion). Espejo de la tabla
// local `puestos` de EasySalesApi, alimentado desde el heartbeat.

export interface PuestoHeartbeat {
    id:                  string;
    nombre?:             string;
    hostname?:           string;
    so?:                 string;
    versionFront?:       string;
    esServidor?:         boolean;
    segundosDesdeVisto?: number;
}

export interface PuestoFlota {
    puestoId:     string;
    nombre:       string | null;
    hostname:     string | null;
    so:           string | null;
    versionFront: string | null;
    esServidor:   boolean;
    ultimoVisto:  Date | null;
    activo:       boolean;
}
