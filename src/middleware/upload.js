import path from 'node:path';
import multer from 'multer';
import { ApiError } from '../errors.js';

const MAX_BYTES = 5 * 1024 * 1024;

const startsWith = (...bytes) => {
  const signature = Buffer.from(bytes);
  return (contents) => contents.subarray(0, signature.length).equals(signature);
};

const FILE_TYPES = [
  {
    extensions: ['.pdf'],
    mimeTypes: ['application/pdf'],
    // Some valid PDFs have a few bytes before the header, so readers look in the first 1024.
    matches: (contents) => contents.subarray(0, 1024).includes('%PDF-'),
  },
  {
    extensions: ['.jpg', '.jpeg'],
    mimeTypes: ['image/jpeg', 'image/jpg'],
    matches: startsWith(0xff, 0xd8, 0xff),
  },
  {
    extensions: ['.png'],
    mimeTypes: ['image/png'],
    matches: startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  },
];

const extensionOf = (file) => path.extname(file.originalname).toLowerCase();
const findType = (file) => FILE_TYPES.find((type) => type.extensions.includes(extensionOf(file)));

const upload = multer({
  // Kept in memory until every check has passed, so a refused file never reaches the disk.
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8',
  limits: { files: 1, fileSize: MAX_BYTES },
  fileFilter(req, file, done) {
    if (findType(file)?.mimeTypes.includes(file.mimetype)) return done(null, true);
    return done(new ApiError(415, 'Only PDF, JPG, JPEG and PNG files are accepted'));
  },
}).single('file');

function toApiError(error) {
  if (error instanceof ApiError) return error;
  if (error.code === 'LIMIT_FILE_SIZE') return new ApiError(413, 'The file is larger than 5 MB');
  if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
    return new ApiError(400, 'Send exactly one file, in a form field called "file"');
  }
  return new ApiError(400, 'The upload could not be read');
}

/** Accepts one PDF, JPG or PNG of up to 5 MB from the form field "file". */
export function receiveFile(req, res, next) {
  upload(req, res, (error) => {
    if (error) return next(toApiError(error));
    if (!req.file) return next(new ApiError(400, 'Send one file, in a form field called "file"'));

    // The name and type come from the client and can be faked, so the contents are checked too.
    const type = findType(req.file);
    if (!type.matches(req.file.buffer)) {
      return next(new ApiError(415, `The file is not really a ${extensionOf(req.file).slice(1)} file`));
    }
    req.file.extension = extensionOf(req.file);
    req.file.mimetype = type.mimeTypes[0];
    return next();
  });
}
