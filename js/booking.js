/* ============================================================
   Booking & payments (booking.html)

   The room is held the moment a guest submits a payment screenshot —
   checked against the backend, not just this browser — so a second
   guest looking at the same suite/dates sees it as unavailable
   immediately, before any admin has manually confirmed anything.
   ============================================================ */

(function () {
  const cfg = window.SITE_CONFIG;
  const pay = cfg.payment;
  const API = pay.backendBaseUrl;

  document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("bookingForm");
    if (!form) return;

    const suiteSelect = document.getElementById("fSuite");
    const checkin = document.getElementById("fCheckin");
    const checkout = document.getElementById("fCheckout");
    const guestsInput = document.getElementById("fGuests");

    const sumSuite = document.getElementById("sumSuite");
    const sumNights = document.getElementById("sumNights");
    const sumRate = document.getElementById("sumRate");
    const sumTotal = document.getElementById("sumTotal");
    const sumDeposit = document.getElementById("sumDeposit");

    const availabilityMsg = document.getElementById("availabilityMsg");
    const confirmSection = document.getElementById("confirmPaymentSection");
    const submitBtn = document.getElementById("submitBookingBtn");
    const screenshotInput = document.getElementById("fScreenshot");
    const screenshotPreview = document.getElementById("screenshotPreview");

    let selectedMethod = "whatsapp";
    let hasConflict = false;
    let submitted = false;

    // Populate suite dropdown
    suiteSelect.innerHTML = cfg.suites.map(s =>
      `<option value="${s.id}" data-price="${s.price}">${s.name} — ₹${s.price.toLocaleString("en-IN")}/night</option>`
    ).join("");

    const today = new Date().toISOString().split("T")[0];
    checkin.min = today;
    checkout.min = today;

    function nightsBetween() {
      if (!checkin.value || !checkout.value) return 0;
      const a = new Date(checkin.value), b = new Date(checkout.value);
      const diff = Math.round((b - a) / 86400000);
      return diff > 0 ? diff : 0;
    }

    function updateSummary() {
      const opt = suiteSelect.selectedOptions[0];
      const rate = opt ? parseInt(opt.dataset.price, 10) : 0;
      const nights = nightsBetween();
      const total = rate * nights;

      sumSuite.textContent = opt ? opt.textContent.split(" — ")[0] : "—";
      sumNights.textContent = nights || "—";
      sumRate.textContent = `₹${rate.toLocaleString("en-IN")}`;
      sumTotal.textContent = total ? `₹${total.toLocaleString("en-IN")}` : "—";
      sumDeposit.textContent = `₹${pay.depositAmount.toLocaleString("en-IN")}`;

      checkout.min = checkin.value || today;
    }

    /* ---------------- Live availability check (real room counts, not just yes/no) ---------------- */
    async function checkAvailability() {
      hasConflict = false;
      availabilityMsg.className = "status-msg";
      if (!checkin.value || !checkout.value || nightsBetween() <= 0) { updateSubmitState(); return; }

      const suiteId = suiteSelect.value;
      try {
        const url = `${API}/api/v1/availability?suiteId=${encodeURIComponent(suiteId)}&checkin=${checkin.value}&checkout=${checkout.value}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error("unreachable");
        const data = await res.json();
        if (data.available <= 0) {
          hasConflict = true;
          availabilityMsg.textContent = `Every room in this category is already booked for those dates (0 of ${data.roomCount} left) — please choose different dates or another suite.`;
          availabilityMsg.className = "status-msg is-visible error";
        } else if (data.available <= 3) {
          availabilityMsg.textContent = `Only ${data.available} of ${data.roomCount} rooms in this category left for those dates — booking now secures one.`;
          availabilityMsg.className = "status-msg is-visible error"; // amber-style urgency, reuses the error accent color intentionally
        } else {
          availabilityMsg.textContent = `${data.available} of ${data.roomCount} rooms available for those dates.`;
          availabilityMsg.className = "status-msg is-visible success";
        }
      } catch {
        // Backend not reachable (e.g. not deployed yet) — don't block the guest,
        // just skip the live check silently.
      }
      updateSubmitState();
    }

    function updateSubmitState() {
      if (!submitBtn) return;
      submitBtn.disabled = hasConflict || submitted;
    }

    [suiteSelect, checkin, checkout, guestsInput].forEach(el => el.addEventListener("input", () => {
      updateSummary();
      checkAvailability();
    }));
    updateSummary();

    function currentBookingDetails() {
      const opt = suiteSelect.selectedOptions[0];
      return {
        name: document.getElementById("fName").value.trim(),
        phone: document.getElementById("fPhone").value.trim(),
        email: document.getElementById("fEmail").value.trim(),
        suiteId: suiteSelect.value,
        suite: opt ? opt.textContent.split(" — ")[0] : "",
        checkin: checkin.value,
        checkout: checkout.value,
        nights: nightsBetween(),
        guests: guestsInput.value,
        notes: document.getElementById("fNotes").value.trim()
      };
    }

    function validate() {
      const d = currentBookingDetails();
      if (!d.name || !d.phone || !d.checkin || !d.checkout) {
        showStatus("Please fill in your name, phone number, and travel dates.", "error");
        return false;
      }
      if (d.nights <= 0) {
        showStatus("Check-out date must be after check-in.", "error");
        return false;
      }
      if (hasConflict) {
        showStatus("Those dates are no longer available for this suite. Please adjust your dates.", "error");
        return false;
      }
      return true;
    }

    const statusEl = document.getElementById("bookingStatus");
    function showStatus(msg, type) {
      statusEl.textContent = msg;
      statusEl.className = `status-msg is-visible ${type || ""}`;
    }

    /* ---------------- Payment method tabs ---------------- */
    const tabs = document.querySelectorAll(".pay-toggle button");
    const panels = {
      whatsapp: document.getElementById("panelWhatsapp"),
      qr: document.getElementById("panelQr"),
      bank: document.getElementById("panelBank")
    };
    tabs.forEach(btn => btn.addEventListener("click", () => {
      tabs.forEach(b => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      selectedMethod = btn.dataset.pay;
      Object.values(panels).forEach(p => p.style.display = "none");
      panels[selectedMethod].style.display = "block";
      if (selectedMethod === "qr") renderQr();
      // The upload-and-verify step only applies to actual payments, not the WhatsApp-only tab.
      confirmSection.style.display = selectedMethod === "whatsapp" ? "none" : "block";
    }));
    confirmSection.style.display = "none"; // whatsapp is the default tab

    /* ---------------- WhatsApp (message only, no payment proof) ---------------- */
    document.getElementById("sendWhatsapp").addEventListener("click", () => {
      if (!validate()) return;
      const d = currentBookingDetails();
      const msg = [
        `Reservation enquiry — The Rajmahal Palace`,
        `Name: ${d.name}`,
        `Phone: ${d.phone}`,
        d.email ? `Email: ${d.email}` : null,
        `Suite: ${d.suite}`,
        `Check-in: ${d.checkin}`,
        `Check-out: ${d.checkout} (${d.nights} night${d.nights === 1 ? "" : "s"})`,
        `Guests: ${d.guests}`,
        d.notes ? `Notes: ${d.notes}` : null
      ].filter(Boolean).join("\n");
      const url = `https://wa.me/${cfg.contact.phoneDigits}?text=${encodeURIComponent(msg)}`;
      window.open(url, "_blank");
      showStatus("Opening WhatsApp with your booking details filled in.", "success");
    });

    /* ---------------- UPI QR ---------------- */
    let qrRendered = false;
    function renderQr() {
      if (qrRendered) return;
      qrRendered = true;
      const box = document.getElementById("qrCanvas");
      const amountEl = document.getElementById("qrAmount");
      amountEl.textContent = `₹${pay.depositAmount.toLocaleString("en-IN")}`;

      if (pay.useStaticQrImage) {
        box.innerHTML = `<img src="${pay.staticQrImagePath}" alt="UPI payment QR code for ${pay.upiId}" style="width:220px;height:220px;object-fit:contain;">`;
        return;
      }
      if (typeof QRCode === "undefined") {
        box.innerHTML = `<p class="body-text" style="max-width:none;">QR library failed to load — pay directly via UPI ID <strong>${pay.upiId}</strong>.</p>`;
        return;
      }
      const upiUrl = `upi://pay?pa=${encodeURIComponent(pay.upiId)}&pn=${encodeURIComponent(pay.payeeName)}&am=${pay.depositAmount}&cu=${pay.currency}&tn=${encodeURIComponent("Rajmahal Palace deposit")}`;
      new QRCode(box, { text: upiUrl, width: 200, height: 200, colorDark: "#2B1310", colorLight: "#ffffff" });
    }

    /* ---------------- Bank details (from content.js) ---------------- */
    const bt = pay.bankTransfer;
    document.getElementById("bankDetails").innerHTML = `
      <div class="summary-row"><span>Account Name</span><span>${bt.accountName}</span></div>
      <div class="summary-row"><span>Account Number</span><span>${bt.accountNumber} <button type="button" data-copy="${bt.accountNumber}" class="copy-btn">Copy</button></span></div>
      <div class="summary-row"><span>IFSC Code</span><span>${bt.ifsc} <button type="button" data-copy="${bt.ifsc}" class="copy-btn">Copy</button></span></div>
      <div class="summary-row"><span>Bank</span><span>${bt.bankName}</span></div>
    `;
    document.querySelectorAll("[data-copy]").forEach(btn => {
      btn.addEventListener("click", () => {
        navigator.clipboard?.writeText(btn.dataset.copy).then(() => {
          const original = btn.textContent;
          btn.textContent = "Copied";
          setTimeout(() => { btn.textContent = original; }, 1500);
        }).catch(() => {});
      });
    });

    /* ---------------- Screenshot preview ---------------- */
    screenshotInput.addEventListener("change", () => {
      const file = screenshotInput.files[0];
      if (!file) { screenshotPreview.innerHTML = ""; return; }
      const url = URL.createObjectURL(file);
      screenshotPreview.innerHTML = `<img src="${url}" alt="Payment screenshot preview" style="max-width:160px; max-height:160px; border:1px solid var(--line); margin-top:12px;">`;
    });

    /* ---------------- Submit booking + screenshot for verification ---------------- */
    submitBtn.addEventListener("click", async () => {
      if (submitted) return;
      if (!validate()) return;
      if (!screenshotInput.files[0]) {
        showStatus("Please attach a screenshot of your payment before submitting.", "error");
        return;
      }

      const d = currentBookingDetails();
      const fd = new FormData();
      fd.append("name", d.name);
      fd.append("phone", d.phone);
      fd.append("email", d.email);
      fd.append("suiteId", d.suiteId);
      fd.append("suiteName", d.suite);
      fd.append("checkin", d.checkin);
      fd.append("checkout", d.checkout);
      fd.append("guests", d.guests);
      fd.append("notes", d.notes);
      fd.append("amount", pay.depositAmount);
      fd.append("paymentMethod", selectedMethod);
      fd.append("screenshot", screenshotInput.files[0]);

      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting…";
      showStatus("Uploading your payment screenshot…", "");

      try {
        const res = await fetch(`${API}/api/v1/bookings`, { method: "POST", body: fd });
        const result = await res.json();
        if (res.status === 409) {
          showStatus(result.error, "error");
          submitBtn.disabled = false;
          submitBtn.textContent = "Submit Payment for Verification";
          checkAvailability();
          return;
        }
        if (!res.ok) throw new Error(result.error || "Could not submit booking.");

        submitted = true;
        submitBtn.textContent = "Reserved — Pending Verification";
        showStatus(
          `Room ${result.roomNumber} (${result.suiteName}) is now reserved for you while we verify your payment — no one else can book this room in the meantime. We'll confirm by phone, email, or WhatsApp within a few hours. Please keep this room number for your reference: ${result.roomNumber}.`,
          "success"
        );
      } catch (err) {
        showStatus(
          API.includes("localhost")
            ? "Couldn't reach the booking server. If you're testing locally, make sure the backend is running (see backend/README.md)."
            : "Couldn't submit right now — please try again, or message us on WhatsApp instead.",
          "error"
        );
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Payment for Verification";
      }
    });
  });
})();
