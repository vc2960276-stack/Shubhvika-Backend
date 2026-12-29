
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import multer from 'multer';

// Vercel writable temporary storage
export const uploadDirectory = path.join(
  tmpdir(),
  'samriddhi-uploads'
);

// Create directory safely
mkdirSync(uploadDirectory, { recursive: true });

const extensionsByMimeType = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (req, file, callback) => {
    callback(null, uploadDirectory);
  },

  filename: (req, file, callback) => {
    const extension = extensionsByMimeType[file.mimetype];

    callback(null, `${randomUUID()}${extension}`);
  },
});

export const imageUpload = multer({
  storage,

  limits: {
    files: 8,
    fileSize: 5 * 1024 * 1024,
  },

  fileFilter: (req, file, callback) => {
    if (!extensionsByMimeType[file.mimetype]) {
      const error = new Error(
        'Only JPEG, PNG, WebP, or GIF images are allowed.'
      );

      error.status = 400;
      return callback(error);
    }

    callback(null, true);
  },
});

export const uploadProductImages = (req, res, next) => {
  imageUpload.array('images', 8)(req, res, (error) => {
    if (error) {
      error.status = 400;
      return next(error);
    }

    next();
  });
};
