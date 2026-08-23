/* ============================================================
   S3-compatible object storage provider.

   HONESTY NOTE: the AWS Signature Version 4 signing logic below
   (`signRequestV4`) is real — implements the actual algorithm from
   AWS's documentation using only Node's built-in `crypto`, no SDK.
   It's unit tested for the properties a correct implementation must
   have (deterministic, sensitive to every input) — see
   tests/unit.test.js. What is NOT tested: an actual HTTP round-trip
   to a real S3-compatible endpoint, because this sandbox has no
   network access and no bucket credentials. If you configure
   STORAGE_ENDPOINT/STORAGE_BUCKET/STORAGE_ACCESS_KEY/STORAGE_SECRET_KEY
   and this doesn't work first try against your real provider, that
   is expected — test it against your actual bucket before trusting
   it in production, the way you'd test any new integration.
   ============================================================ */

const crypto = require("crypto");
const StorageProvider = require("./StorageProvider");

function hmac(key, data) {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}
function sha256Hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * Signs a request per AWS Signature Version 4. Pure function — no I/O —
 * so it can be unit tested without a network call. Returns the headers
 * to send with the request, including Authorization.
 */
function signRequestV4({ method, host, path: urlPath, region, service, accessKeyId, secretAccessKey, payload, extraHeaders = {} }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);

  const payloadHash = sha256Hex(payload || Buffer.alloc(0));
  const headers = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...extraHeaders
  };
  const sortedHeaderKeys = Object.keys(headers).map((k) => k.toLowerCase()).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${String(headers[Object.keys(headers).find((h) => h.toLowerCase() === k)]).trim()}\n`).join("");
  const signedHeaders = sortedHeaderKeys.join(";");

  const canonicalRequest = [method, urlPath, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmac(kSigning, stringToSign).toString("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { ...headers, Authorization: authorization };
}

class S3CompatibleStorageProvider extends StorageProvider {
  constructor({ endpoint, bucket, region = "auto", accessKeyId, secretAccessKey }) {
    super();
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
      throw new Error("S3CompatibleStorageProvider requires endpoint, bucket, accessKeyId, and secretAccessKey.");
    }
    this.endpoint = endpoint.replace(/\/$/, "");
    this.bucket = bucket;
    this.region = region;
    this.accessKeyId = accessKeyId;
    this.secretAccessKey = secretAccessKey;
  }

  #urlFor(key) {
    const host = new URL(this.endpoint).host;
    return { host, path: `/${this.bucket}/${key}`, url: `${this.endpoint}/${this.bucket}/${key}` };
  }

  async upload(key, buffer, contentType) {
    const { host, path: urlPath, url } = this.#urlFor(key);
    const headers = signRequestV4({
      method: "PUT", host, path: urlPath, region: this.region, service: "s3",
      accessKeyId: this.accessKeyId, secretAccessKey: this.secretAccessKey,
      payload: buffer, extraHeaders: { "content-type": contentType || "application/octet-stream" }
    });
    const res = await fetch(url, { method: "PUT", headers, body: buffer });
    if (!res.ok) throw new Error(`S3 upload failed: ${res.status} ${await res.text().catch(() => "")}`);
    return { key };
  }

  async download(key) {
    const { host, path: urlPath, url } = this.#urlFor(key);
    const headers = signRequestV4({
      method: "GET", host, path: urlPath, region: this.region, service: "s3",
      accessKeyId: this.accessKeyId, secretAccessKey: this.secretAccessKey, payload: Buffer.alloc(0)
    });
    const res = await fetch(url, { method: "GET", headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`S3 download failed: ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    return { buffer, contentType: res.headers.get("content-type") || "application/octet-stream" };
  }

  async delete(key) {
    const { host, path: urlPath, url } = this.#urlFor(key);
    const headers = signRequestV4({
      method: "DELETE", host, path: urlPath, region: this.region, service: "s3",
      accessKeyId: this.accessKeyId, secretAccessKey: this.secretAccessKey, payload: Buffer.alloc(0)
    });
    const res = await fetch(url, { method: "DELETE", headers });
    if (!res.ok && res.status !== 404) throw new Error(`S3 delete failed: ${res.status}`);
  }
}

module.exports = S3CompatibleStorageProvider;
module.exports.signRequestV4 = signRequestV4; // exported for unit testing in isolation
