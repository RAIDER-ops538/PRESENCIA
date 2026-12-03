require("dotenv").config();

const app = require("./src/app");
const { pool } = require("./src/db");

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET doit être défini avant le démarrage du serveur.");
}

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, "127.0.0.1", () => {
  console.log(`API Présences disponible sur http://127.0.0.1:${port}`);
});

function shutdown() {
  server.close(() => {
    pool.end().then(() => process.exit(0)).catch((error) => {
      console.error("Erreur lors de la fermeture PostgreSQL :", error);
      process.exit(1);
    });
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
