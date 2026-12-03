require("dotenv").config();

const { Pool } = require("pg");

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || "presences",
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "",
  max: Number(process.env.DB_POOL_MAX || 10),
});

pool.on("error", (error) => {
  console.error("Erreur inattendue du pool PostgreSQL", error);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
