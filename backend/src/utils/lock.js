/* ============================================================
   A tiny in-process mutex. Every booking-creation or status-change
   request awaits its turn here before touching shared state — so a
   crowd hitting the same suite/dates at once is still handled one
   request at a time, never interleaved.

   Guarantees safety within a SINGLE Node process only. See
   backend/README.md -> "Scaling beyond one process" for what
   changes if you ever run multiple server instances.
   ============================================================ */

function createLock() {
  let queue = Promise.resolve();
  return function withLock(fn) {
    const result = queue.then(fn, fn); // run fn regardless of prior success/failure
    queue = result.catch(() => {});    // never let one failure jam the queue
    return result;
  };
}

module.exports = { createLock };
