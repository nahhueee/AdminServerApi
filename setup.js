const fs = require("fs-extra");
const path = require("path");
require('dotenv').config();

async function setup() {
  try {
    console.log("📂 Copiando archivos...");

    // Definir archivos individuales
    const filesToCopy = [
      "package.json",
      ".env",
      "config.json"
    ];

    // Copiar archivos individuales
    for (const file of filesToCopy) {
      await fs.copy(file, path.join("out", file));
    }

    // Assets de marca (logo del recibo, ver src/conf/marca.const.ts).
    // Opcional: tsc no copia binarios, así que se hace acá. Si la carpeta
    // no existe todavía (logo pendiente), no rompe el build.
    if (await fs.pathExists("src/assets")) {
      await fs.copy("src/assets", path.join("out", "src", "assets"));
    }

    console.log("✅ Archivos copiados correctamente.");
  } catch (error) {
    console.error("❌ Error en la configuración:", error);
  }
}


setup();
