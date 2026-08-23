const fs = require("fs");
const path = require("path");
const StorageProvider = require("./StorageProvider");

const EXT_TO_MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".heic": "image/heic", ".heif": "image/heif" };

class LocalStorageProvider extends StorageProvider {
  constructor(baseDir) {
    super();
    this.baseDir = baseDir;
    fs.mkdirSync(baseDir, { recursive: true });
  }

  #resolve(key) {
    // Reject anything that could escape baseDir (defense in depth — keys are
    // server-generated random filenames anyway, never user input, but this
    // makes that assumption unnecessary to rely on).
    const resolved = path.resolve(this.baseDir, key);
    if (!resolved.startsWith(path.resolve(this.baseDir))) throw new Error("Invalid storage key.");
    return resolved;
  }

  async upload(key, buffer, _contentType) {
    fs.writeFileSync(this.#resolve(key), buffer);
    return { key };
  }

  async download(key) {
    const filePath = this.#resolve(key);
    if (!fs.existsSync(filePath)) return null;
    const buffer = fs.readFileSync(filePath);
    const contentType = EXT_TO_MIME[path.extname(key).toLowerCase()] || "application/octet-stream";
    return { buffer, contentType };
  }

  async delete(key) {
    const filePath = this.#resolve(key);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
}

module.exports = LocalStorageProvider;
