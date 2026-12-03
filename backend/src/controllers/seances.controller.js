const crypto = require("node:crypto");
const db = require("../db");
const { asyncHandler, httpError, validId } = require("../utils/http");

const lateToleranceMinutes = 15;
const maxWindowOffsetMinutes = 180;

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
            s.debut_ouverture_avant_minutes, s.debut_fermeture_avant_fin_minutes,
            s.fin_ouverture_avant_minutes, s.fin_fermeture_apres_minutes,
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
    debut_ouverture_avant_minutes: startOpenBefore,
    debut_fermeture_avant_fin_minutes: startCloseBefore,
    fin_ouverture_avant_minutes: endOpenBefore,
    fin_fermeture_apres_minutes: endCloseAfter,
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
  const durationMinutes = endMinutes - startMinutes;
  if (durationMinutes < 30) {
    throw httpError(400, "Une séance doit durer au moins 30 minutes pour prévoir les deux pointages.");
  }
  const defaultStartCloseBefore = Math.min(30, durationMinutes - 15);
  const windows = [
    ["debut_ouverture_avant_minutes", startOpenBefore, 10],
    ["debut_fermeture_avant_fin_minutes", startCloseBefore, defaultStartCloseBefore],
    ["fin_ouverture_avant_minutes", endOpenBefore, 15],
    ["fin_fermeture_apres_minutes", endCloseAfter, 10],
  ].map(([field, value, fallback]) => {
    const minutes = value === undefined ? fallback : Number(value);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > maxWindowOffsetMinutes) {
      throw httpError(400, `Le paramètre ${field} doit être compris entre 0 et ${maxWindowOffsetMinutes} minutes.`);
    }
    return minutes;
  });
  if (windows[1] > durationMinutes || windows[1] < windows[2]) {
    throw httpError(400, "La fenêtre de pointage de début doit se terminer avant celle du pointage de fin.");
  }
  if (typeof room !== "string" || !room.trim() || room.trim().length > 50) {
    throw httpError(400, "La salle est obligatoire et limitée à 50 caractères.");
  }

  try {
    const result = await db.query(
      `INSERT INTO SEANCE (
         cours_id, date_seance, heure_debut, heure_fin,
         debut_ouverture_avant_minutes, debut_fermeture_avant_fin_minutes,
         fin_ouverture_avant_minutes, fin_fermeture_apres_minutes, salle
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, cours_id, date_seance, heure_debut, heure_fin,
                 debut_ouverture_avant_minutes, debut_fermeture_avant_fin_minutes,
                 fin_ouverture_avant_minutes, fin_fermeture_apres_minutes, salle, appel_valide`,
      [Number(courseId), date, startTime, endTime, ...windows, room.trim()],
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
            s.debut_ouverture_avant_minutes, s.debut_fermeture_avant_fin_minutes,
            s.fin_ouverture_avant_minutes, s.fin_fermeture_apres_minutes,
            TO_CHAR(
              s.date_seance + s.heure_debut
                - (s.debut_ouverture_avant_minutes * INTERVAL '1 minute'),
              'HH24:MI'
            ) AS debut_ouvre_a,
            TO_CHAR(
              s.date_seance + s.heure_fin
                - (s.debut_fermeture_avant_fin_minutes * INTERVAL '1 minute'),
              'HH24:MI'
            ) AS debut_ferme_a,
            TO_CHAR(
              s.date_seance + s.heure_fin
                - (s.fin_ouverture_avant_minutes * INTERVAL '1 minute'),
              'HH24:MI'
            ) AS fin_ouvre_a,
            TO_CHAR(
              s.date_seance + s.heure_fin
                + (s.fin_fermeture_apres_minutes * INTERVAL '1 minute'),
              'HH24:MI'
            ) AS fin_ferme_a,
            CASE
              WHEN NOW() >= s.date_seance + s.heure_debut
                     - (s.debut_ouverture_avant_minutes * INTERVAL '1 minute')
               AND NOW() < s.date_seance + s.heure_fin
                     - (s.debut_fermeture_avant_fin_minutes * INTERVAL '1 minute')
                THEN 'debut'
              WHEN NOW() >= s.date_seance + s.heure_fin
                     - (s.fin_ouverture_avant_minutes * INTERVAL '1 minute')
               AND NOW() <= s.date_seance + s.heure_fin
                     + (s.fin_fermeture_apres_minutes * INTERVAL '1 minute')
                THEN 'fin'
              ELSE NULL
            END AS fenetre_active,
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
            p.statut, p.id AS presence_id, p.pointage_debut, p.pointage_fin,
            TO_CHAR(p.pointage_debut, 'HH24:MI') AS heure_debut,
            TO_CHAR(p.pointage_fin, 'HH24:MI') AS heure_fin,
            CASE
              WHEN p.pointage_debut IS NOT NULL AND p.pointage_fin IS NULL
                   AND s.appel_valide = FALSE THEN 'en_attente_fin'
              ELSE p.statut
            END AS etat_pointage,
            j.statut AS justificatif_statut
     FROM ETUDIANT et
     JOIN UTILISATEUR u ON u.id = et.utilisateur_id
     JOIN SEANCE s ON s.id = $1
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
      debut_ouvre_a: session.debut_ouvre_a,
      debut_ferme_a: session.debut_ferme_a,
      fin_ouvre_a: session.fin_ouvre_a,
      fin_ferme_a: session.fin_ferme_a,
      fenetre_active: session.fenetre_active,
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
      `SELECT id, statut, pointage_debut, pointage_fin,
              TO_CHAR(pointage_debut, 'HH24:MI') AS heure_debut,
              TO_CHAR(pointage_fin, 'HH24:MI') AS heure_fin,
              TO_CHAR(date_saisie, 'HH24:MI') AS heure_scan
       FROM PRESENCE WHERE seance_id = $1 AND etudiant_id = $2 FOR UPDATE`,
      [session.id, student.etudiant_id],
    );
    const scanTime = await client.query(
      `SELECT NOW() > ($1::DATE + $2::TIME + ($4::INTEGER * INTERVAL '1 minute')) AS en_retard,
              NOW() < ($1::DATE + $3::TIME) AS depart_anticipe,
              NOW() >= ($1::DATE + $2::TIME - ($5::INTEGER * INTERVAL '1 minute'))
                AND NOW() < ($1::DATE + $3::TIME - ($6::INTEGER * INTERVAL '1 minute'))
                AS fenetre_debut,
              NOW() >= ($1::DATE + $3::TIME - ($7::INTEGER * INTERVAL '1 minute'))
                AND NOW() <= ($1::DATE + $3::TIME + ($8::INTEGER * INTERVAL '1 minute'))
                AS fenetre_fin,
              TO_CHAR(NOW(), 'HH24:MI') AS heure_scan`,
      [
        session.date_seance,
        session.heure_debut,
        session.heure_fin,
        lateToleranceMinutes,
        session.debut_ouverture_avant_minutes,
        session.debut_fermeture_avant_fin_minutes,
        session.fin_ouverture_avant_minutes,
        session.fin_fermeture_apres_minutes,
      ],
    );
    const { fenetre_debut: startWindow, fenetre_fin: endWindow } = scanTime.rows[0];
    const currentPresence = existing.rows[0];
    let phase;
    let status;
    let presenceId;
    let startTime;
    let endTime;
    let alreadyScanned = false;

    if (startWindow && (!currentPresence || !currentPresence.pointage_debut)) {
      phase = "debut";
      status = scanTime.rows[0].en_retard ? "retard" : "present";
      const presence = await client.query(
        `INSERT INTO PRESENCE (seance_id, etudiant_id, statut, pointage_debut, date_saisie)
         VALUES ($1, $2, $3, NOW(), NOW())
         ON CONFLICT (seance_id, etudiant_id)
         DO UPDATE SET statut = EXCLUDED.statut,
                       pointage_debut = EXCLUDED.pointage_debut,
                       pointage_fin = NULL,
                       date_saisie = NOW()
         RETURNING id, TO_CHAR(pointage_debut, 'HH24:MI') AS heure_debut`,
        [session.id, student.etudiant_id, status],
      );
      presenceId = presence.rows[0].id;
      startTime = presence.rows[0].heure_debut;
    } else if (endWindow && currentPresence?.pointage_debut && !currentPresence.pointage_fin) {
      phase = "fin";
      status = scanTime.rows[0].depart_anticipe ? "depart_anticipe" : currentPresence.statut;
      const presence = await client.query(
        `UPDATE PRESENCE
         SET statut = $2, pointage_fin = NOW(), date_saisie = NOW()
         WHERE id = $1
         RETURNING id,
                   TO_CHAR(pointage_debut, 'HH24:MI') AS heure_debut,
                   TO_CHAR(pointage_fin, 'HH24:MI') AS heure_fin`,
        [currentPresence.id, status],
      );
      presenceId = presence.rows[0].id;
      startTime = presence.rows[0].heure_debut;
      endTime = presence.rows[0].heure_fin;
    } else {
      const duplicateStart = Boolean(currentPresence?.pointage_debut);
      if (!duplicateStart && !startWindow && !endWindow) {
        throw httpError(400, "Aucune fenêtre de pointage n’est ouverte pour cette séance.");
      }
      if (!duplicateStart && endWindow) {
        throw httpError(400, "Aucun pointage de début n’a été enregistré pour cet étudiant.");
      }
      if (!duplicateStart && !startWindow) {
        throw httpError(400, "La fenêtre de pointage de début est fermée.");
      }
      phase = currentPresence?.pointage_fin ? "fin" : "debut";
      status = currentPresence?.statut || "absent";
      presenceId = currentPresence?.id;
      startTime = currentPresence?.heure_debut;
      endTime = currentPresence?.heure_fin;
      alreadyScanned = true;
    }

    await client.query("COMMIT");
    res.json({
      etudiant: student,
      presence_id: presenceId,
      statut: status,
      phase,
      heure_scan: phase === "fin" ? endTime || scanTime.rows[0].heure_scan : startTime || scanTime.rows[0].heure_scan,
      heure_debut: startTime || null,
      heure_fin: endTime || null,
      deja_scanne: alreadyScanned,
      deja_scane: alreadyScanned,
      deja_present: status === "present" || status === "retard" || status === "depart_anticipe",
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
    if (!entry || !validId(entry.etudiant_id) || !["present", "absent", "retard", "depart_anticipe"].includes(entry.statut)) {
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
        `INSERT INTO PRESENCE (seance_id, etudiant_id, statut, pointage_debut, date_saisie)
         VALUES ($1, $2, $3::VARCHAR(20), CASE WHEN $3::VARCHAR(20) = 'absent' THEN NULL ELSE NOW() END, NOW())
         ON CONFLICT (seance_id, etudiant_id)
         DO UPDATE SET statut = EXCLUDED.statut,
                       pointage_debut = CASE
                         WHEN EXCLUDED.statut = 'absent' THEN NULL
                         ELSE COALESCE(PRESENCE.pointage_debut, NOW())
                       END,
                       pointage_fin = CASE
                         WHEN EXCLUDED.statut = 'absent' THEN NULL
                         ELSE PRESENCE.pointage_fin
                       END,
                       date_saisie = NOW()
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
