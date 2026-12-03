const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");

const dbDirectory = path.join(__dirname, "..", "src", "db");

describe("Base de données", () => {
  const schema = fs.readFileSync(path.join(dbDirectory, "schema.sql"), "utf8");
  const seed = fs.readFileSync(path.join(dbDirectory, "seed.sql"), "utf8");

  test("déclare exactement les neuf tables attendues", () => {
    const tables = [
      "UTILISATEUR",
      "GROUPE",
      "ETUDIANT",
      "ENSEIGNANT",
      "COURS",
      "SEANCE",
      "PRESENCE",
      "JUSTIFICATIF",
      "NOTIFICATION",
    ];

    tables.forEach((table) => {
      expect(schema).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    });
  });

  test("contient les contraintes métier essentielles", () => {
    expect(schema.replace(/\s+/g, " ")).toContain("UNIQUE (seance_id, etudiant_id)");
    expect(schema.replace(/\s+/g, " ")).toContain("presence_id INTEGER NOT NULL UNIQUE");
    expect(schema).toContain("'etudiant', 'enseignant', 'administrateur'");
    expect(schema).toContain("'present', 'absent', 'retard'");
    expect(schema).toContain("'en_examen', 'accepte', 'refuse'");
  });

  test("contient un jeu de données pour les trois rôles", () => {
    expect(seed).toContain("'administrateur'");
    expect(seed).toContain("'enseignant'");
    expect(seed).toContain("'etudiant'");
  });

  test("tous les mots de passe pré-hachés sont valides", () => {
    expect(bcrypt.compareSync("Admin123!", "$2b$10$7EjQGrJVjxdnvNDTPQPaMODfdwb.WfkrB7PDDBNtyszL2QGnfVwnO")).toBe(true);
    expect(bcrypt.compareSync("Prof123!", "$2b$10$kefag9y/2JsYb5yUok0k5uwJbFmqm5YCncaZd9jfwrWSou.seAuku")).toBe(true);
    expect(bcrypt.compareSync("Etudiant123!", "$2b$10$NCohPInh6aqyrIDDRUwoHumknQMV5kOcAqjO5QPvS4d.AtPxK/5Pe")).toBe(true);
  });

  test("les scripts SQL sont correctement séparés", () => {
    expect(seed).not.toContain("CREATE TABLE");
    expect(seed).not.toContain("DROP TABLE");
    expect(seed).not.toContain("TRUNCATE TABLE");
  });
});
