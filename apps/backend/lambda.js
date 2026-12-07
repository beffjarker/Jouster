/**
 * AWS Lambda entry point for the Jouster backend.
 *
 * Wraps the existing Express app (server.js) with serverless-http so the same
 * code runs both as a normal Node server (local/dev/prod container) and as a
 * Lambda function behind API Gateway (per-PR preview environments).
 *
 * Environment variables of interest (set by the preview deploy workflow):
 *   NODE_ENV=development          -> enables mock fallbacks, disables HTTPS redirect
 *   USE_DYNAMODB=true             -> conversation history reads from DynamoDB
 *   DYNAMODB_TABLE=dev-jouster-conversations
 *   CORS_ALLOWED_ORIGINS=https://prN-preview.jouster.org
 *   SECRETS_ARNS=arn:...,arn:...  -> Secrets Manager JSON secrets loaded into process.env
 *                                    before the app (and its session config) is built
 *
 * @module lambda
 */

const serverless = require('serverless-http');
const { loadSecretsIntoEnv } = require('./config/secrets');

let handlerPromise = null;
let handlerInitTime = null;

/**
 * Maximum time-to-live (in milliseconds) for the cached handler.
 * After this period, the handler will be re-initialized to pick up
 * rotated secrets. Defaults to 1 hour; configurable via environment variable.
 */
const HANDLER_TTL_MS = parseInt(process.env.HANDLER_TTL_MS, 10) || 3600000;

/**
 * Allowlist of valid base paths. Only these values (or undefined) are
 * accepted for API_BASE_PATH to prevent routing manipulation.
 */
const ALLOWED_BASE_PATHS = [
  '/preview',
  '/api',
  '/staging',
  '/prod',
];

/**
 * Validates and returns the API_BASE_PATH if it is on the allowlist.
 * Returns undefined if the env var is not set.
 * Also rejects paths containing path traversal sequences.
 * @returns {string|undefined}
 * @throws {Error} If the value is set but not in the allowlist or contains traversal.
 */
function getValidatedBasePath() {
  const basePath = process.env.API_BASE_PATH;
  if (!basePath) {
    return undefined;
  }
  // Reject path traversal attempts
  if (basePath.includes('..') || basePath.includes('//')) {
    throw new Error(
      `Invalid API_BASE_PATH: "${basePath}" contains path traversal sequences.`
    );
  }
  if (!ALLOWED_BASE_PATHS.includes(basePath)) {
    throw new Error(
      `Invalid API_BASE_PATH: "${basePath}". ` +
      `Allowed values: ${ALLOWED_BASE_PATHS.join(', ')}`
    );
  }
  return basePath;
}

/**
 * Performs basic validation on the incoming Lambda event to ensure it
 * has the expected structure before passing it to the Express app.
 * @param {object} event - The Lambda event object.
 * @throws {Error} If the event is malformed.
 */
function validateEvent(event) {
  if (!event || typeof event !== 'object') {
    throw new Error('Invalid Lambda event: event must be a non-null object.');
  }
  // Validate httpMethod if present (API Gateway REST API events)
  if (event.httpMethod !== undefined) {
    const validMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
    if (!validMethods.includes(event.httpMethod)) {
      throw new Error(`Invalid HTTP method: "${event.httpMethod}".`);
    }
  }
  // Validate requestContext.http.method if present (API Gateway HTTP API v2 events)
  if (
    event.requestContext &&
    event.requestContext.http &&
    event.requestContext.http.method !== undefined
  ) {
    const validMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
    if (!validMethods.includes(event.requestContext.http.method)) {
      throw new Error(
        `Invalid HTTP method in requestContext: "${event.requestContext.http.method}".`
      );
    }
  }
  // Validate path does not contain null bytes or path traversal
  const path = event.path || (event.requestContext && event.requestContext.http && event.requestContext.http.path);
  if (path && typeof path === 'string') {
    if (path.includes('\0')) {
      throw new Error('Invalid request path: contains null bytes.');
    }
    if (path.includes('..')) {
      throw new Error('Invalid request path: contains path traversal sequence.');
    }
  }
}

/**
 * Checks whether the cached handler has exceeded its TTL.
 * @returns {boolean} True if the handler should be re-initialized.
 */
function isHandlerExpired() {
  if (!handlerInitTime) {
    return true;
  }
  return (Date.now() - handlerInitTime) > HANDLER_TTL_MS;
}

async function init() {
  await loadSecretsIntoEnv(process.env);
  const basePath = getValidatedBasePath();
  const app = require('./server');
  handlerInitTime = Date.now();
  return serverless(app, {
    // API Gateway may serve the app under a stage path (e.g. /preview); strip it
    // so Express routes ('/api/...') match regardless of the deployed stage.
    basePath,
  });
}

module.exports.handler = async (event, context) => {
  // Validate the incoming event before processing
  validateEvent(event);

  // Re-initialize if the handler TTL has expired (supports secret rotation)
  if (isHandlerExpired()) {
    handlerPromise = null;
  }

  if (!handlerPromise) {
    handlerPromise = init().catch((err) => {
      handlerPromise = null;
      handlerInitTime = null;
      throw err;
    });
  }
  const handler = await handlerPromise;
  return handler(event, context);
};
