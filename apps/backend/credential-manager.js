// Refactored credential manager using ES6+ features
const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 16; // AES block size in bytes
const KEY_LENGTH = 32; // 256 bits

/**
 * Validates that the ENCRYPTION_KEY environment variable exists and meets
 * minimum length requirements.
 * @returns {Buffer} The encryption key as a 32-byte buffer.
 * @throws {Error} If the key is missing or too short.
 */
function getEncryptionKey() {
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
  // Derive a fixed-length key from the environment variable using SHA-256
  return crypto.createHash('sha256').update(key).digest();
}

/**
 * Encrypts credentials using AES-256-CBC with a random IV.
 * The IV is prepended to the ciphertext so it can be extracted during decryption.
 * @param {object} credentials - The credentials object to encrypt.
 * @returns {string} Hex-encoded string in the format: iv + ciphertext.
 */
function encryptCredentials(credentials) {
  const keyBuffer = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, keyBuffer, iv);
  let encrypted = cipher.update(JSON.stringify(credentials), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  // Prepend the IV (hex-encoded) so we can extract it during decryption
  return iv.toString('hex') + ':' + encrypted;
}

/**
 * Decrypts credentials that were encrypted with encryptCredentials.
 * Expects the input format: hex(iv) + ':' + hex(ciphertext).
 * @param {string} encryptedData - The encrypted string to decrypt.
 * @returns {object} The decrypted credentials object.
 * @throws {Error} If the data format is invalid or decryption/parsing fails.
 */
function decryptCredentials(encryptedData) {
  if (!encryptedData || typeof encryptedData !== 'string') {
    throw new Error('Invalid encrypted data: input must be a non-empty string.');
  }

  const parts = encryptedData.split(':');
  if (parts.length !== 2) {
    throw new Error(
      'Invalid encrypted data format. Expected format: iv:ciphertext. ' +
      'Data may have been encrypted with an older version of credential-manager.'
    );
  }

  const keyBuffer = getEncryptionKey();
  const iv = Buffer.from(parts[0], 'hex');
  if (iv.length !== IV_LENGTH) {
    throw new Error(
      `Invalid IV length: expected ${IV_LENGTH} bytes, got ${iv.length}.`
    );
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, keyBuffer, iv);
  let decrypted = decipher.update(parts[1], 'hex', 'utf8');
  decrypted += decipher.final('utf8');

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
