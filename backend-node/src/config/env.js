/**
 * Loads and validates required environment variables.
 * Kept pure via the rawEnv parameter so unit tests can verify validation rules
 * without mutating process.env or terminating the test runner.
 */
export function loadAndValidateEnv(rawEnv = process.env) {
  const errors = [];

  const nodeEnv = rawEnv.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    errors.push('NODE_ENV must be one of development, test, or production.');
  }

  const portRaw = rawEnv.PORT ?? '8080';
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be an integer between 1 and 65535.');
  }

  const appTimezone = (rawEnv.APP_TIMEZONE || 'Asia/Kolkata').trim();
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: appTimezone });
  } catch {
    errors.push(`APP_TIMEZONE "${appTimezone}" is not a valid IANA timezone.`);
  }

  const mongoUri = (rawEnv.MONGODB_URI || '').trim();
  if (!mongoUri || (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://'))) {
    errors.push('MONGODB_URI must be provided and start with mongodb:// or mongodb+srv://.');
  }

  const KNOWN_PLACEHOLDER_JWT_SECRETS = [
    /replace[_-]?with/i,
    /change[_-]?me/i,
    /your[_-]?jwt[_-]?secret/i,
    /jwt[_-]?secret[_-]?here/i,
    /default[_-]?(jwt|secret)/i,
    /local[_-]?dev[_-]?only/i,
    /^secret$/i,
    /^changeme$/i,
  ];

  const jwtSecret = typeof rawEnv.JWT_SECRET === 'string' ? rawEnv.JWT_SECRET : '';
  if (!jwtSecret.trim() || jwtSecret.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters (256 bits) long.');
  } else if (
    KNOWN_PLACEHOLDER_JWT_SECRETS.some((pattern) => pattern.test(jwtSecret)) ||
    new Set(jwtSecret).size < 8
  ) {
    errors.push(
      'JWT_SECRET must not be a default, known placeholder, or low-entropy value. Generate a random 256-bit secret.'
    );
  }

  const jwtExpiresIn = (rawEnv.JWT_EXPIRES_IN || '24h').trim();
  if (!jwtExpiresIn) {
    errors.push('JWT_EXPIRES_IN must not be empty.');
  }

  const allowedOriginsRaw =
    rawEnv.ALLOWED_ORIGINS ||
    'http://localhost:5173,http://localhost:5174,http://localhost:3000,http://localhost:3001';
  const allowedOrigins = allowedOriginsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowedOrigins.length === 0) {
    errors.push('ALLOWED_ORIGINS must contain at least one origin.');
  }

  const cloudinaryCloudName = (rawEnv.CLOUDINARY_CLOUD_NAME || '').trim();
  const cloudinaryApiKey = (rawEnv.CLOUDINARY_API_KEY || '').trim();
  const cloudinaryApiSecret = (rawEnv.CLOUDINARY_API_SECRET || '').trim();

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n- ${errors.join('\n- ')}`);
  }

  return Object.freeze({
    nodeEnv,
    port,
    appTimezone,
    mongoUri,
    jwtSecret,
    jwtExpiresIn,
    allowedOrigins,
    cloudinaryCloudName,
    cloudinaryApiKey,
    cloudinaryApiSecret,
  });
}
