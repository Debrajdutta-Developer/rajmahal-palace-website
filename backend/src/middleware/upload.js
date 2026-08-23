/* ============================================================
   Payment-screenshot upload handling. Validates both the declared
   MIME type AND the file extension before accepting a file, and
   holds it in memory (not disk) so src/services/storage/ decides
   where it's actually persisted — local disk today, S3-compatible
   storage if configured. Multer never touches the filesystem here.
   ============================================================ */

const multer = require("multer");
const config = require("../config");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.upload.maxSizeBytes },
  fileFilter: (_req, file, cb) => {
    const path = require("path");
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeOk = config.upload.allowedMimeTypes.includes(file.mimetype);
    const extOk = config.upload.allowedExtensions.includes(ext);
    if (!mimeOk || !extOk) {
      return cb(new Error("Only image files (jpg, png, webp, heic) are accepted for payment screenshots."), false);
    }
    cb(null, true);
  }
});

/** Wraps multer's single-file middleware so multer errors become clean JSON, not a stack trace. */
function screenshotUpload(fieldName) {
  const inner = upload.single(fieldName);
  return (req, res, next) => {
    inner(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        const msg = err.code === "LIMIT_FILE_SIZE" ? "Screenshot is too large (max 8MB)." : err.message;
        return res.status(400).json({ error: msg });
      }
      if (err) return res.status(400).json({ error: err.message });
      next();
    });
  };
}

module.exports = { screenshotUpload };
