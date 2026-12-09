'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-for-lambda-smoke-check';
process.env.GIT_SHA = 'a'.repeat(40);
process.env.DEPLOY_ID = '123-1';
delete process.env.SESSION_STORE;
delete process.env.SECRETS_ARNS;

const { handler } = require('../lambda');

function event(requestPath) {
  return {
    version: '2.0',
    rawPath: requestPath,
    rawQueryString: '',
    headers: { host: 'api.jouster.org', 'x-forwarded-proto': 'https' },
    requestContext: { http: { method: 'GET', path: requestPath, sourceIp: '127.0.0.1' } },
    isBase64Encoded: false,
  };
}

test('Lambda exports the real app and reports the exact release markers', async () => {
  const response = await handler(event('/health'), {});
  assert.equal(response.statusCode, 200);
  const health = JSON.parse(response.body);
  assert.equal(health.gitSha, process.env.GIT_SHA);
  assert.equal(health.deployId, process.env.DEPLOY_ID);
});

test('Lambda HTTP API integration retains deny-by-default authentication', async () => {
  const response = await handler(event('/api/life-map/entries'), {});
  assert.equal(response.statusCode, 401);
});
