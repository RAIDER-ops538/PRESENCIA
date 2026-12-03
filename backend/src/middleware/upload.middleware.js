const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");

const uploadDirectory = path.resolve(__dirname, "..", "..", "uploads");
fs.mkdirSync(uploadDirectory, { recursive: true });

const extensions = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => callback(null, `${crypto.randomUUID()}${extensions[file.mimetype] || ""}`),
});

const uploadJustificatif = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!extensions[file.mimetype]) {
      const error = new Error("Format de fichier refusé. Utilisez un PDF, JPG ou PNG.");
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
}).single("fichier");

module.exports = { uploadJustificatif, uploadDirectory };
