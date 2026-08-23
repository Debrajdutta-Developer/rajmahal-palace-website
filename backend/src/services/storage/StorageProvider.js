/* ============================================================
   Storage provider interface. Two implementations: Local (real,
   used today) and S3Compatible (real signing logic, NOT tested
   end-to-end — see S3CompatibleStorageProvider.js header for why).

   Payment screenshots are always private: nothing in this
   interface has a "get a public URL" method on purpose.
   ============================================================ */

class StorageProvider {
  /** @returns {Promise<{key: string}>} */
  async upload(_key, _buffer, _contentType) { throw new Error("not implemented"); }
  /** @returns {Promise<{buffer: Buffer, contentType: string} | null>} */
  async download(_key) { throw new Error("not implemented"); }
  async delete(_key) { throw new Error("not implemented"); }
}

module.exports = StorageProvider;
