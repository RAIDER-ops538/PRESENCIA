const fs = require("fs/promises");
const path = require("path");
const db = require("../db");
const { uploadDirectory } = require("../middleware/upload.middleware");
const { asyncHandler, httpError, validId } = require("../utils/http");

function validFileSignature(mimetype, buffer) {
  if (mimetype === "application/pdf") return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mimetype === "image/jpeg") return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimetype === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return false;
}

const list = asyncHandler(async (req, res) => {
  const { statut: status = "all" } = req.query;
  const validStatuses = ["all", "en_examen", "accepte", "refuse"];
  if (!validStatuses.includes(status)) {
    throw httpError(400, "Le filtre statut doit être en_examen, accepte ou refuse.");
  }

  const result = await db.query(
    `SELECT j.id, j.presence_id, j.motif, j.fichier, j.statut, j.commentaire,
            j.date_depot, j.date_decision, j.traite_par,
            NULLIF(CONCAT_WS(' ', admin.prenom, admin.nom), '') AS traite_par_nom,
            u.nom, u.prenom, et.numero_etudiant, g.nom AS groupe,
            c.code AS code_cours, c.intitule AS cours_intitule,
            TO_CHAR(s.date_seance, 'YYYY-MM-DD') AS date_seance,
            s.heure_debut, s.heure_fin
     FROM JUSTIFICATIF j
     JOIN PRESENCE p ON p.id = j.presence_id
     JOIN ETUDIANT et ON et.id = p.etudiant_id
     JOIN UTILISATEUR u ON u.id = et.utilisateur_id
     JOIN GROUPE g ON g.id = et.groupe_id
     LEFT JOIN UTILISATEUR admin ON admin.id = j.traite_par
     JOIN SEANCE s ON s.id = p.seance_id
     JOIN COURS c ON c.id = s.cours_id
     WHERE ($1::TEXT IS NULL OR j.statut = $1)
     ORDER BY CASE WHEN j.statut = 'en_examen' THEN 0 ELSE 1 END, j.date_depot DESC`,
    [status === "all" ? null : status],
  );
  res.json({ justificatifs: result.rows });
});

const submit = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant de présence n’est pas valide.");
  if (!req.file) throw httpError(400, "La pièce justificative est obligatoire.");
  const motif = req.body?.motif;
  if (typeof motif !== "string" || !motif.trim()) {
    await fs.unlink(req.file.path).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    throw httpError(400, "Le motif de l’absence est obligatoire.");
  }

  try {
    const fileContent = await fs.readFile(req.file.path);
    if (!validFileSignature(req.file.mimetype, fileContent)) {
      throw httpError(400, "Le contenu du fichier ne correspond pas au format annoncé.");
    }

    const client = await db.pool.connect();
    let transactionStarted = false;
    let result;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const attendance = await client.query(
        `SELECT p.id, p.statut, et.utilisateur_id
         FROM PRESENCE p
         JOIN ETUDIANT et ON et.id = p.etudiant_id
         WHERE p.id = $1
         FOR UPDATE OF p`,
        [Number(req.params.id)],
      );
      const record = attendance.rows[0];
      if (!record || record.utilisateur_id !== req.user.id) {
        throw httpError(404, "Présence introuvable pour cet étudiant.");
      }
      if (record.statut !== "absent") {
        throw httpError(400, "Un justificatif ne peut être déposé que pour une absence.");
      }

      result = await client.query(
        `INSERT INTO JUSTIFICATIF (presence_id, motif, fichier)
         VALUES ($1, $2, $3)
         RETURNING id, presence_id, motif, fichier, statut, date_depot`,
        [record.id, motif.trim(), req.file.filename],
      );
      await client.query("COMMIT");
      transactionStarted = false;
    } catch (error) {
      if (transactionStarted) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Impossible d’annuler le dépôt du justificatif", rollbackError);
        }
      }
      throw error;
    } finally {
      client.release();
    }

    res.status(201).json({ justificatif: result.rows[0] });
  } catch (error) {
    await fs.unlink(req.file.path).catch((unlinkError) => {
      if (unlinkError.code !== "ENOENT") throw unlinkError;
    });
    if (error.code === "23505") throw httpError(409, "Un justificatif a déjà été déposé pour cette absence.");
    throw error;
  }
});

const decide = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant du justificatif n’est pas valide.");
  const { statut: status, commentaire: comment = "" } = req.body || {};
  if (!["accepte", "refuse"].includes(status)) throw httpError(400, "La décision doit être « accepte » ou « refuse ».");
  if (typeof comment !== "string" || comment.length > 1000) throw httpError(400, "Le commentaire ne peut dépasser 1 000 caractères.");
  if (status === "refuse" && !comment.trim()) throw httpError(400, "Un commentaire est obligatoire pour refuser un justificatif.");

  const result = await db.query(
    `UPDATE JUSTIFICATIF
     SET statut = $1, commentaire = NULLIF($2, ''), traite_par = $3, date_decision = NOW()
     WHERE id = $4 AND statut = 'en_examen'
     RETURNING id, statut, commentaire, traite_par, date_decision`,
    [status, comment.trim(), req.user.id, Number(req.params.id)],
  );
  if (!result.rowCount) {
    const exists = await db.query("SELECT id FROM JUSTIFICATIF WHERE id = $1", [Number(req.params.id)]);
    if (!exists.rowCount) throw httpError(404, "Justificatif introuvable.");
    throw httpError(409, "Ce justificatif a déjà été traité.");
  }
  res.json({ justificatif: result.rows[0] });
});

const download = asyncHandler(async (req, res, next) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant du justificatif n’est pas valide.");
  const result = await db.query(
    `SELECT j.fichier, et.utilisateur_id
     FROM JUSTIFICATIF j
     JOIN PRESENCE p ON p.id = j.presence_id
     JOIN ETUDIANT et ON et.id = p.etudiant_id
     WHERE j.id = $1`,
    [Number(req.params.id)],
  );
  const attachment = result.rows[0];
  if (!attachment) throw httpError(404, "Justificatif introuvable.");
  if (req.user.role !== "administrateur" && attachment.utilisateur_id !== req.user.id) {
    throw httpError(403, "Vous ne pouvez pas consulter cette pièce jointe.");
  }
  const filePath = path.join(uploadDirectory, path.basename(attachment.fichier));
  res.sendFile(filePath, (error) => {
    if (error) next(error);
  });
});

module.exports = { list, submit, decide, download };
