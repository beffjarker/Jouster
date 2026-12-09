#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Shift the live alias only after the published version passes health and auth checks. */
async function deployBackend({ functionName, targetVersion, applicationName, deploymentGroupName, sha, deployId }, aws) {
  assert.match(targetVersion, /^[1-9]\d*$/, 'An immutable Lambda version is required');
  assert.match(sha, /^[a-f0-9]{40}$/, 'A full Git SHA is required');
  assert.ok(deployId, 'A deployment marker is required');

  const health = await aws('invoke', functionName, targetVersion, '/health');
  assert.equal(health.statusCode, 200, 'Published version health check failed');
  const body = JSON.parse(health.body);
  assert.equal(body.gitSha, sha, 'Published version has the wrong Git SHA');
  assert.equal(body.deployId, deployId, 'Published version has the wrong deployment marker');
  const protectedRoute = await aws('invoke', functionName, targetVersion, '/api/life-map/entries');
  assert.equal(protectedRoute.statusCode, 401, 'Published version must reject unauthenticated API requests');

  const alias = await aws('lambda', 'get-alias', '--function-name', functionName, '--name', 'live');
  assert.equal(Object.keys(alias.RoutingConfig?.AdditionalVersionWeights || {}).length, 0,
    'Another release is already shifting traffic');
  if (alias.FunctionVersion === targetVersion) return null;

  const content = JSON.stringify({
    version: 0.0,
    Resources: [{
      backend: {
        Type: 'AWS::Lambda::Function',
        Properties: {
          Name: functionName,
          Alias: 'live',
          CurrentVersion: alias.FunctionVersion,
          TargetVersion: targetVersion,
        },
      },
    }],
  });
  const deployment = await aws('deploy', 'create-deployment',
    '--application-name', applicationName, '--deployment-group-name', deploymentGroupName,
    '--revision', JSON.stringify({ revisionType: 'AppSpecContent', appSpecContent: { content } }));
  await aws('deploy', 'wait', 'deployment-successful', '--deployment-id', deployment.deploymentId);
  const result = await aws('lambda', 'get-alias', '--function-name', functionName, '--name', 'live');
  assert.equal(result.FunctionVersion, targetVersion, 'CodeDeploy did not promote the published version');
  assert.equal(Object.keys(result.RoutingConfig?.AdditionalVersionWeights || {}).length, 0,
    'CodeDeploy left weighted traffic on another version');
  return deployment.deploymentId;
}

function awsCli(...args) {
  if (args[0] !== 'invoke') {
    const output = execFileSync('aws', [...args, '--output', 'json'], { encoding: 'utf8' });
    return output.trim() ? JSON.parse(output) : null;
  }
  const [, functionName, version, requestPath] = args;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jouster-lambda-smoke-'));
  try {
    const outputPath = path.join(dir, 'response.json');
    const payload = JSON.stringify({
      version: '2.0',
      rawPath: requestPath,
      rawQueryString: '',
      headers: { host: 'api.jouster.org', 'x-forwarded-proto': 'https' },
      requestContext: { http: { method: 'GET', path: requestPath, sourceIp: '127.0.0.1' } },
      isBase64Encoded: false,
    });
    const meta = awsCli('lambda', 'invoke', '--function-name', functionName, '--qualifier', version,
      '--cli-binary-format', 'raw-in-base64-out', '--payload', payload, outputPath);
    assert.ok(!meta.FunctionError, 'Published Lambda version failed to initialize or handle the request');
    return JSON.parse(fs.readFileSync(outputPath, 'utf8'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  deployBackend({
    functionName: process.env.FUNCTION_NAME,
    targetVersion: process.env.TARGET_VERSION,
    applicationName: process.env.CODEDEPLOY_APP,
    deploymentGroupName: process.env.CODEDEPLOY_GROUP,
    sha: process.env.GITHUB_SHA,
    deployId: process.env.DEPLOY_ID,
  }, awsCli).then((id) => {
    console.log(id ? `CodeDeploy deployment ${id} promoted the live alias` : 'Initial live alias matches the release');
  }).catch((error) => {
    console.error(`Backend deployment failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { deployBackend };
