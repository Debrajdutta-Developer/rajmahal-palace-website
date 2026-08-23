const config = require("../../config");
const LocalStorageProvider = require("./LocalStorageProvider");
const S3CompatibleStorageProvider = require("./S3CompatibleStorageProvider");

let instance = null;

function getStorageProvider() {
  if (instance) return instance;

  if (config.future.storageEndpoint && config.future.storageBucket && config.future.storageAccessKey && config.future.storageSecretKey) {
    console.log("✓ using S3CompatibleStorageProvider (UNTESTED end-to-end in this environment — verify against your real bucket)");
    instance = new S3CompatibleStorageProvider({
      endpoint: config.future.storageEndpoint,
      bucket: config.future.storageBucket,
      accessKeyId: config.future.storageAccessKey,
      secretAccessKey: config.future.storageSecretKey
    });
  } else {
    instance = new LocalStorageProvider(config.paths.uploadDir);
  }
  return instance;
}

/** Test-only: force a specific provider instance (used by tests to avoid singleton bleed between test files). */
function _setStorageProviderForTests(provider) {
  instance = provider;
}

module.exports = { getStorageProvider, _setStorageProviderForTests };
