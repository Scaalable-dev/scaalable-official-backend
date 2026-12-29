import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { ALLOWED_RESUME_TYPES, deleteResume, saveResume } from '../services/storageService.js';
import { ApiError } from '../utils/ApiError.js';

const PDF_SIGNATURE = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const DOC_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // OLE2 CFBF
const DOCX_ZIP_SIGNATURES = [
  Buffer.from([0x50, 0x4b, 0x03, 0x04]), // PK.. (standard ZIP / OOXML)
  Buffer.from([0x50, 0x4b, 0x05, 0x06]), // PK.. (empty archive header)
];

/**
 * Verifies the uploaded file's leading binary signature (magic bytes) matches its extension.
 * Prevents attackers from renaming HTML/JS/EXE payloads to .pdf/.doc/.docx with spoofed MIME headers.
 */
export const hasValidResumeSignature = (buffer, extension) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return false;
  }

  if (extension === '.pdf') {
    return buffer.length >= PDF_SIGNATURE.length && buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE);
  }

  if (extension === '.doc') {
    return buffer.length >= DOC_SIGNATURE.length && buffer.subarray(0, DOC_SIGNATURE.length).equals(DOC_SIGNATURE);
  }

  if (extension === '.docx') {
    return DOCX_ZIP_SIGNATURES.some(
      (sig) => buffer.length >= sig.length && buffer.subarray(0, sig.length).equals(sig),
    );
  }

  return false;
};

const validateDocumentMetadata = (file, fieldLabel = 'Resume') => {
  const originalName = path.basename(file.originalname || '');
  const extension = path.extname(originalName).toLowerCase();
  const expectedMime = ALLOWED_RESUME_TYPES[extension];

  if (!expectedMime) {
    return {
      valid: false,
      message: `Invalid ${fieldLabel.toLowerCase()} file extension. Only PDF, DOC, and DOCX files are allowed.`,
    };
  }

  const incomingMime = String(file.mimetype || '').toLowerCase();
  if (incomingMime !== expectedMime) {
    return {
      valid: false,
      message: `Invalid ${fieldLabel.toLowerCase()} MIME type. File content type must match PDF, DOC, or DOCX.`,
    };
  }

  return { valid: true, extension };
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.storage.maxResumeSizeBytes,
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    const label = file.fieldname === 'additional_document' ? 'Additional document' : 'Resume';
    const check = validateDocumentMetadata(file, label);
    if (!check.valid) {
      return cb(new ApiError(400, check.message));
    }
    return cb(null, true);
  },
});

const uploadFields = upload.fields([
  { name: 'resume', maxCount: 1 },
  { name: 'additional_document', maxCount: 1 },
]);

/**
 * Parses multipart/form-data containing required "resume" and optional "additional_document"
 * files, validates size (<= 5 MB), extension, MIME type, and binary magic bytes, and saves
 * them privately via storageService with random UUID keys.
 * If downstream validation or DB persistence fails, errorHandler deletes all uploaded files.
 */
export const uploadResume = (req, res, next) => {
  uploadFields(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          const maxMb = Math.round(env.storage.maxResumeSizeBytes / (1024 * 1024));
          return next(new ApiError(413, `Uploaded file exceeds the maximum allowed size of ${maxMb} MB.`));
        }
        return next(
          new ApiError(
            400,
            'Invalid file upload. Use "resume" (required) and optionally "additional_document" (max 1 file each).',
          ),
        );
      }
      return next(err);
    }

    const resumeFile = req.files?.resume?.[0];
    const additionalFile = req.files?.additional_document?.[0];

    if (!resumeFile && !additionalFile) {
      return next();
    }

    try {
      if (resumeFile) {
        const check = validateDocumentMetadata(resumeFile, 'Resume');
        if (!check.valid) {
          return next(new ApiError(400, check.message));
        }

        if (!hasValidResumeSignature(resumeFile.buffer, check.extension)) {
          return next(
            new ApiError(400, 'Resume file content does not match a valid PDF, DOC, or DOCX document.'),
          );
        }

        const stored = await saveResume({
          buffer: resumeFile.buffer,
          extension: check.extension,
          prefix: 'resume',
        });

        req.uploadedResume = {
          storageKey: stored.storageKey,
          contentType: stored.contentType,
          size: stored.size,
        };
      }

      if (additionalFile) {
        const check = validateDocumentMetadata(additionalFile, 'Additional document');
        if (!check.valid) {
          if (req.uploadedResume?.storageKey) {
            await deleteResume(req.uploadedResume.storageKey).catch(() => {});
          }
          return next(new ApiError(400, check.message));
        }

        if (!hasValidResumeSignature(additionalFile.buffer, check.extension)) {
          if (req.uploadedResume?.storageKey) {
            await deleteResume(req.uploadedResume.storageKey).catch(() => {});
          }
          return next(
            new ApiError(
              400,
              'Additional document content does not match a valid PDF, DOC, or DOCX document.',
            ),
          );
        }

        const storedDoc = await saveResume({
          buffer: additionalFile.buffer,
          extension: check.extension,
          prefix: 'doc',
        });

        req.uploadedAdditionalDocument = {
          storageKey: storedDoc.storageKey,
          contentType: storedDoc.contentType,
          size: storedDoc.size,
        };
      }

      return next();
    } catch (storageError) {
      if (req.uploadedResume?.storageKey) {
        await deleteResume(req.uploadedResume.storageKey).catch(() => {});
      }
      if (req.uploadedAdditionalDocument?.storageKey) {
        await deleteResume(req.uploadedAdditionalDocument.storageKey).catch(() => {});
      }
      return next(storageError);
    }
  });
};
