require("dotenv").config();

const cors = require("cors");
const express = require("express");
const authRoutes = require("./routes/auth.routes");
const utilisateurRoutes = require("./routes/utilisateurs.routes");
const coursRoutes = require("./routes/cours.routes");
const seanceRoutes = require("./routes/seances.routes");
const presenceRoutes = require("./routes/presences.routes");
const justificatifRoutes = require("./routes/justificatifs.routes");
const notificationRoutes = require("./routes/notifications.routes");
const statsRoutes = require("./routes/stats.routes");
const groupeRoutes = require("./routes/groupes.routes");

const app = express();

app.use(cors({
  origin: process.env.FRONTEND_ORIGIN || "http://127.0.0.1:5173",
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRoutes);
app.use("/api/utilisateurs", utilisateurRoutes);
app.use("/api/groupes", groupeRoutes);
app.use("/api/cours", coursRoutes);
app.use("/api/seances", seanceRoutes);
app.use("/api", presenceRoutes);
app.use("/api/justificatifs", justificatifRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/statistiques", statsRoutes);

app.use((_req, res) => res.status(404).json({ message: "La ressource demandée est introuvable." }));

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.name === "MulterError") {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message = error.code === "LIMIT_FILE_SIZE"
      ? "Le fichier dépasse la limite maximale de 5 Mo."
      : "Le fichier transmis n’est pas valide.";
    return res.status(status).json({ message });
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error("Erreur API :", error);
  res.status(status).json({
    message: status >= 500 ? "Une erreur interne est survenue." : error.message,
  });
});

module.exports = app;
