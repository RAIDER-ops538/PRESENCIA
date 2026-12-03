const crypto = require("node:crypto");
const db = require("../db");
const { asyncHandler, httpError, validId } = require("../utils/http");

const lateToleranceMinutes = 15;

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function timeInMinutes(value) {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function verifyDynamicQr(rawToken) {
  let payload;
  try {
    payload = JSON.parse(rawToken);
  } catch {
    throw httpError(400, "Le QR code est invalide.");
  }
  if (
    !payload
    || typeof payload.numero_etudiant !== "string"
    || !payload.numero_etudiant.trim()
    || payload.numero_etudiant.length > 50
    || !Number.isSafeInteger(payload.timestamp)
    || typeof payload.signature !== "string"
    || !/^[0-9a-f]{64}$/i.test(payload.signature)
  ) {
    throw httpError(400, "Le QR code est invalide.");
  }

  const signingSecret = process.env.QR_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!signingSecret) throw new Error("La variable JWT_SECRET ou QR_TOKEN_SECRET doit être configurée.");
  const expected = crypto
    .createHmac("sha256", signingSecret)
    .update(`${payload.numero_etudiant}:${payload.timestamp}`)
    .digest();
  const received = Buffer.from(payload.signature, "hex");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    throw httpError(400, "Le QR code est invalide.");
  }

  const age = Date.now() - payload.timestamp;
  if (age > 35_000) throw httpError(400, "QR Code expiré, veuillez rafraîchir la carte.");
  if (age < -5_000) throw httpError(400, "Le QR code est invalide.");
  return payload.numero_etudiant;
}

const listAll = asyncHandler(async (_req, res) => {
  const result = await db.query(
    `SELECT s.id, s.cours_id, s.date_seance, s.heure_debut, s.heure_fin,
            s.salle, s.appel_valide, c.code AS code_cours, c.intitule AS cours_intitule,
            c.groupe_id, g.nom AS groupe_nom
     FROM SEANCE s
     JOIN COURS c ON c.id = s.cours_id
     JOIN GROUPE g ON g.id = c.groupe_id
     ORDER BY s.date_seance DESC, s.heure_debut DESC, c.code`,
  );
  res.json({ seances: result.rows });
});

const create = asyncHandler(async (req, res) => {
  const {
    cours_id: courseId,
    date_seance: date,
    heure_debut: startTime,
    heure_fin: endTime,
    salle: room,
  } = req.body || {};
  const startMinutes = timeInMinutes(startTime);
  const endMinutes = timeInMinutes(endTime);
  if (!validId(courseId) || !validDate(date)) {
    throw httpError(400, "Un cours et une date de séance valides sont obligatoires.");
  }
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
    throw httpError(400, "L’horaire de la séance est invalide.");
  }
  if (typeof room !== "string" || !room.trim() || room.trim().length > 50) {
    throw httpError(400, "La salle est obligatoire et limitée à 50 caractères.");
  }

  try {
    const result = await db.query(
      `INSERT INTO SEANCE (cours_id, date_seance, heure_debut, heure_fin, salle)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, cours_id, date_seance, heure_debut, heure_fin, salle, appel_valide`,
      [Number(courseId), date, startTime, endTime, room.trim()],
    );
    res.status(201).json({ seance: result.rows[0] });
  } catch (error) {
    if (error.code === "23505") throw httpError(409, "Une séance existe déjà pour ce cours à cet horaire.");
    if (error.code === "23503") throw httpError(400, "Le cours indiqué n’existe pas.");
    throw error;
  }
});

async function ownedSession(sessionId, userId, client = db) {
  const result = await client.query(
    `SELECT s.id, s.cours_id, TO_CHAR(s.date_seance, 'YYYY-MM-DD') AS date_seance,
            s.heure_debut, s.heure_fin, s.salle,
            s.appel_valide, c.intitule, c.groupe_id, g.nom AS groupe_nom
     FROM SEANCE s
     JOIN COURS c ON c.id = s.cours_id
     JOIN GROUPE g ON g.id = c.groupe_id
     JOIN ENSEIGNANT e ON e.id = c.enseignant_id
     WHERE s.id = $1 AND e.utilisateur_id = $2`,
    [sessionId, userId],
  );
  return result.rows[0];
}

const students = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant de séance n’est pas valide.");
  const session = await ownedSession(Number(req.params.id), req.user.id);
  if (!session) throw httpError(404, "Séance introuvable pour cet enseignant.");

  const result = await db.query(
    `SELECT et.id AS etudiant_id, u.nom, u.prenom, u.email, et.numero_etudiant,
            p.statut, p.id AS presence_id, j.statut AS justificatif_statut
     FROM ETUDIANT et
     JOIN UTILISATEUR u ON u.id = et.utilisateur_id
     LEFT JOIN PRESENCE p ON p.etudiant_id = et.id AND p.seance_id = $1
     LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
     WHERE et.groupe_id = $2
     ORDER BY u.nom, u.prenom`,
    [session.id, session.groupe_id],
  );
  res.json({
    seance: {
      id: session.id,
      intitule: session.intitule,
      groupe_nom: session.groupe_nom,
      date_seance: session.date_seance,
      heure_debut: session.heure_debut,
      heure_fin: session.heure_fin,
      salle: session.salle,
      appel_valide: session.appel_valide,
    },
    etudiants: result.rows,
  });
});

const scanStudent = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant de séance n’est pas valide.");
  const qrToken = req.body?.jeton;
  let studentNumber = req.body?.numero_etudiant;
  if (qrToken !== undefined) {
    if (typeof qrToken !== "string") throw httpError(400, "Le QR code est invalide.");
    studentNumber = verifyDynamicQr(qrToken);
  } else if (typeof studentNumber !== "string" || !studentNumber.trim() || studentNumber.trim().length > 50) {
    throw httpError(400, "Le QR code doit contenir un numéro étudiant valide.");
  }

  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    const session = await ownedSession(Number(req.params.id), req.user.id, client);
    if (!session) throw httpError(404, "Séance introuvable pour cet enseignant.");
    if (session.appel_valide) throw httpError(409, "L’appel de cette séance est déjà clôturé.");

    const studentResult = await client.query(
      `SELECT et.id AS etudiant_id, et.numero_etudiant, et.groupe_id, u.nom, u.prenom
       FROM ETUDIANT et
       JOIN UTILISATEUR u ON u.id = et.utilisateur_id
       WHERE et.numero_etudiant = $1 AND u.actif = TRUE
       FOR UPDATE OF et`,
      [studentNumber.trim()],
    );
    const student = studentResult.rows[0];
    if (!student) throw httpError(404, "Étudiant introuvable.");
    if (student.groupe_id !== session.groupe_id) {
      throw httpError(400, "Étudiant non inscrit dans ce groupe.");
    }

    const existing = await client.query(
      `SELECT id, statut, TO_CHAR(date_saisie, 'HH24:MI') AS heure_scan
       FROM PRESENCE WHERE seance_id = $1 AND etudiant_id = $2 FOR UPDATE`,
      [session.id, student.etudiant_id],
    );
    if (existing.rows[0]) {
      await client.query("COMMIT");
      return res.json({
        etudiant: student,
        presence_id: existing.rows[0].id,
        statut: existing.rows[0].statut,
        heure_scan: existing.rows[0].heure_scan,
        deja_scanne: true,
        deja_scane: true,
        deja_present: existing.rows[0].statut === "present",
      });
    }

    const scanTime = await client.query(
      `SELECT NOW() > ($1::DATE + $2::TIME + ($3::INTEGER * INTERVAL '1 minute')) AS en_retard,
              TO_CHAR(NOW(), 'HH24:MI') AS heure_scan`,
      [session.date_seance, session.heure_debut, lateToleranceMinutes],
    );
    const status = scanTime.rows[0].en_retard ? "retard" : "present";
    const presence = await client.query(
      `INSERT INTO PRESENCE (seance_id, etudiant_id, statut, date_saisie)
       VALUES ($1, $2, $3, NOW())
       RETURNING id`,
      [session.id, student.etudiant_id, status],
    );

    await client.query("COMMIT");
    res.json({
      etudiant: student,
      presence_id: presence.rows[0].id,
      statut: status,
      heure_scan: scanTime.rows[0].heure_scan,
      deja_scanne: false,
      deja_scane: false,
      deja_present: false,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

const recordAttendance = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant de séance n’est pas valide.");
  const attendance = req.body?.presences;
  if (!Array.isArray(attendance)) throw httpError(400, "La liste des présences est obligatoire.");

  const seen = new Set();
  for (const entry of attendance) {
    if (!entry || !validId(entry.etudiant_id) || !["present", "absent", "retard"].includes(entry.statut)) {
      throw httpError(400, "Chaque étudiant doit avoir un identifiant valide et un statut autorisé.");
    }
    const id = Number(entry.etudiant_id);
    if (seen.has(id)) throw httpError(400, "Un étudiant apparaît plusieurs fois dans la feuille d’appel.");
    seen.add(id);
  }

  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    const session = await ownedSession(Number(req.params.id), req.user.id, client);
    if (!session) throw httpError(404, "Séance introuvable pour cet enseignant.");

    const rosterResult = await client.query(
      "SELECT id FROM ETUDIANT WHERE groupe_id = $1 ORDER BY id FOR UPDATE",
      [session.groupe_id],
    );
    const expected = new Set(rosterResult.rows.map((row) => row.id));
    if (expected.size !== seen.size || [...seen].some((id) => !expected.has(id))) {
      throw httpError(400, "La feuille d’appel doit inclure exactement tous les étudiants du groupe.");
    }

    for (const entry of attendance) {
      const studentId = Number(entry.etudiant_id);
      const existing = await client.query(
        "SELECT id, statut FROM PRESENCE WHERE seance_id = $1 AND etudiant_id = $2 FOR UPDATE",
        [session.id, studentId],
      );
      const result = await client.query(
        `INSERT INTO PRESENCE (seance_id, etudiant_id, statut, date_saisie)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (seance_id, etudiant_id)
         DO UPDATE SET statut = EXCLUDED.statut, date_saisie = NOW()
         RETURNING id`,
        [session.id, studentId, entry.statut],
      );
      if (entry.statut === "absent" && existing.rows[0]?.statut !== "absent") {
        await client.query(
          `INSERT INTO NOTIFICATION (utilisateur_id, presence_id, message)
           SELECT et.utilisateur_id, $1, $2 FROM ETUDIANT et WHERE et.id = $3`,
          [
            result.rows[0].id,
            `Votre absence du ${session.date_seance.split("-").reverse().join("/")} au cours ${session.intitule} a été enregistrée.`,
            studentId,
          ],
        );
      }
    }

    await client.query("UPDATE SEANCE SET appel_valide = TRUE WHERE id = $1", [session.id]);
    await client.query("COMMIT");
    res.json({ message: "L’appel a été enregistré.", nombre_etudiants: attendance.length });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

module.exports = { listAll, create, students, scanStudent, recordAttendance };
