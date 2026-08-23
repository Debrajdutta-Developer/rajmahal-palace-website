/* ============================================================
   RBAC permission matrix. This is the actual enforcement layer —
   every protected route checks against this, server-side. Nothing
   in the frontend hiding a button counts as authorization.

   Permissions are scoped to what this application actually has
   implemented today (bookings, audit log, user management). Roles
   for not-yet-built features (HOUSEKEEPING, MAINTENANCE) exist and
   can log in, but currently have no permissions granted — there's
   nothing for them to do yet, and granting access to booking/guest
   data they don't need would violate least-privilege for no reason.
   ============================================================ */

const ROLES = ["SUPER_ADMIN", "MANAGER", "RECEPTION", "ACCOUNTS", "HOUSEKEEPING", "MAINTENANCE", "READ_ONLY"];

const ROLE_PERMISSIONS = {
  SUPER_ADMIN: ["bookings:view", "bookings:screenshot:view", "bookings:verify_payment", "bookings:front_desk", "audit:view", "users:manage", "pricing:manage", "coupons:manage"],
  MANAGER: ["bookings:view", "bookings:screenshot:view", "bookings:verify_payment", "bookings:front_desk", "audit:view", "pricing:manage", "coupons:manage"],
  RECEPTION: ["bookings:view", "bookings:front_desk"],
  ACCOUNTS: ["bookings:view", "bookings:screenshot:view", "bookings:verify_payment"],
  HOUSEKEEPING: [],   // no housekeeping module exists yet — see backend/README.md "Known limitations"
  MAINTENANCE: [],    // no maintenance module exists yet — same
  READ_ONLY: ["bookings:view"]
};

function hasPermission(role, permission) {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}

module.exports = { ROLES, ROLE_PERMISSIONS, hasPermission };
