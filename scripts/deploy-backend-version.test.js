'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { deployBackend } = require('./deploy-backend-version');

const config = {
  functionName: 'jouster-backend-prod',
  targetVersion: '12',
  applicationName: 'jouster-backend-prod',
  deploymentGroupName: 'jouster-backend-prod-dg',
  sha: 'a'.repeat(40),
  deployId: '123-1',
};

function fixture({ version = '11', healthSha = config.sha, authStatus = 401, waitFails = false, shifting = false } = {}) {
  const calls = [];
  let liveVersion = version;
  const aws = async (...args) => {
    calls.push(args);
    if (args[0] === 'invoke') {
      return args[3] === '/health'
        ? { statusCode: 200, body: JSON.stringify({ gitSha: healthSha, deployId: config.deployId }) }
        : { statusCode: authStatus };
    }
    if (args[1] === 'get-alias') {
      return {
        FunctionVersion: liveVersion,
        RoutingConfig: { AdditionalVersionWeights: shifting ? { 10: 0.1 } : {} },
      };
    }
    if (args[1] === 'create-deployment') return { deploymentId: 'd-123' };
    if (waitFails) throw new Error('Canary alarm stopped deployment');
    liveVersion = config.targetVersion;
    return null;
  };
  return { calls, aws };
}

test('preflights published version before creating and waiting for the canary', async () => {
  const { calls, aws } = fixture();
  assert.equal(await deployBackend(config, aws), 'd-123');
  assert.deepEqual(calls.slice(0, 2).map((args) => args[3]), ['/health', '/api/life-map/entries']);
  const create = calls.find((args) => args[1] === 'create-deployment');
  const revision = JSON.parse(create[create.indexOf('--revision') + 1]);
  const properties = JSON.parse(revision.appSpecContent.content).Resources[0].backend.Properties;
  assert.deepEqual(properties, {
    Name: config.functionName, Alias: 'live', CurrentVersion: '11', TargetVersion: '12',
  });
  assert.ok(calls.some((args) => args[1] === 'wait'));
});

test('initial deployment checks the version without creating a same-version canary', async () => {
  const { calls, aws } = fixture({ version: '12' });
  assert.equal(await deployBackend(config, aws), null);
  assert.ok(!calls.some((args) => args[0] === 'deploy'));
});

test('wrong artifact or unauthenticated API exposure prevents traffic shifting', async () => {
  for (const options of [{ healthSha: 'b'.repeat(40) }, { authStatus: 200 }, { shifting: true }]) {
    const { calls, aws } = fixture(options);
    await assert.rejects(deployBackend(config, aws));
    assert.ok(!calls.some((args) => args[0] === 'deploy'));
  }
});

test('failed canary is reported rather than marked as deployed', async () => {
  const { aws } = fixture({ waitFails: true });
  await assert.rejects(deployBackend(config, aws), /Canary alarm/);
});
