import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { signAdminToken } from '../utils/jwt.js';
import { verifyPassword } from '../utils/password.js';

// Precomputed valid bcrypt hash used to normalize response timing when email is not found
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKcEeO9C7T1qS6hF/m0yQ7tE2R1i5N4f6jQ2a';

/**
 * Maps an admin database row to a safe public payload.
 * Explicitly excludes password_hash.
 */
export const sanitizeAdmin = (row) => {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

/**
 * Authenticates an administrator by email and password and issues a signed JWT.
 *
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ token: string, admin: ReturnType<typeof sanitizeAdmin> }>}
 */
export const loginAdmin = async ({ email, password }) => {
  const [rows] = await query(
    `SELECT id, name, email, password_hash, role, is_active, created_at, updated_at
     FROM admins
     WHERE email = ?
     LIMIT 1`,
    [email],
  );

  const adminRow = rows[0];

  if (!adminRow) {
    await verifyPassword(password, DUMMY_BCRYPT_HASH);
    throw new ApiError(401, 'Invalid email or password.');
  }

  const isPasswordValid = await verifyPassword(password, adminRow.password_hash);
  if (!isPasswordValid) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (!adminRow.is_active) {
    throw new ApiError(403, 'Administrator account is inactive.');
  }

  const token = signAdminToken({
    id: adminRow.id,
    email: adminRow.email,
    role: adminRow.role,
  });

  return {
    token,
    admin: sanitizeAdmin(adminRow),
  };
};

/**
 * Loads an administrator by ID using an explicit column list (never selecting password_hash).
 *
 * @param {number | string} id
 */
export const getAdminById = async (id) => {
  const [rows] = await query(
    `SELECT id, name, email, role, is_active, created_at, updated_at
     FROM admins
     WHERE id = ?
     LIMIT 1`,
    [id],
  );

  return sanitizeAdmin(rows[0] || null);
};
