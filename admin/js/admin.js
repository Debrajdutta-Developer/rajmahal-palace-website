/* ============================================================
   Rajmahal Palace — Admin Dashboard
   Talks to the same backend the public booking page submits to.
   Single shared admin password (see backend/.env) — no per-user
   accounts, this is sized for one owner running one property.
   ============================================================ */

// Point this at your deployed backend once it's live — same value
// as SITE_CONFIG.payment.backendBaseUrl in the main site's content.js.
const API_BASE = "http://localhost:4242";
const TOKEN_KEY = "rajmahal_admin_token";

let allBookings = [];
let currentToken = localStorage.getItem(TOKEN_KEY) || null;

const el = (id) => document.getElementById(id);

// Mirrors backend/src/services/bookingService.js's ALLOWED_TRANSITIONS —
// used only to decide which action buttons to show; the backend is the
// real authority and re-validates every transition itself regardless.
const NEXT_ACTIONS = {
  PENDING: [["CONFIRMED", "Confirm", "confirm-btn"], ["REJECTED", "Reject", "reject-btn"]],
  CONFIRMED: [["CHECKED_IN", "Check-In", "checkin-btn"], ["CANCELLED", "Cancel", "cancel-btn"], ["NO_SHOW", "No-Show", "noshow-btn"]],
  CHECKED_IN: [["CHECKED_OUT", "Check-Out", "checkout-btn"]]
};

function showToast(msg, isError) {
  const t = el("toast");
  t.textContent = msg;
  t.className = `toast is-visible ${isError ? "error" : ""}`;
  setTimeout(() => t.classList.remove("is-visible"), 3000);
}

/* ---------------- Auth ---------------- */
async function login(password) {
  const res = await fetch(`${API_BASE}/api/v1/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Login failed.");
  currentToken = data.token;
  localStorage.setItem(TOKEN_KEY, currentToken);
}

function logout() {
  currentToken = null;
  localStorage.removeItem(TOKEN_KEY);
  render();
}

async function authedFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${currentToken}` }
  });
  if (res.status === 401) {
    logout();
    throw new Error("Session expired — please log in again.");
  }
  return res;
}

/* ---------------- Data loading ---------------- */
async function loadBookings() {
  const res = await authedFetch("/api/v1/admin/bookings");
  if (!res.ok) throw new Error("Could not load bookings.");
  allBookings = await res.json();
  renderStats();
  renderTable();
}

function renderStats() {
  const total = allBookings.length;
  const pending = allBookings.filter(b => b.status === "PENDING").length;
  const confirmed = allBookings.filter(b => b.status === "CONFIRMED" || b.status === "CHECKED_IN" || b.status === "CHECKED_OUT").length;
  const revenue = allBookings
    .filter(b => ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(b.status))
    .reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const in7 = Date.now() + 7 * 86400000;
  const arriving = allBookings.filter(b =>
    ["PENDING", "CONFIRMED"].includes(b.status) &&
    new Date(b.checkin).getTime() <= in7 &&
    new Date(b.checkin).getTime() >= Date.now()
  ).length;

  el("statTotal").textContent = total;
  el("statPending").textContent = pending;
  el("statConfirmed").textContent = confirmed;
  el("statRevenue").textContent = `₹${revenue.toLocaleString("en-IN")}`;
  el("statArriving").textContent = arriving;
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/* ---------------- Table render + filters ---------------- */
function renderTable() {
  const search = el("searchInput").value.trim().toLowerCase();
  const statusFilter = el("statusFilter").value;

  const rows = allBookings.filter(b => {
    if (statusFilter !== "all" && b.status !== statusFilter) return false;
    if (!search) return true;
    return [b.name, b.suiteName, b.phone, b.email].join(" ").toLowerCase().includes(search);
  });

  const tbody = el("bookingsBody");
  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11"><div class="empty-state">No bookings match this filter.</div></td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(b => {
    const actions = (NEXT_ACTIONS[b.status] || [])
      .map(([status, label, cls]) => `<button class="${cls}" data-id="${b.id}" data-status="${status}">${label}</button>`)
      .join("");
    return `
    <tr data-id="${b.id}">
      <td><strong>${escapeHtml(b.name)}</strong></td>
      <td>${escapeHtml(b.phone)}${b.email ? `<br><span style="color:var(--muted); font-size:.8em;">${escapeHtml(b.email)}</span>` : ""}</td>
      <td>${escapeHtml(b.suiteName)}</td>
      <td><strong>${escapeHtml(b.roomNumber || "—")}</strong></td>
      <td>${fmtDate(b.checkin)}</td>
      <td>${fmtDate(b.checkout)}</td>
      <td>${b.guests || "—"}</td>
      <td>₹${Number(b.amount).toLocaleString("en-IN")}<br><span style="color:var(--muted); font-size:.8em; text-transform:uppercase;">${escapeHtml(b.paymentMethod || "")}</span></td>
      <td><span class="badge ${b.status.toLowerCase()}">${b.status.replace("_", " ")}</span></td>
      <td>${fmtDateTime(b.createdAt)}</td>
      <td>
        <div class="row-actions">
          <button class="view-btn" data-id="${b.id}">Screenshot</button>
          ${actions}
          <button class="notify-btn" data-id="${b.id}">Notify (WhatsApp)</button>
        </div>
      </td>
    </tr>`;
  }).join("");
}

function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------------- Actions: status transitions / view screenshot ---------------- */
async function setStatus(id, status) {
  try {
    const res = await authedFetch(`/api/v1/admin/bookings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not update booking.");
    showToast(`Booking updated to ${status.replace("_", " ").toLowerCase()}.`);
    await loadBookings();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function viewScreenshot(id) {
  try {
    const res = await authedFetch(`/api/v1/admin/bookings/${id}/screenshot`);
    if (!res.ok) throw new Error("Could not load screenshot.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const booking = allBookings.find(b => b.id === id);
    el("modalImg").src = url;
    el("modalCaption").textContent = booking ? `${booking.name} — ${booking.suiteName} (Room ${booking.roomNumber}) — ₹${Number(booking.amount).toLocaleString("en-IN")} via ${booking.paymentMethod}` : "";
    el("modalOverlay").classList.add("is-open");
  } catch (err) {
    showToast(err.message, true);
  }
}

/** Opens WhatsApp with a message pre-filled from the booking — one click, no typing. */
function notifyGuest(id) {
  const b = allBookings.find(x => x.id === id);
  if (!b) return;
  const statusLine = {
    CONFIRMED: "Your reservation is confirmed!",
    REJECTED: "We were unable to verify your payment for this booking — please get in touch so we can sort it out.",
    CHECKED_IN: "Welcome! You're checked in.",
    CHECKED_OUT: "Thank you for staying with us — you're checked out.",
    CANCELLED: "This booking has been cancelled as requested.",
    EXPIRED: "This booking hold expired before payment was verified — please rebook if you'd still like to stay with us."
  }[b.status] || "We've received your booking and are verifying your payment now.";

  const lines = [
    `The Rajmahal Palace`,
    statusLine,
    ``,
    `Guest: ${b.name}`,
    `Suite: ${b.suiteName}`,
    `Room: ${b.roomNumber || "to be assigned"}`,
    `Check-in: ${b.checkin}`,
    `Check-out: ${b.checkout}`,
    `Deposit: ₹${Number(b.amount).toLocaleString("en-IN")}`
  ];
  const phoneDigits = (b.phone || "").replace(/[^\d]/g, "");
  const url = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(lines.join("\n"))}`;
  window.open(url, "_blank");
}

/* ---------------- Audit log ---------------- */
async function loadAuditLog() {
  try {
    const res = await authedFetch("/api/v1/admin/audit-log");
    if (!res.ok) throw new Error("Could not load audit log.");
    const entries = await res.json();
    el("auditBody").innerHTML = entries.length
      ? entries.map(e => `
        <tr>
          <td>${fmtDateTime(e.at)}</td>
          <td>${escapeHtml(e.actor)}</td>
          <td>${escapeHtml(e.action)}</td>
          <td style="color:var(--muted); font-size:.85em;">${escapeHtml(JSON.stringify(e.details))}</td>
        </tr>`).join("")
      : `<tr><td colspan="4"><div class="empty-state">No audit entries yet.</div></td></tr>`;
  } catch (err) {
    showToast(err.message, true);
  }
}

/* ---------------- Event wiring ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  el("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const password = el("loginPassword").value;
    const errEl = el("loginError");
    errEl.classList.remove("is-visible");
    try {
      await login(password);
      render();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.add("is-visible");
    }
  });

  el("logoutBtn").addEventListener("click", logout);
  const doRefresh = () => { loadBookings().catch(err => showToast(err.message, true)); loadAuditLog(); };
  el("refreshBtn").addEventListener("click", doRefresh);
  el("filterRefreshBtn").addEventListener("click", doRefresh);
  el("searchInput").addEventListener("input", renderTable);
  el("statusFilter").addEventListener("change", renderTable);

  el("bookingsBody").addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.classList.contains("view-btn")) return viewScreenshot(id);
    if (btn.classList.contains("notify-btn")) return notifyGuest(id);
    if (btn.dataset.status) return setStatus(id, btn.dataset.status);
  });

  el("modalClose").addEventListener("click", () => el("modalOverlay").classList.remove("is-open"));
  el("modalOverlay").addEventListener("click", (e) => { if (e.target === el("modalOverlay")) el("modalOverlay").classList.remove("is-open"); });

  const auditToggle = el("auditToggle");
  if (auditToggle) auditToggle.addEventListener("click", () => {
    const panel = el("auditPanel");
    const open = panel.style.display !== "block";
    panel.style.display = open ? "block" : "none";
    if (open) loadAuditLog();
  });

  render();
});

function render() {
  if (currentToken) {
    el("loginScreen").style.display = "none";
    el("dashboard").style.display = "block";
    loadBookings().catch(err => showToast(err.message, true));
    fetch(`${API_BASE}/ready`).then(r => r.json()).then(d => {
      el("emailStatus").textContent = d.checks?.emailConfigured
        ? "Email confirmations: on"
        : "Email confirmations: off (use Notify button)";
    }).catch(() => {});
  } else {
    el("loginScreen").style.display = "flex";
    el("dashboard").style.display = "none";
  }
}
