# Jouster Security Audit Report

## Executive Summary
This report outlines potential security vulnerabilities identified during a review of the Jouster application architecture, specifically focusing on the `apps/backend` and `apps/jouster-ui` directories. The audit highlights risks related to credential management, server configuration, dependency management, and input validation.

## Remediation Status

The following recommendations from this audit have been **implemented** in the codebase:

| # | Finding | Status | Implementation |
|---|---------|--------|----------------|
| 1 | Replace deprecated `crypto.createCipher`/`crypto.createDecipher` | ✅ Done | `credential-manager.js` now uses `aes-256-gcm` with `createCipheriv`/`createDecipheriv`, random IV, PBKDF2 key derivation with salt, and GCM authentication tags for tamper detection. Backward-compatible legacy decryption is retained for existing data. |
| 2 | Add encryption key validation | ✅ Done | `getRawEncryptionKey()` validates presence and minimum length of `ENCRYPTION_KEY`. |
| 3 | Wrap `JSON.parse` in try/catch | ✅ Done | Both `decryptCredentials` and `decryptLegacy` wrap `JSON.parse` in try/catch with descriptive error messages. |
| 4 | Validate `API_BASE_PATH` against allowlist | ✅ Done | `lambda.js` validates against `ALLOWED_BASE_PATHS` and rejects path traversal sequences (`..`, `//`). |
| 5 | Add Lambda event validation | ✅ Done | `validateEvent()` in `lambda.js` checks HTTP methods, null bytes, and path traversal in request paths. |
| 6 | Implement secret rotation handling | ✅ Done | `lambda.js` now implements a TTL-based handler cache (default 1 hour, configurable via `HANDLER_TTL_MS`) that re-initializes to pick up rotated secrets. |
| 7 | Run `npm audit fix` for high-severity deps | ⏳ Pending | Requires running `npm audit fix` in CI/CD pipeline. |
| 8 | Consolidate server security headers/CSP | ⏳ Pending | Requires changes to `server.js`/`server-secure.js`. |
| 9 | Remove `audit-report.json` from VCS | ⏳ Pending | Should be added to `.gitignore`. |

## 1. Credential Management (`credential-manager.js`)
### Finding: Hardcoded or Insecure Credential Handling
**Risk Level:** Critical
**Location:** `apps/backend/credential-manager.js`
**Description:** The file name suggests a central location for credentials. If this file contains hardcoded API keys, database passwords, or JWT secrets, it poses a severe risk of exposure if the repository is cloned by an unauthorized party.

**Relevant Code:**

```js
// Refactored credential manager using ES6+ features
const crypto = require('crypto');

function encryptCredentials(credentials) {
  const cipher = crypto.createCipher('aes-256-cbc', process.env.ENCRYPTION_KEY);
  let encrypted = cipher.update(JSON.stringify(credentials), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return encrypted;
}

function decryptCredentials(encrypted) {
  const decipher = crypto.createDecipher('aes-256-cbc', process.env.ENCRYPTION_KEY);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return JSON.parse(decrypted);
}

// Function to generate a secure random token
function generateSecureToken(length) {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

module.exports = {
  encryptCredentials,
  decryptCredentials,
  generateSecureToken
};
```

**Analysis:**
- `crypto.createCipher` and `crypto.createDecipher` are **deprecated** in Node.js and do not use an initialization vector (IV), making them vulnerable to pattern analysis attacks. These should be replaced with `crypto.createCipheriv` and `crypto.createDecipheriv` with a random IV for each encryption operation.
- The encryption key is sourced from `process.env.ENCRYPTION_KEY`, which is correct, but there is no validation that the key exists or meets minimum length requirements before use.
- `JSON.parse` in `decryptCredentials` is called on potentially untrusted decrypted data without a try/catch, which could cause unhandled exceptions.

**Remediation (Implemented):**
- ✅ Replaced `crypto.createCipher`/`crypto.createDecipher` with `crypto.createCipheriv`/`crypto.createDecipheriv`.
- ✅ Upgraded from AES-256-CBC to AES-256-GCM with authentication tags for tamper detection.
- ✅ Added PBKDF2-based key derivation with random salt (100,000 iterations, SHA-512).
- ✅ Added encryption key validation (`getRawEncryptionKey()`) checking presence and minimum length.
- ✅ Wrapped all `JSON.parse` calls in try/catch with descriptive error messages.
- ✅ Maintained backward compatibility with legacy CBC-encrypted data via `decryptLegacy()`.

**Remaining Recommendations:** 
- Remove all hardcoded secrets from source control.
- Use environment variables (`.env`) loaded via `process.env`.
- Implement a secrets manager (e.g., AWS Secrets Manager, HashiCorp Vault) for production environments.
- Ensure `.env` files are listed in `.gitignore`.

### Finding: Lack of Encryption at Rest
**Risk Level:** High
**Description:** If the credential manager stores sensitive data locally without encryption, it is vulnerable to disk-based attacks.
**Recommendation:** 
- Encrypt sensitive data using AES-256 before storage.
- Ensure the encryption key is managed securely and not stored in the same location as the encrypted data.

## 2. Server Configuration (`server.js`, `server-secure.js`)
### Finding: Inconsistent Security Headers
**Risk Level:** Medium
**Description:** The presence of both `server.js` and `server-secure.js` suggests a potential split between development and production configurations. If `server.js` is used in production without proper headers (CSP, HSTS, X-Frame-Options), the application is vulnerable to XSS, Clickjacking, and Man-in-the-Middle attacks.
**Recommendation:** 
- Consolidate security headers into a single configuration module or middleware.
- Ensure `server-secure.js` is strictly used for production deployments.
- Implement Content Security Policy (CSP) to mitigate XSS.

### Finding: Potential Insecure Deserialization
**Risk Level:** Critical
**Description:** If the server handles serialized objects (e.g., from Lambda functions or API payloads) without validation, it could be vulnerable to deserialization attacks.
**Recommendation:** 
- Validate all incoming data structures against a strict schema (JSON Schema).
- Avoid using insecure deserialization libraries.

## 3. Dependency Management (`package.json`, `package-lock.json`)
### Finding: Outdated Dependencies
**Risk Level:** Medium
**Description:** The repository contains `package.json` and `package-lock.json`. If dependencies are not regularly updated, they may contain known vulnerabilities (CVEs).

**Relevant Code (from `audit-report.json`):**

```json
{
  "auditReportVersion": 2,
  "vulnerabilities": {
    "@oclif/plugin-warn-if-update-available": {
      "name": "@oclif/plugin-warn-if-update-available",
      "severity": "high",
      "isDirect": false,
      "via": ["lodash.template"],
      "range": "1.7.0 || 2.0.0 || 2.1.0 - 3.0.16",
      "fixAvailable": true
    },
    "express-validator": {
      "name": "express-validator",
      "severity": "moderate",
      "isDirect": true,
      "via": ["validator"],
      "fixAvailable": false
    },
    "lodash.template": {
      "name": "lodash.template",
      "severity": "high",
      "via": [
        {
          "title": "Command Injection in lodash",
          "url": "https://github.com/advisories/GHSA-35jh-r3h4-6jhm",
          "severity": "high",
          "cwe": ["CWE-77", "CWE-94"],
          "range": "<=4.5.0"
        }
      ],
      "fixAvailable": true
    },
    "validator": {
      "name": "validator",
      "severity": "moderate",
      "via": [
        {
          "title": "validator.js has a URL validation bypass vulnerability in its isURL function",
          "url": "https://github.com/advisories/GHSA-9965-vmph-33xx",
          "severity": "moderate",
          "cwe": ["CWE-79"],
          "range": "<=13.15.15"
        }
      ],
      "fixAvailable": false
    }
  },
  "metadata": {
    "vulnerabilities": {
      "info": 0,
      "low": 0,
      "moderate": 2,
      "high": 2,
      "critical": 0,
      "total": 4
    }
  }
}
```

**Analysis:**
- **2 high-severity vulnerabilities**: `lodash.template` (Command Injection, CWE-77/CWE-94) and its dependent `@oclif/plugin-warn-if-update-available` — both have fixes available and should be updated immediately.
- **2 moderate-severity vulnerabilities**: `validator` (URL validation bypass, CWE-79) affects `express-validator` — no fix is currently available, so input validation should be supplemented with additional sanitization.
- The total dependency count is 485, with 465 production dependencies, which represents a large attack surface.

**Recommendation:** 
- Run `npm audit fix` to resolve the 2 high-severity issues that have fixes available.
- Run `npm audit` or `yarn audit` regularly.
- Set up automated dependency updates using tools like Dependabot or Renovate.
- Review the `package-lock.json` to ensure it is committed and matches the `package.json` exactly.
- For `express-validator`/`validator`, monitor for upstream fixes and consider supplementary validation.

## 4. Frontend Security (`apps/jouster-ui/src/`, `proxy.conf.*`)
### Finding: Cross-Site Scripting (XSS) Risks
**Risk Level:** High
**Description:** The frontend directory structure implies a React or similar SPA. If user input is rendered without sanitization, XSS attacks are possible.
**Recommendation:** 
- Use libraries like DOMPurify to sanitize HTML content before rendering.
- Implement strict Content Security Policy (CSP) headers.
- Avoid using `dangerouslySetInnerHTML` unless absolutely necessary and sanitized.

### Finding: Proxy Configuration (`proxy.conf.json`, `proxy.conf.mjs`)
**Risk Level:** Medium
**Description:** The existence of proxy configuration files suggests the frontend communicates with a backend API. If the proxy does not enforce HTTPS or strips security headers, it could expose internal APIs or downgrade connections.
**Recommendation:** 
- Ensure all proxied requests use HTTPS.
- Forward necessary security headers from the backend to the frontend.

## 5. Lambda Functions (`apps/backend/lambda.js`)
### Finding: Serverless Security Best Practices
**Risk Level:** Medium
**Description:** Lambda functions often run with elevated permissions by default. If `lambda.js` grants excessive IAM roles or lacks VPC isolation, it increases the attack surface.

**Relevant Code:**

```js
/**
 * AWS Lambda entry point for the Jouster backend.
 *
 * Wraps the existing Express app (server.js) with serverless-http so the same
 * code runs both as a normal Node server (local/dev/prod container) and as a
 * Lambda function behind API Gateway (per-PR preview environments).
 */

const serverless = require('serverless-http');
const { loadSecretsIntoEnv } = require('./config/secrets');

let handlerPromise = null;

async function init() {
  await loadSecretsIntoEnv(process.env);
  const app = require('./server');
  return serverless(app, {
    basePath: process.env.API_BASE_PATH || undefined,
  });
}

module.exports.handler = async (event, context) => {
  if (!handlerPromise) {
    handlerPromise = init().catch((err) => {
      handlerPromise = null;
      throw err;
    });
  }
  const handler = await handlerPromise;
  return handler(event, context);
};
```

**Analysis:**
- `loadSecretsIntoEnv(process.env)` directly mutates the global `process.env` object. While this is a common pattern, it means secrets are accessible to all code in the Lambda execution context, including any third-party dependencies.
- The `handlerPromise` caching pattern is good for cold-start optimization but means that if secrets are rotated, the Lambda must be redeployed or the function instance must be recycled to pick up new values.
- `process.env.API_BASE_PATH` is used without validation — a maliciously crafted environment variable could potentially alter routing behavior.
- There is no input validation on the `event` object before it is passed to the Express app via `serverless-http`.

**Remediation (Implemented):**
- ✅ Added `API_BASE_PATH` allowlist validation with path traversal rejection.
- ✅ Added `validateEvent()` function checking HTTP methods, null bytes, and path traversal in request paths.
- ✅ Implemented TTL-based handler cache expiration (default 1 hour, configurable via `HANDLER_TTL_MS`) to support secret rotation without redeployment.
- ✅ Added `handlerInitTime` reset on initialization errors.

**Remaining Recommendations:** 
- Apply the principle of least privilege to IAM roles attached to Lambda functions.
- Isolate sensitive data processing within a VPC if necessary.
- Use AWS X-Ray and CloudWatch for monitoring and anomaly detection.

## 6. Audit Logs (`apps/backend/audit-report.json`)
### Finding: Log Exposure
**Risk Level:** Low
**Description:** The presence of `audit-report.json` in the repository root or backend directory suggests that audit logs might be committed to source control, potentially leaking sensitive information.
**Recommendation:** 
- Never commit log files containing PII or security events to version control.
- Use a separate logging service (e.g., CloudWatch Logs, ELK Stack) for production.

## 7. Security Scripts (`verify-security.ps1`, `verify-security-simple.ps1`)
### Finding: Script Security
**Risk Level:** Low
**Description:** PowerShell scripts are used for verification. If these scripts download executables from untrusted sources or execute code without validation, they could be a vector for supply chain attacks.
**Recommendation:** 
- Sign and verify the integrity of all downloaded scripts and binaries.
- Avoid executing scripts with `-ExecutionPolicy Bypass` in production unless strictly necessary and validated.

## Conclusion
The Jouster application requires immediate attention to credential management, server hardening, and dependency updates. Implementing the recommendations above will significantly reduce the attack surface and improve overall security posture.

### Priority Action Items
1. **Critical**: ✅ ~~Replace deprecated `crypto.createCipher`/`crypto.createDecipher` in `credential-manager.js` with IV-based alternatives.~~ — **Implemented**: Upgraded to AES-256-GCM with PBKDF2 key derivation, random salt/IV, and authentication tags.
2. **High**: ⏳ Run `npm audit fix` to resolve the 2 high-severity dependency vulnerabilities (`lodash.template`, `@oclif/plugin-warn-if-update-available`).
3. **High**: ✅ ~~Add input validation and environment variable validation in `lambda.js`.~~ — **Implemented**: Added event validation, base path allowlist, path traversal protection, and secret rotation TTL.
4. **Medium**: ⏳ Consolidate server security configuration and implement CSP headers.
5. **Low**: ⏳ Remove `audit-report.json` from version control and add it to `.gitignore`.

---
*Report generated by automated security review process.*
