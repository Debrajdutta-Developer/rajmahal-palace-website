/* ============================================================
   Optional email confirmation. If SMTP isn't configured in .env,
   `mailer` stays null and every call here is a harmless no-op —
   the booking system works identically either way. See
   backend/README.md -> "Notifying guests".
   ============================================================ */

const config = require("../config");

let mailer = null;
let enabled = false;

if (config.smtp.host && config.smtp.user && config.smtp.pass) {
  try {
    const nodemailer = require("nodemailer");
    mailer = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: { user: config.smtp.user, pass: config.smtp.pass }
    });
    enabled = true;
    console.log("✉️  Email confirmations enabled via", config.smtp.host);
  } catch {
    console.warn("⚠️  SMTP env vars are set but 'nodemailer' isn't installed — run `npm install nodemailer`.");
  }
} else {
  console.log("ℹ️  Email confirmations are off (no SMTP_HOST/SMTP_USER/SMTP_PASS in .env). Use the WhatsApp Notify button instead.");
}

async function sendConfirmationEmail(booking) {
  if (!mailer || !booking.email) return;
  try {
    await mailer.sendMail({
      from: config.smtp.from,
      to: booking.email,
      subject: `Your stay at The Rajmahal Palace is confirmed — Room ${booking.roomNumber}`,
      text: [
        `Dear ${booking.name},`,
        ``,
        `Your reservation is confirmed.`,
        ``,
        `Suite: ${booking.suiteName}`,
        `Room: ${booking.roomNumber}`,
        `Check-in: ${booking.checkin}`,
        `Check-out: ${booking.checkout}`,
        `Deposit received: ₹${Number(booking.amount).toLocaleString("en-IN")}`,
        ``,
        `We look forward to welcoming you.`,
        `The Rajmahal Palace`
      ].join("\n")
    });
  } catch (err) {
    console.error("Could not send confirmation email:", err.message);
  }
}

module.exports = { sendConfirmationEmail, isEnabled: () => enabled };
