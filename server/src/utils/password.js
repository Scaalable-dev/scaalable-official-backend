import bcrypt from 'bcrypt';
import { env } from '../config/env.js';

/**
 * Hashes a plaintext password using bcrypt with configured salt rounds.
 *
 * @param {string} plainPassword
 * @returns {Promise<string>}
 */
export const hashPassword = (plainPassword) =>
  bcrypt.hash(plainPassword, env.auth.bcryptSaltRounds);

/**
 * Compares a plaintext password against a stored bcrypt hash.
 *
 * @param {string} plainPassword
 * @param {string} passwordHash
 * @returns {Promise<boolean>}
 */
export const verifyPassword = (plainPassword, passwordHash) =>
  bcrypt.compare(plainPassword, passwordHash);
