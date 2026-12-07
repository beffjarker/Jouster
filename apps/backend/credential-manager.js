// Refactored credential manager using ES6+ features
const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // Recommended IV length for GCM
const KEY_LENGTH = 32; // 256 bits
const SALT_LENGTH = 16;
const AUTH_TAG_LENGTH = 16; // 128-bit auth tag
const PBKDF2_ITERATIONS = 100000;

/**
 * Validates that the ENCRYPTION_KEY environment variable exists and meets
 * minimum length requirements.
 * @returns {string} The raw encryption key string.
 * @throws {Error} If the key is missing or too short.
 */
function getRawEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY;
  if (!key) {
    throw new Error(
      'ENCRYPTION_KEY environment variable is not set. ' +
      'Please configure a secure encryption key before using credential encryption.'
    );
  }
  if (key.length < KEY_LENGTH) {
    throw new Error(
      `ENCRYPTION_KEY must be at least ${KEY_LENGTH} characters long. ` +
      `Current length: ${key.length}.`
    );
  }
  return key;
}

/**
 * Derives a fixed-length encryption key from the raw key and a salt using PBKDF2.
 * @param {string} rawKey - The raw encryption key string.
 * @param {Buffer} salt - A random salt for key derivation.
 * @returns {Buffer} A 32-byte derived key.
 */
function deriveKey(rawKey, salt) {
  return crypto.pbkdf2Sync(rawKey, salt, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha512');
}

/**
 * Encrypts credentials using AES-256-GCM with a random IV and salt-derived key.
 * Output format: hex(salt):hex(iv):hex(authTag):hex(ciphertext)
 * @param {object} credentials - The credentials object to encrypt.
 * @returns {string} Encoded string containing salt, IV, auth tag, and ciphertext.
 */
function encryptCredentials(credentials) {
  const rawKey = getRawEncryptionKey();
  const salt = crypto.randomBytes(SALT_LENGTH);
  const keyBuffer = deriveKey(rawKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, keyBuffer, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  let encrypted = cipher.update(JSON.stringify(credentials), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  // Format: salt:iv:authTag:ciphertext
  return [
    salt.toString('hex'),
    iv.toString('hex'),
    authTag.toString('hex'),
    encrypted,
  ].join(':');
}

/**
 * Decrypts credentials that were encrypted with encryptCredentials.
 * Expects the input format: hex(salt):hex(iv):hex(authTag):hex(ciphertext).
 * @param {string} encryptedData - The encrypted string to decrypt.
 * @returns {object} The decrypted credentials object.
 * @throws {Error} If the data format is invalid, authentication fails, or parsing fails.
 */
function decryptCredentials(encryptedData) {
  if (!encryptedData || typeof encryptedData !== 'string') {
    throw new Error('Invalid encrypted data: input must be a non-empty string.');
  }

  const parts = encryptedData.split(':');

  // Support legacy format (iv:ciphertext) for backward compatibility
  if (parts.length === 2) {
    return decryptLegacy(parts);
  }

  if (parts.length !== 4) {
    throw new Error(
      'Invalid encrypted data format. Expected format: salt:iv:authTag:ciphertext. ' +
      'Data may have been encrypted with an incompatible version of credential-manager.'
    );
  }

  const [saltHex, ivHex, authTagHex, ciphertext] = parts;

  const rawKey = getRawEncryptionKey();
  const salt = Buffer.from(saltHex, 'hex');
  if (salt.length !== SALT_LENGTH) {
    throw new Error(
      `Invalid salt length: expected ${SALT_LENGTH} bytes, got ${salt.length}.`
    );
  }

  const keyBuffer = deriveKey(rawKey, salt);
  const iv = Buffer.from(ivHex, 'hex');
  if (iv.length !== IV_LENGTH) {
    throw new Error(
      `Invalid IV length: expected ${IV_LENGTH} bytes, got ${iv.length}.`
    );
  }

  const authTag = Buffer.from(authTagHex, 'hex');
  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error(
      `Invalid auth tag length: expected ${AUTH_TAG_LENGTH} bytes, got ${authTag.length}.`
    );
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, keyBuffer, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  let decrypted;
  try {
    decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
  } catch (decryptError) {
    throw new Error(
      'Decryption failed: authentication tag mismatch. ' +
      'The data may have been tampered with or the wrong encryption key was used.'
    );
  }

  try {
    return JSON.parse(decrypted);
  } catch (parseError) {
    throw new Error(
      'Failed to parse decrypted credentials as JSON. ' +
      'The data may be corrupted or the wrong encryption key was used.'
    );
  }
}

/**
 * Decrypts data in the legacy format (iv:ciphertext) using AES-256-CBC.
 * This provides backward compatibility with previously encrypted data.
 * @param {string[]} parts - Array of [ivHex, ciphertext].
 * @returns {object} The decrypted credentials object.
 * @throws {Error} If decryption or parsing fails.
 * @deprecated Use the new GCM format for all new encryptions.
 */
function decryptLegacy(parts) {
  const LEGACY_IV_LENGTH = 16;
  const rawKey = getRawEncryptionKey();
  // Legacy format used SHA-256 hash directly
  const keyBuffer = crypto.createHash('sha256').update(rawKey).digest();
  const iv = Buffer.from(parts[0], 'hex');
  if (iv.length !== LEGACY_IV_LENGTH) {
    throw new Error(
      `Invalid legacy IV length: expected ${LEGACY_IV_LENGTH} bytes, got ${iv.length}.`
    );
  }

  const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuffer, iv);
  let decrypted;
  try {
    decrypted = decipher.update(parts[1], 'hex', 'utf8');
    decrypted += decipher.final('utf8');
  } catch (decryptError) {
    throw new Error(
      'Legacy decryption failed. The data may be corrupted or the wrong encryption key was used.'
    );
  }

  try {
    return JSON.parse(decrypted);
  } catch (parseError) {
    throw new Error(
      'Failed to parse decrypted credentials as JSON. ' +
      'The data may be corrupted or the wrong encryption key was used.'
    );
  }
}

/**
 * Generates a cryptographically secure random token.
 * @param {number} length - The desired length of the hex token.
 * @returns {string} A random hex string of the specified length.
 */
function generateSecureToken(length) {
  if (!length || typeof length !== 'number' || length < 1) {
    throw new Error('Token length must be a positive number.');
  }
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

module.exports = {
  encryptCredentials,
  decryptCredentials,
  generateSecureToken
};
