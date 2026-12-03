require("dotenv").config();

const fs = require("fs/promises");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const app = require("../src/app");
const db = require("../src/db");
const { uploadDirectory } = require("../src/middleware/upload.middleware");

jest.setTimeout(30000);

let fixture;

function token(userId, role) {
  return jwt.sign({ id: userId, role }, process.env.JWT_SECRET, { expiresIn: "5m" });
}

function bearer(value) {
  return { Authorization: `Bearer ${value}` };
}

function signedQr(numeroEtudiant, timestamp) {
  const signature = crypto
    .createHmac("sha256", process.env.QR_TOKEN_SECRET || process.env.JWT_SECRET)
    .update(`${numeroEtudiant}:${timestamp}`)
    .digest("hex");
  return JSON.stringify({ numero_etudiant: numeroEtudiant, timestamp, signature });
}

beforeAll(async () => {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET doit être configuré pour les tests API.");
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const group = await db.query(
    "INSERT INTO GROUPE (nom, annee) VALUES ($1, 'test') RETURNING id",
    [`Groupe test ${suffix}`],
  );
  const groupId = group.rows[0].id;
  const otherGroup = await db.query(
    "INSERT INTO GROUPE (nom, annee) VALUES ($1, 'test') RETURNING id",
    [`Autre groupe ${suffix}`],
  );
  const otherGroupId = otherGroup.rows[0].id;
  const password = await bcrypt.hash("Test12345!", 10);
  const accounts = {};

  for (const [key, role, active] of [
    ["admin", "administrateur", true],
    ["teacher", "enseignant", true],
    ["studentA", "etudiant", true],
    ["studentB", "etudiant", true],
    ["studentOther", "etudiant", true],
    ["inactive", "etudiant", false],
  ]) {
    const result = await db.query(
      `INSERT INTO UTILISATEUR (nom, prenom, email, mot_de_passe_hache, role, actif)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [key, "Test", `${key}.${suffix}@test.invalid`, password, role, active],
    );
    accounts[key] = result.rows[0].id;
  }

  const teacher = await db.query(
    "INSERT INTO ENSEIGNANT (utilisateur_id, departement) VALUES ($1, 'Tests') RETURNING id",
    [accounts.teacher],
  );
  const studentA = await db.query(
    "INSERT INTO ETUDIANT (utilisateur_id, groupe_id, numero_etudiant) VALUES ($1, $2, $3) RETURNING id",
    [accounts.studentA, groupId, `TEST-A-${suffix}`],
  );
  const studentB = await db.query(
    "INSERT INTO ETUDIANT (utilisateur_id, groupe_id, numero_etudiant) VALUES ($1, $2, $3) RETURNING id",
    [accounts.studentB, groupId, `TEST-B-${suffix}`],
  );
  const studentOther = await db.query(
    "INSERT INTO ETUDIANT (utilisateur_id, groupe_id, numero_etudiant) VALUES ($1, $2, $3) RETURNING id",
    [accounts.studentOther, otherGroupId, `TEST-OTHER-${suffix}`],
  );
  const course = await db.query(
    "INSERT INTO COURS (code, intitule, enseignant_id, groupe_id) VALUES ($1, 'Cours de test API', $2, $3) RETURNING id",
    [`TEST-${suffix}`, teacher.rows[0].id, groupId],
  );
  const attendanceSession = await db.query(
    `WITH times AS (
       SELECT NOW() + INTERVAL '5 minutes' AS start_at,
              NOW() + INTERVAL '65 minutes' AS end_at
     )
     INSERT INTO SEANCE (cours_id, date_seance, heure_debut, heure_fin, salle)
     SELECT $1, start_at::DATE, start_at::TIME, end_at::TIME, 'T-01' FROM times
     RETURNING id`,
    [course.rows[0].id],
  );
  const lateSession = await db.query(
    `WITH times AS (
       SELECT NOW() - INTERVAL '20 minutes' AS start_at,
              NOW() + INTERVAL '40 minutes' AS end_at
     )
     INSERT INTO SEANCE (cours_id, date_seance, heure_debut, heure_fin, salle)
     SELECT $1, start_at::DATE, start_at::TIME, end_at::TIME, 'T-01' FROM times
     RETURNING id`,
    [course.rows[0].id],
  );
  const absenceSession = await db.query(
    `INSERT INTO SEANCE (cours_id, date_seance, heure_debut, heure_fin, salle, appel_valide)
     VALUES ($1, CURRENT_DATE - 1, '10:00', '11:00', 'T-01', TRUE) RETURNING id`,
    [course.rows[0].id],
  );
  const refusalSession = await db.query(
    `INSERT INTO SEANCE (cours_id, date_seance, heure_debut, heure_fin, salle, appel_valide)
     VALUES ($1, CURRENT_DATE - 2, '12:00', '13:00', 'T-01', TRUE) RETURNING id`,
    [course.rows[0].id],
  );
  const absentPresence = await db.query(
    "INSERT INTO PRESENCE (seance_id, etudiant_id, statut) VALUES ($1, $2, 'absent') RETURNING id",
    [absenceSession.rows[0].id, studentA.rows[0].id],
  );
  await db.query(
    "INSERT INTO PRESENCE (seance_id, etudiant_id, statut) VALUES ($1, $2, 'present')",
    [absenceSession.rows[0].id, studentB.rows[0].id],
  );
  const presentPresence = await db.query(
    "SELECT id FROM PRESENCE WHERE seance_id = $1 AND etudiant_id = $2",
    [absenceSession.rows[0].id, studentB.rows[0].id],
  );
  const refusalPresence = await db.query(
    "INSERT INTO PRESENCE (seance_id, etudiant_id, statut) VALUES ($1, $2, 'absent') RETURNING id",
    [refusalSession.rows[0].id, studentB.rows[0].id],
  );

  fixture = {
    accounts,
    groupId,
    otherGroupId,
    studentAId: studentA.rows[0].id,
    studentBId: studentB.rows[0].id,
    studentOtherId: studentOther.rows[0].id,
    studentANumber: `TEST-A-${suffix}`,
    studentBNumber: `TEST-B-${suffix}`,
    studentOtherNumber: `TEST-OTHER-${suffix}`,
    courseId: course.rows[0].id,
    attendanceSessionId: attendanceSession.rows[0].id,
    lateSessionId: lateSession.rows[0].id,
    absenceSessionId: absenceSession.rows[0].id,
    absentPresenceId: absentPresence.rows[0].id,
    presentPresenceId: presentPresence.rows[0].id,
    refusalPresenceId: refusalPresence.rows[0].id,
    adminToken: token(accounts.admin, "administrateur"),
    teacherToken: token(accounts.teacher, "enseignant"),
    studentAToken: token(accounts.studentA, "etudiant"),
    studentBToken: token(accounts.studentB, "etudiant"),
    inactiveToken: token(accounts.inactive, "etudiant"),
  };
});

afterAll(async () => {
  if (fixture) {
    const files = await db.query(
      "SELECT fichier FROM JUSTIFICATIF WHERE presence_id = ANY($1::INTEGER[])",
      [[fixture.absentPresenceId, fixture.refusalPresenceId]],
    );
    await Promise.all(files.rows.map((row) =>
      fs.unlink(`${uploadDirectory}\\${row.fichier}`).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      }),
    ));
    await db.query("DELETE FROM COURS WHERE id = $1", [fixture.courseId]);
    await db.query("DELETE FROM ETUDIANT WHERE id = ANY($1::INTEGER[])", [[fixture.studentAId, fixture.studentBId, fixture.studentOtherId]]);
    await db.query("DELETE FROM ENSEIGNANT WHERE utilisateur_id = $1", [fixture.accounts.teacher]);
    await db.query("DELETE FROM UTILISATEUR WHERE id = ANY($1::INTEGER[])", [Object.values(fixture.accounts)]);
    await db.query("DELETE FROM GROUPE WHERE id = ANY($1::INTEGER[])", [[fixture.groupId, fixture.otherGroupId]]);
  }
  await db.pool.end();
});

describe("API d’authentification et de gestion des présences", () => {
  test("connecte un compte actif et refuse un compte désactivé", async () => {
    const active = await request(app)
      .post("/api/auth/login")
      .send({ email: "unknown@test.invalid", mot_de_passe: "Test12345!" });
    expect(active.status).toBe(401);

    const account = await db.query("SELECT email FROM UTILISATEUR WHERE id = $1", [fixture.accounts.studentA]);
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: account.rows[0].email, mot_de_passe: "Test12345!" });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();
    expect(login.body.utilisateur.role).toBe("etudiant");
    expect(jwt.verify(login.body.token, process.env.JWT_SECRET)).toEqual(expect.objectContaining({
      id: fixture.accounts.studentA,
      role: "etudiant",
    }));

    const inactive = await db.query("SELECT email FROM UTILISATEUR WHERE id = $1", [fixture.accounts.inactive]);
    const denied = await request(app)
      .post("/api/auth/login")
      .send({ email: inactive.rows[0].email, mot_de_passe: "Test12345!" });
    expect(denied.status).toBe(403);
    expect(denied.body.message).toBe("Compte désactivé.");
    const inactiveSession = await request(app)
      .get("/api/etudiants/moi/profil")
      .set(bearer(fixture.inactiveToken));
    expect(inactiveSession.status).toBe(403);
    expect(inactiveSession.body.message).toBe("Compte désactivé.");
  });

  test("inscrit les étudiants, crée leur QR et bloque les enseignants avant validation", async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    const studentEmail = `new.student.${suffix}@test.invalid`;
    const rolledBackStudentEmail = `rolled.back.student.${suffix}@test.invalid`;
    const teacherEmail = `new.teacher.${suffix}@test.invalid`;
    const password = "NouveauCompte123!";
    try {
      const groups = await request(app).get("/api/auth/inscription/groupes");
      expect(groups.status).toBe(200);
      expect(groups.body.groupes).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: fixture.groupId, nom: expect.stringContaining("Groupe test") }),
      ]));
      expect(groups.body.groupes[0]).not.toHaveProperty("nombre_etudiants");

      const administratorSignup = await request(app)
        .post("/api/auth/inscription")
        .send({
          nom: "Compte", prenom: "Interdit", email: `admin.${suffix}@test.invalid`,
          mot_de_passe: password, role: "administrateur",
        });
      expect(administratorSignup.status).toBe(400);

      const studentSignup = await request(app)
        .post("/api/auth/register")
        .send({
          nom: "Élève", prenom: "Nouveau", email: studentEmail, mot_de_passe: password,
          role: "etudiant", groupe_id: fixture.groupId, numero_etudiant: `OFF-${suffix}`,
        });
      expect(studentSignup.status).toBe(201);
      expect(studentSignup.body.utilisateur.statut_validation).toBe("valide");
      expect(studentSignup.body.utilisateur.actif).toBe(true);
      const student = await db.query(
        `SELECT et.numero_etudiant, et.qr_token, u.id
         FROM ETUDIANT et JOIN UTILISATEUR u ON u.id = et.utilisateur_id
         WHERE u.email = $1`,
        [studentEmail],
      );
      expect(student.rowCount).toBe(1);
      expect(student.rows[0].qr_token).toBeTruthy();

      const rolledBackSignup = await request(app)
        .post("/api/auth/register")
        .send({
          nom: "Élève", prenom: "Annulé", email: rolledBackStudentEmail, mot_de_passe: password,
          role: "etudiant", groupe_id: fixture.groupId, numero_etudiant: `OFF-${suffix}`,
        });
      expect(rolledBackSignup.status).toBe(409);
      const rolledBackUser = await db.query(
        "SELECT id FROM UTILISATEUR WHERE email = $1",
        [rolledBackStudentEmail],
      );
      expect(rolledBackUser.rowCount).toBe(0);

      const studentLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: studentEmail, mot_de_passe: password });
      expect(studentLogin.status).toBe(200);
      const card = await request(app)
        .get("/api/etudiants/moi/qr-token")
        .set(bearer(studentLogin.body.token));
      expect(card.status).toBe(200);
      expect(card.headers["cache-control"]).toContain("no-store");
      const qrPayload = JSON.parse(card.body.jeton);
      expect(qrPayload).toEqual(expect.objectContaining({
        numero_etudiant: `OFF-${suffix}`,
        signature: expect.any(String),
      }));

      const teacherSignup = await request(app)
        .post("/api/auth/inscription")
        .send({
          nom: "Enseignant", prenom: "Nouveau", email: teacherEmail, mot_de_passe: password,
          role: "enseignant", departement: "Informatique",
        });
      expect(teacherSignup.status).toBe(201);
      expect(teacherSignup.body.utilisateur.statut_validation).toBe("en_attente");
      expect(teacherSignup.body.utilisateur.actif).toBe(false);
      expect(teacherSignup.body.message).toBe(
        "Votre demande de compte enseignant a bien été enregistrée et est en attente de validation par l'administration.",
      );
      const teacherId = teacherSignup.body.utilisateur.id;
      const teacherLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: teacherEmail, mot_de_passe: password });
      expect(teacherLogin.status).toBe(403);
      expect(teacherLogin.body.message).toContain("attente de validation");

      const studentCannotValidate = await request(app)
        .patch(`/api/utilisateurs/${teacherId}/validation`)
        .set(bearer(studentLogin.body.token));
      expect(studentCannotValidate.status).toBe(403);
      const validated = await request(app)
        .patch(`/api/utilisateurs/${teacherId}/validation`)
        .set(bearer(fixture.adminToken));
      expect(validated.status).toBe(200);
      expect(validated.body.utilisateur.statut_validation).toBe("valide");
      expect(validated.body.utilisateur.actif).toBe(true);
      expect((await request(app)
        .post("/api/auth/login")
        .send({ email: teacherEmail, mot_de_passe: password })).status).toBe(200);

      const duplicate = await request(app)
        .post("/api/auth/inscription")
        .send({
          nom: "Élève", prenom: "Nouveau", email: studentEmail, mot_de_passe: password,
          role: "etudiant", groupe_id: fixture.groupId, numero_etudiant: `OFF-${suffix}`,
        });
      expect(duplicate.status).toBe(409);
    } finally {
      await db.query(
        "DELETE FROM UTILISATEUR WHERE email = ANY($1::TEXT[])",
        [[studentEmail, rolledBackStudentEmail, teacherEmail]],
      );
    }
  });

  test("protège les ressources par authentification et rôle", async () => {
    expect((await request(app).get("/api/cours")).status).toBe(401);
    expect((await request(app).get("/api/cours").set(bearer(fixture.studentAToken))).status).toBe(403);
    expect((await request(app).get("/api/utilisateurs").set(bearer(fixture.studentAToken))).status).toBe(403);
    expect((await request(app).get("/api/groupes").set(bearer(fixture.teacherToken))).status).toBe(403);
    expect((await request(app).get("/api/cours").set(bearer(fixture.adminToken))).status).toBe(200);
    expect((await request(app).get("/api/seances").set(bearer(fixture.teacherToken))).status).toBe(403);
    expect((await request(app).get("/api/justificatifs").set(bearer(fixture.studentAToken))).status).toBe(403);
    expect((await request(app).post("/api/utilisateurs").send({})).status).toBe(401);
    expect((await request(app).post("/api/utilisateurs").set(bearer(fixture.teacherToken)).send({})).status).toBe(403);

    const forgedRole = token(fixture.accounts.studentA, "administrateur");
    expect((await request(app).get("/api/utilisateurs").set(bearer(forgedRole))).status).toBe(403);
    expect((await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/appel`)
      .set(bearer(fixture.studentAToken))
      .send({ presences: [] })).status).toBe(403);

    const courses = await request(app).get("/api/cours").set(bearer(fixture.teacherToken));
    expect(courses.status).toBe(200);
    expect(courses.body.cours.some((item) => item.id === fixture.courseId)).toBe(true);

    const roster = await request(app)
      .get(`/api/seances/${fixture.attendanceSessionId}/etudiants`)
      .set(bearer(fixture.teacherToken));
    const expectedDate = await db.query(
      "SELECT TO_CHAR(date_seance, 'YYYY-MM-DD') AS date_seance FROM SEANCE WHERE id = $1",
      [fixture.attendanceSessionId],
    );
    expect(roster.status).toBe(200);
    expect(roster.body.seance.date_seance).toBe(expectedDate.rows[0].date_seance);
  });

  test("expose le profil selon le compte et permet le changement sécurisé du mot de passe", async () => {
    const studentProfile = await request(app)
      .get("/api/auth/profil")
      .set(bearer(fixture.studentAToken));
    expect(studentProfile.status).toBe(200);
    expect(studentProfile.body.utilisateur).toEqual(expect.objectContaining({
      numero_etudiant: fixture.studentANumber,
      groupe_nom: expect.any(String),
    }));

    const teacherProfile = await request(app)
      .get("/api/auth/profil")
      .set(bearer(fixture.teacherToken));
    expect(teacherProfile.status).toBe(200);
    expect(teacherProfile.body.utilisateur.departement).toBe("Tests");

    const invalidOldPassword = await request(app)
      .patch("/api/auth/mot-de-passe")
      .set(bearer(fixture.studentAToken))
      .send({ ancien_mot_de_passe: "Incorrecte!", nouveau_mot_de_passe: "Nouveau123!" });
    expect(invalidOldPassword.status).toBe(400);

    const changed = await request(app)
      .patch("/api/auth/mot-de-passe")
      .set(bearer(fixture.studentAToken))
      .send({ ancien_mot_de_passe: "Test12345!", nouveau_mot_de_passe: "Nouveau123!" });
    expect(changed.status).toBe(200);
    expect((await request(app)
      .post("/api/auth/login")
      .send({ email: studentProfile.body.utilisateur.email, mot_de_passe: "Nouveau123!" })).status).toBe(200);

    const restored = await request(app)
      .patch("/api/auth/mot-de-passe")
      .set(bearer(fixture.studentAToken))
      .send({ ancien_mot_de_passe: "Nouveau123!", nouveau_mot_de_passe: "Test12345!" });
    expect(restored.status).toBe(200);
  });

  test("scanne le QR d’un étudiant du groupe et refuse les codes inconnus", async () => {
    const profile = await request(app)
      .get("/api/etudiants/moi/profil")
      .set(bearer(fixture.studentAToken));
    expect(profile.status).toBe(200);
    expect(profile.body.etudiant.numero_etudiant).toMatch(/^TEST-A-/);
    expect(profile.body.etudiant.actif).toBe(true);

    const badge = await request(app)
      .get("/api/etudiants/moi/qr-token")
      .set(bearer(fixture.studentAToken));
    expect(badge.status).toBe(200);
    const payload = JSON.parse(badge.body.jeton);
    expect(payload).toEqual(expect.objectContaining({
      numero_etudiant: fixture.studentANumber,
      timestamp: expect.any(Number),
      signature: expect.stringMatching(/^[0-9a-f]{64}$/i),
    }));
    expect(badge.body.jeton).toBe(signedQr(payload.numero_etudiant, payload.timestamp));
    expect(badge.body.expire_a).toBe(payload.timestamp + 30_000);
    expect(badge.headers["cache-control"]).toContain("no-store");
    const refreshedBadge = await request(app)
      .get("/api/etudiants/moi/qr-token")
      .set(bearer(fixture.studentAToken));
    expect(JSON.parse(refreshedBadge.body.jeton).timestamp).toBeGreaterThanOrEqual(payload.timestamp);

    const firstScan = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ jeton: badge.body.jeton });
    expect(firstScan.status).toBe(200);
    expect(firstScan.body.etudiant.etudiant_id).toBe(fixture.studentAId);
    expect(firstScan.body.statut).toBe("present");
    expect(firstScan.body.deja_scanne).toBe(false);
    expect(firstScan.body.deja_scane).toBe(false);
    const rosterWithStart = await request(app)
      .get(`/api/seances/${fixture.attendanceSessionId}/etudiants`)
      .set(bearer(fixture.teacherToken));
    expect(rosterWithStart.body.etudiants.find((student) => student.etudiant_id === fixture.studentAId))
      .toEqual(expect.objectContaining({
        heure_debut: expect.any(String),
        etat_pointage: "en_attente_fin",
      }));
    const liveStatus = await request(app)
      .get("/api/etudiants/moi/presence-recente")
      .set(bearer(fixture.studentAToken));
    expect(liveStatus.status).toBe(200);
    expect(liveStatus.body.presence.statut).toBe("present");
    expect(liveStatus.body.presence.cours_intitule).toBe("Cours de test API");
    expect(liveStatus.body.presence.heure_debut).toMatch(/^\d{2}:\d{2}$/);

    await db.query(
      "UPDATE SEANCE SET fin_ouverture_avant_minutes = 180 WHERE id = $1",
      [fixture.attendanceSessionId],
    );
    const finishScan = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ numero_etudiant: fixture.studentANumber });
    expect(finishScan.status).toBe(200);
    expect(finishScan.body.phase).toBe("fin");
    expect(finishScan.body.statut).toBe("depart_anticipe");
    expect(finishScan.body.heure_fin).toMatch(/^\d{2}:\d{2}$/);
    const repeatedFinish = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ numero_etudiant: fixture.studentANumber });
    expect(repeatedFinish.status).toBe(200);
    expect(repeatedFinish.body.deja_scanne).toBe(true);
    expect(repeatedFinish.body.phase).toBe("fin");

    const rawNumberScan = await request(app)
      .post(`/api/seances/${fixture.lateSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ numero_etudiant: fixture.studentBNumber });
    expect(rawNumberScan.status).toBe(200);
    expect(rawNumberScan.body.statut).toBe("retard");
    expect(rawNumberScan.body.deja_scane).toBe(false);

    const repeatedScan = await request(app)
      .post(`/api/seances/${fixture.lateSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ numero_etudiant: fixture.studentBNumber });
    expect(repeatedScan.status).toBe(200);
    expect(repeatedScan.body.deja_scanne).toBe(true);
    expect(repeatedScan.body.deja_scane).toBe(true);
    expect(repeatedScan.body.heure_scan).toMatch(/^\d{2}:\d{2}$/);

    const invalidCode = await request(app)
      .post(`/api/seances/${fixture.lateSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ numero_etudiant: "UNKNOWN-STUDENT" });
    expect(invalidCode.status).toBe(404);

    const invalidQr = await request(app)
      .post(`/api/seances/${fixture.lateSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ jeton: "00000000-0000-4000-8000-000000000000" });
    expect(invalidQr.status).toBe(400);

    const expiredTimestamp = Date.now() - 36_000;
    const expiredQr = await request(app)
      .post(`/api/seances/${fixture.lateSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ jeton: signedQr(fixture.studentANumber, expiredTimestamp) });
    expect(expiredQr.status).toBe(400);
    expect(expiredQr.body.message).toBe("QR Code expiré, veuillez rafraîchir la carte.");

    const wrongGroup = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ numero_etudiant: fixture.studentOtherNumber });
    expect(wrongGroup.status).toBe(400);
    expect(wrongGroup.body.message).toBe("Étudiant non inscrit dans ce groupe.");

    const forbidden = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/scanner`)
      .set(bearer(fixture.studentAToken))
      .send({ numero_etudiant: profile.body.etudiant.numero_etudiant });
    expect(forbidden.status).toBe(403);

  });

  test("valide l’appel en transaction et notifie une seule fois les absents", async () => {
    const attendance = [
      { etudiant_id: fixture.studentAId, statut: "depart_anticipe" },
      { etudiant_id: fixture.studentBId, statut: "absent" },
    ];
    const response = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/appel`)
      .set(bearer(fixture.teacherToken))
      .send({ presences: attendance });
    expect(response.status).toBe(200);

    const session = await db.query("SELECT appel_valide FROM SEANCE WHERE id = $1", [fixture.attendanceSessionId]);
    const notifications = await db.query(
      `SELECT COUNT(*)::INTEGER AS count FROM NOTIFICATION n
       JOIN PRESENCE p ON p.id = n.presence_id WHERE p.seance_id = $1`,
      [fixture.attendanceSessionId],
    );
    expect(session.rows[0].appel_valide).toBe(true);
    expect(notifications.rows[0].count).toBe(1);

    const scanAfterClose = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/scan`)
      .set(bearer(fixture.teacherToken))
      .send({ numero_etudiant: "TEST-A" });
    expect(scanAfterClose.status).toBe(409);

    const repeated = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/appel`)
      .set(bearer(fixture.teacherToken))
      .send({ presences: attendance });
    expect(repeated.status).toBe(200);
    const repeatedNotifications = await db.query(
      `SELECT COUNT(*)::INTEGER AS count FROM NOTIFICATION n
       JOIN PRESENCE p ON p.id = n.presence_id WHERE p.seance_id = $1`,
      [fixture.attendanceSessionId],
    );
    expect(repeatedNotifications.rows[0].count).toBe(1);

    const incomplete = await request(app)
      .post(`/api/seances/${fixture.attendanceSessionId}/appel`)
      .set(bearer(fixture.teacherToken))
      .send({ presences: attendance.slice(0, 1) });
    expect(incomplete.status).toBe(400);
  });

  test("filtre les absences de l’étudiant connecté et interdit l’accès aux autres", async () => {
    const response = await request(app)
      .get("/api/etudiants/moi/absences")
      .set(bearer(fixture.studentAToken));
    expect(response.status).toBe(200);
    expect(response.body.absences.some((item) => item.id === fixture.absentPresenceId)).toBe(true);
    expect(response.body.absences.every((item) => ["absent", "retard"].includes(item.statut))).toBe(true);
    const expectedDate = await db.query(
      `SELECT TO_CHAR(s.date_seance, 'YYYY-MM-DD') AS date_seance
       FROM PRESENCE p JOIN SEANCE s ON s.id = p.seance_id WHERE p.id = $1`,
      [fixture.absentPresenceId],
    );
    expect(response.body.absences.find((item) => item.id === fixture.absentPresenceId).date_seance)
      .toBe(expectedDate.rows[0].date_seance);
    const dashboard = await request(app)
      .get("/api/etudiants/moi/assiduite")
      .set(bearer(fixture.studentAToken));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.resume).toEqual(expect.objectContaining({
      nombre_seances: expect.any(Number),
      nombre_presents: expect.any(Number),
      nombre_retards: expect.any(Number),
      nombre_absences: expect.any(Number),
      taux_assiduite: expect.anything(),
    }));
    expect(dashboard.body.seances.length).toBeLessThanOrEqual(5);
    expect(dashboard.body.seances.every((item) => item.id)).toBe(true);
    expect((await request(app)
      .get("/api/etudiants/moi/assiduite")
      .set(bearer(fixture.teacherToken))).status).toBe(403);
    expect((await request(app)
      .get("/api/etudiants/moi/absences?date_debut=2026-99-99")
      .set(bearer(fixture.studentAToken))).status).toBe(400);
    expect((await request(app).get("/api/notifications").set(bearer(fixture.teacherToken))).status).toBe(403);
  });

  test("valide le dépôt de pièce, son accès et la décision administrative", async () => {
    const file = Buffer.from("%PDF-1.4\nTest attachment\n%%EOF");
    const invalidSignature = await request(app)
      .post(`/api/presences/${fixture.absentPresenceId}/justificatif`)
      .set(bearer(fixture.studentAToken))
      .field("motif", "Fichier incorrect")
      .attach("fichier", Buffer.from("not a pdf"), { filename: "piece.pdf", contentType: "application/pdf" });
    expect(invalidSignature.status).toBe(400);

    const oversized = await request(app)
      .post(`/api/presences/${fixture.absentPresenceId}/justificatif`)
      .set(bearer(fixture.studentAToken))
      .field("motif", "Fichier trop volumineux")
      .attach("fichier", Buffer.alloc(5 * 1024 * 1024 + 1), { filename: "piece.pdf", contentType: "application/pdf" });
    expect(oversized.status).toBe(413);

    const presentSubmission = await request(app)
      .post(`/api/presences/${fixture.presentPresenceId}/justificatif`)
      .set(bearer(fixture.studentBToken))
      .field("motif", "Justifier une présence")
      .attach("fichier", file, { filename: "piece.pdf", contentType: "application/pdf" });
    expect(presentSubmission.status).toBe(400);

    const denied = await request(app)
      .post(`/api/presences/${fixture.absentPresenceId}/justificatif`)
      .set(bearer(fixture.studentBToken))
      .field("motif", "Dépôt non autorisé")
      .attach("fichier", file, { filename: "piece.pdf", contentType: "application/pdf" });
    expect(denied.status).toBe(404);

    const created = await request(app)
      .post(`/api/presences/${fixture.absentPresenceId}/justificatif`)
      .set(bearer(fixture.studentAToken))
      .field("motif", "Consultation médicale")
      .attach("fichier", file, { filename: "piece.pdf", contentType: "application/pdf" });
    expect(created.status).toBe(201);
    const justificatifId = created.body.justificatif.id;

    const pendingList = await request(app)
      .get("/api/justificatifs?statut=en_examen")
      .set(bearer(fixture.adminToken));
    expect(pendingList.status).toBe(200);
    expect(pendingList.body.justificatifs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: justificatifId,
        groupe: expect.any(String),
        numero_etudiant: fixture.studentANumber,
        statut: "en_examen",
        traite_par_nom: null,
      }),
    ]));
    expect((await request(app)
      .get("/api/justificatifs?statut=invalid")
      .set(bearer(fixture.adminToken))).status).toBe(400);
    expect((await request(app)
      .patch(`/api/justificatifs/${justificatifId}`)
      .set(bearer(fixture.adminToken))
      .send({ statut: "refuse", commentaire: " " })).status).toBe(400);

    expect((await request(app)
      .get(`/api/justificatifs/${justificatifId}/fichier`)
      .set(bearer(fixture.studentBToken))).status).toBe(403);
    expect((await request(app)
      .get(`/api/justificatifs/${justificatifId}/fichier`)
      .set(bearer(fixture.teacherToken))).status).toBe(403);
    expect((await request(app)
      .get(`/api/justificatifs/${justificatifId}/fichier`)
      .set(bearer(fixture.studentAToken))).status).toBe(200);
    expect((await request(app)
      .get(`/api/justificatifs/${justificatifId}/fichier`)
      .set(bearer(fixture.adminToken))).status).toBe(200);

    const decision = await request(app)
      .patch(`/api/justificatifs/${justificatifId}`)
      .set(bearer(fixture.adminToken))
      .send({ statut: "accepte", commentaire: "Pièce vérifiée." });
    expect(decision.status).toBe(200);
    expect(decision.body.justificatif.statut).toBe("accepte");
    expect(decision.body.justificatif.traite_par).toBe(fixture.accounts.admin);
    const acceptedList = await request(app)
      .get("/api/justificatifs?statut=accepte")
      .set(bearer(fixture.adminToken));
    expect(acceptedList.body.justificatifs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: justificatifId,
        traite_par_nom: "Test admin",
        date_decision: expect.any(String),
      }),
    ]));
    expect((await request(app)
      .get("/api/justificatifs?statut=en_examen")
      .set(bearer(fixture.adminToken))).body.justificatifs).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: justificatifId })]),
    );
    const acceptedAttendance = await request(app)
      .get("/api/etudiants/moi/assiduite")
      .set(bearer(fixture.studentAToken));
    expect(acceptedAttendance.body.resume).toEqual(expect.objectContaining({
      nombre_seances: 2,
      nombre_presents: 0,
      nombre_depart_anticipes: 1,
      nombre_absences_justifiees: 1,
      nombre_absences_injustifiees: 0,
    }));
    expect(Number(acceptedAttendance.body.resume.taux_assiduite)).toBe(100);
    const studentAbsences = await request(app)
      .get("/api/etudiants/moi/absences")
      .set(bearer(fixture.studentAToken));
    expect(studentAbsences.body.absences.find((item) => item.id === fixture.absentPresenceId))
      .toEqual(expect.objectContaining({
        justificatif_motif: "Consultation médicale",
        justificatif_fichier: expect.stringMatching(/\.pdf$/),
        justificatif_commentaire: "Pièce vérifiée.",
        justificatif_date_depot: expect.any(String),
        justificatif_date_decision: expect.any(String),
      }));

    const refusalSubmission = await request(app)
      .post(`/api/presences/${fixture.refusalPresenceId}/justificatif`)
      .set(bearer(fixture.studentBToken))
      .field("motif", "Incident de transport")
      .attach("fichier", file, { filename: "piece.pdf", contentType: "application/pdf" });
    expect(refusalSubmission.status).toBe(201);
    const refusalDecision = await request(app)
      .patch(`/api/justificatifs/${refusalSubmission.body.justificatif.id}`)
      .set(bearer(fixture.adminToken))
      .send({ statut: "refuse", commentaire: "Le justificatif ne couvre pas la séance." });
    expect(refusalDecision.status).toBe(200);
    expect(refusalDecision.body.justificatif.statut).toBe("refuse");
    const refusedAttendance = await request(app)
      .get("/api/etudiants/moi/assiduite")
      .set(bearer(fixture.studentBToken));
    expect(refusedAttendance.body.resume).toEqual(expect.objectContaining({
      nombre_seances: 3,
      nombre_presents: 1,
      nombre_absences_justifiees: 0,
      nombre_absences_injustifiees: 2,
    }));
    expect(Number(refusedAttendance.body.resume.taux_assiduite)).toBe(33.3);
    const refusedList = await request(app)
      .get("/api/justificatifs?statut=refuse")
      .set(bearer(fixture.adminToken));
    expect(refusedList.body.justificatifs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: refusalSubmission.body.justificatif.id,
        traite_par_nom: "Test admin",
        commentaire: "Le justificatif ne couvre pas la séance.",
      }),
    ]));

    const duplicate = await request(app)
      .post(`/api/presences/${fixture.absentPresenceId}/justificatif`)
      .set(bearer(fixture.studentAToken))
      .field("motif", "Deuxième dépôt")
      .attach("fichier", file, { filename: "piece.pdf", contentType: "application/pdf" });
    expect(duplicate.status).toBe(409);
  });

  test("administre utilisateurs, groupes, notifications et statistiques", async () => {
    const groups = await request(app).get("/api/groupes").set(bearer(fixture.adminToken));
    expect(groups.status).toBe(200);
    expect(groups.body.groupes.some((group) => group.id === fixture.groupId)).toBe(true);

    let createdGroupId;
    let createdCourseId;
    let createdSessionId;
    try {
      const newGroup = await request(app)
        .post("/api/groupes")
        .set(bearer(fixture.adminToken))
        .send({ nom: `Pédagogie ${Date.now()}`, annee: "2026-2027" });
      expect(newGroup.status).toBe(201);
      createdGroupId = newGroup.body.groupe.id;

      const teacher = await db.query("SELECT id FROM ENSEIGNANT WHERE utilisateur_id = $1", [fixture.accounts.teacher]);
      const newCourse = await request(app)
        .post("/api/cours")
        .set(bearer(fixture.adminToken))
        .send({
          code: `PED-${Date.now()}`,
          intitule: "Cours de programmation pédagogique",
          enseignant_id: teacher.rows[0].id,
          groupe_id: createdGroupId,
        });
      expect(newCourse.status).toBe(201);
      createdCourseId = newCourse.body.cours.id;

      const date = await db.query("SELECT TO_CHAR(CURRENT_DATE + 10, 'YYYY-MM-DD') AS date_seance");
      const newSession = await request(app)
        .post("/api/seances")
        .set(bearer(fixture.adminToken))
        .send({
          cours_id: createdCourseId,
          date_seance: date.rows[0].date_seance,
          heure_debut: "14:00",
          heure_fin: "15:00",
          salle: "P-10",
        });
      expect(newSession.status).toBe(201);
      createdSessionId = newSession.body.seance.id;
      expect(newSession.body.seance).toEqual(expect.objectContaining({
        debut_ouverture_avant_minutes: 10,
        fin_ouverture_avant_minutes: 15,
        fin_fermeture_apres_minutes: 10,
      }));

      const invalidWindows = await request(app)
        .post("/api/seances")
        .set(bearer(fixture.adminToken))
        .send({
          cours_id: createdCourseId,
          date_seance: date.rows[0].date_seance,
          heure_debut: "16:00",
          heure_fin: "17:00",
          salle: "P-10",
          debut_fermeture_avant_fin_minutes: 5,
          fin_ouverture_avant_minutes: 15,
        });
      expect(invalidWindows.status).toBe(400);

      const listedSessions = await request(app).get("/api/seances").set(bearer(fixture.adminToken));
      expect(listedSessions.body.seances).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: createdSessionId, salle: "P-10" }),
      ]));
      expect((await request(app)
        .post("/api/groupes")
        .set(bearer(fixture.teacherToken))
        .send({ nom: "Interdit", annee: "2026" })).status).toBe(403);
    } finally {
      if (createdSessionId) await db.query("DELETE FROM SEANCE WHERE id = $1", [createdSessionId]);
      if (createdCourseId) await db.query("DELETE FROM COURS WHERE id = $1", [createdCourseId]);
      if (createdGroupId) await db.query("DELETE FROM GROUPE WHERE id = $1", [createdGroupId]);
    }

    const users = await request(app).get("/api/utilisateurs").set(bearer(fixture.adminToken));
    expect(users.status).toBe(200);
    expect(users.body.utilisateurs.some((user) => user.id === fixture.accounts.studentA)).toBe(true);

    const missingStudentFields = await request(app)
      .post("/api/utilisateurs")
      .set(bearer(fixture.adminToken))
      .send({ nom: "Nouveau", prenom: "Étudiant", email: `missing.student.${Date.now()}@test.invalid`, mot_de_passe: "Password123!", role: "etudiant" });
    expect(missingStudentFields.status).toBe(400);
    const missingTeacherFields = await request(app)
      .post("/api/utilisateurs")
      .set(bearer(fixture.adminToken))
      .send({ nom: "Nouveau", prenom: "Enseignant", email: `missing.teacher.${Date.now()}@test.invalid`, mot_de_passe: "Password123!", role: "enseignant" });
    expect(missingTeacherFields.status).toBe(400);

    const createdTeacher = await request(app)
      .post("/api/utilisateurs")
      .set(bearer(fixture.adminToken))
      .send({
        nom: "Enseignant",
        prenom: "Créé",
        email: `created.teacher.${Date.now()}@test.invalid`,
        mot_de_passe: "Password123!",
        role: "enseignant",
        departement: "Tests",
      });
    expect(createdTeacher.status).toBe(201);
    expect((await db.query("SELECT id FROM ENSEIGNANT WHERE utilisateur_id = $1", [createdTeacher.body.utilisateur.id])).rowCount).toBe(1);
    await db.query("DELETE FROM UTILISATEUR WHERE id = $1", [createdTeacher.body.utilisateur.id]);

    const createdUser = await request(app)
      .post("/api/utilisateurs")
      .set(bearer(fixture.adminToken))
      .send({
        nom: "Nouveau",
        prenom: "Compte",
        email: `created.${Date.now()}@test.invalid`,
        mot_de_passe: "Password123!",
        role: "etudiant",
        groupe_id: fixture.groupId,
        numero_etudiant: `CREATED-${Date.now()}`,
      });
    expect(createdUser.status).toBe(201);
    const createdProfile = await db.query(
      "SELECT id, qr_token FROM ETUDIANT WHERE utilisateur_id = $1",
      [createdUser.body.utilisateur.id],
    );
    expect(createdProfile.rowCount).toBe(1);
    expect(createdProfile.rows[0].qr_token).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
    const createdStudentToken = token(createdUser.body.utilisateur.id, "etudiant");
    const createdQr = await request(app)
      .get("/api/etudiants/moi/qr-token")
      .set(bearer(createdStudentToken));
    const repeatedQr = await request(app)
      .get("/api/etudiants/moi/qr-token")
      .set(bearer(createdStudentToken));
    const createdPayload = JSON.parse(createdQr.body.jeton);
    expect(createdPayload.numero_etudiant).toMatch(/^CREATED-/);
    expect(repeatedQr.body.expire_a).toBeGreaterThanOrEqual(createdQr.body.expire_a);
    const createdStudentScan = await request(app)
      .post(`/api/seances/${fixture.lateSessionId}/scanner`)
      .set(bearer(fixture.teacherToken))
      .send({ jeton: createdQr.body.jeton });
    expect(createdStudentScan.status).toBe(200);
    expect(createdStudentScan.body.etudiant.etudiant_id).toBe(createdProfile.rows[0].id);
    await db.query("DELETE FROM UTILISATEUR WHERE id = $1", [createdUser.body.utilisateur.id]);

    const notification = await db.query(
      "SELECT id FROM NOTIFICATION WHERE utilisateur_id = $1 ORDER BY id DESC LIMIT 1",
      [fixture.accounts.studentB],
    );
    expect(notification.rowCount).toBe(1);
    const unread = await request(app)
      .get("/api/notifications/non-lues/count")
      .set(bearer(fixture.studentBToken));
    expect(unread.status).toBe(200);
    expect(unread.body.count).toBe(1);
    const markAll = await request(app)
      .patch("/api/notifications/lues")
      .set(bearer(fixture.studentBToken));
    expect(markAll.status).toBe(200);
    expect(markAll.body.nombre_lues).toBe(1);
    expect((await request(app)
      .patch("/api/notifications/lues")
      .set(bearer(fixture.adminToken))).status).toBe(403);
    expect((await request(app)
      .patch(`/api/notifications/${notification.rows[0].id}/lue`)
      .set(bearer(fixture.studentAToken))).status).toBe(404);
    expect((await request(app)
      .patch(`/api/notifications/${notification.rows[0].id}/lue`)
      .set(bearer(fixture.studentBToken))).status).toBe(200);

    const stats = await request(app).get("/api/statistiques/presence").set(bearer(fixture.adminToken));
    expect(stats.status).toBe(200);
    expect(stats.body.statistiques.some((item) => item.cours_id === fixture.courseId)).toBe(true);
    expect(stats.body.resume).toEqual(expect.objectContaining({
      taux_presence_global: expect.anything(),
      taux_assiduite_global: expect.anything(),
      justificatifs_en_attente: expect.any(Number),
      effectifs_actifs: expect.any(Number),
    }));
    const courseStats = stats.body.statistiques.find((item) => item.cours_id === fixture.courseId);
    expect(courseStats).toEqual(expect.objectContaining({
      nombre_absences_justifiees: 1,
      nombre_absences_injustifiees: 2,
      nombre_depart_anticipes: 1,
    }));
    expect(Number(courseStats.taux_assiduite)).toBeCloseTo(50, 1);
    const matrix = await request(app)
      .get(`/api/statistiques/matrice?cours_id=${fixture.courseId}`)
      .set(bearer(fixture.adminToken));
    expect(matrix.status).toBe(200);
    expect(matrix.body.seances.length).toBeGreaterThan(0);
    expect(matrix.body.etudiants.find((student) => student.etudiant_id === fixture.studentAId)
      .presences[fixture.attendanceSessionId].statut).toBe("depart_anticipe");
    expect((await request(app)
      .get("/api/statistiques/matrice")
      .set(bearer(fixture.adminToken))).status).toBe(400);
    expect((await request(app)
      .get(`/api/statistiques/matrice?cours_id=${fixture.courseId}`)
      .set(bearer(fixture.teacherToken))).status).toBe(403);
  });

  test("désactive un compte sans effacer ses présences et bloque son accès API", async () => {
    const result = await request(app)
      .patch(`/api/utilisateurs/${fixture.accounts.teacher}/desactiver`)
      .set(bearer(fixture.adminToken));
    expect(result.status).toBe(200);
    expect((await db.query("SELECT id FROM PRESENCE WHERE id = $1", [fixture.absentPresenceId])).rowCount).toBe(1);
    expect((await request(app).get("/api/cours").set(bearer(fixture.teacherToken))).status).toBe(403);

    const reactivated = await request(app)
      .patch(`/api/utilisateurs/${fixture.accounts.teacher}/actif`)
      .set(bearer(fixture.adminToken))
      .send({ actif: true });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.utilisateur.actif).toBe(true);
    expect((await request(app).get("/api/cours").set(bearer(fixture.teacherToken))).status).toBe(200);
  });
});
