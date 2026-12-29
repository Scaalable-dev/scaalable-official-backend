import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export const ALLOWED_RESUME_TYPES = Object.freeze({
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
});

const SAFE_STORAGE_KEY_REGEX = /^(resume|doc)_[0-9a-f-]{36}\.(pdf|doc|docx)$/i;

const ensureLocalResumesDir = async () => {
  await fsp.mkdir(env.storage.resumesDir, { recursive: true });
};

/**
 * Generates a collision-resistant, path-safe filename with a validated extension.
 *
 * @param {string} extension - Lowercase extension (e.g. '.pdf', '.doc', '.docx').
 * @param {'resume' | 'doc'} [prefix='resume']
 * @returns {string}
 */
export const generateSafeResumeKey = (extension, prefix = 'resume') => {
  const ext = String(extension || '').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(ALLOWED_RESUME_TYPES, ext)) {
    throw new ApiError(400, 'Invalid document file extension. Only PDF, DOC, and DOCX are allowed.');
  }
  const safePrefix = prefix === 'doc' ? 'doc' : 'resume';
  return `${safePrefix}_${crypto.randomUUID()}${ext}`;
};

/**
 * Resolves a storage key to an absolute path strictly contained within the private
 * local uploads directory. Blocks path traversal attempts.
 *
 * @param {string} storageKey
 * @returns {string}
 */
export const resolveSafeLocalPath = (storageKey) => {
  if (typeof storageKey !== 'string' || !SAFE_STORAGE_KEY_REGEX.test(storageKey)) {
    throw new ApiError(400, 'Invalid document file reference.');
  }

  const baseDir = path.resolve(env.storage.resumesDir);
  const resolved = path.resolve(baseDir, storageKey);

  if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
    throw new ApiError(400, 'Invalid document file path.');
  }

  return resolved;
};

const sanitizeDownloadName = (candidateName, extension, label = 'resume') => {
  const safeSlug = String(candidateName || 'candidate')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'candidate';

  return `${safeSlug}_${label}${extension}`;
};

/**
 * Local filesystem storage adapter.
 * Implements the provider contract so S3/GCS adapters can be plugged in cleanly later.
 */
const localStorageProvider = {
  async save({ buffer, extension, prefix = 'resume' }) {
    await ensureLocalResumesDir();
    const storageKey = generateSafeResumeKey(extension, prefix);
    const destinationPath = resolveSafeLocalPath(storageKey);

    await fsp.writeFile(destinationPath, buffer, { flag: 'wx' });

    return {
      storageKey,
      contentType: ALLOWED_RESUME_TYPES[extension],
      size: buffer.length,
    };
  },

  async getDownloadStream(storageKey, candidateName, label = 'resume') {
    const filePath = resolveSafeLocalPath(storageKey);

    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch (error) {
      if (error?.code === 'ENOENT') {
        throw new ApiError(404, 'Requested document file could not be found.');
      }
      throw error;
    }

    if (!stat.isFile()) {
      throw new ApiError(404, 'Requested document file could not be found.');
    }

    const extension = path.extname(storageKey).toLowerCase();
    const contentType = ALLOWED_RESUME_TYPES[extension] || 'application/octet-stream';

    return {
      stream: fs.createReadStream(filePath),
      contentType,
      size: stat.size,
      downloadFilename: sanitizeDownloadName(candidateName, extension, label),
    };
  },

  async remove(storageKey) {
    if (!storageKey || !SAFE_STORAGE_KEY_REGEX.test(storageKey)) {
      return;
    }

    const filePath = resolveSafeLocalPath(storageKey);
    try {
      await fsp.unlink(filePath);
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        console.error(`[STORAGE] Failed to delete file (${error?.code || 'FS_ERROR'})`);
      }
    }
  },
};

const getStorageProvider = () => {
  if (env.storage.driver === 'local') {
    return localStorageProvider;
  }

  throw new ApiError(500, `Unsupported storage driver configured: ${env.storage.driver}`);
};

/**
 * Saves a validated resume or additional document buffer to private storage.
 */
export const saveResume = ({ buffer, extension, prefix = 'resume' }) =>
  getStorageProvider().save({ buffer, extension, prefix });

/**
 * Opens a private download stream for a stored resume/document key.
 */
export const getResumeDownload = (storageKey, candidateName, label = 'resume') =>
  getStorageProvider().getDownloadStream(storageKey, candidateName, label);

/**
 * Deletes a stored resume/document (used for rollback when application persistence fails).
 */
export const deleteResume = (storageKey) => getStorageProvider().remove(storageKey);
