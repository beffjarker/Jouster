'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { requireLatestMain } = require('./require-latest-main');

const workflow = (name) => fs.readFileSync(path.join(__dirname, '../workflows', name), 'utf8');

test('release guard accepts current main, rejects obsolete or unreadable main, and preserves manual recovery', () => {
  const env = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main',
    GITHUB_REPOSITORY: 'owner/repo', GITHUB_SHA: 'latest' };
  const api = (endpoint) => {
    assert.equal(endpoint, 'repos/owner/repo/git/ref/heads/main');
    return { object: { sha: 'latest' } };
  };
  assert.doesNotThrow(() => requireLatestMain(env, api));
  assert.throws(() => requireLatestMain({ ...env, GITHUB_SHA: 'old' }, api), /Superseded/);
  assert.throws(() => requireLatestMain(env, () => ({})), /Cannot determine/);
  assert.throws(() => requireLatestMain(env, () => { throw new Error('API unavailable'); }), /API unavailable/);
  assert.throws(() => requireLatestMain({ ...env, GITHUB_REF: 'refs/heads/feature' }, api), /requires main/);
  for (const event of ['workflow_dispatch', 'pull_request']) {
    assert.doesNotThrow(() => requireLatestMain({ ...env, GITHUB_EVENT_NAME: event },
      () => { throw new Error('Manual and PR runs must not query main'); }));
  }
});

test('main builds cancel superseded work while deployment jobs keep their safety locks', () => {
  for (const name of ['qa-deploy.yml', 'deploy-backend-nonprod.yml', 'deploy-backend-prod.yml']) {
    const yaml = workflow(name);
    assert.doesNotMatch(yaml, /^concurrency:/m);
    assert.match(yaml, /  build:\r?\n[\s\S]*?cancel-in-progress: true/);
    assert.match(yaml, /needs: build/);
    assert.match(yaml, /cancel-in-progress: false/);
    assert.match(yaml, /actions\/upload-artifact@v4/);
    assert.match(yaml, /actions\/download-artifact@v4/);
    assert.match(yaml, /run: node .github\/scripts\/require-latest-main.js/);
  }
  assert.doesNotMatch(workflow('deploy-backend-nonprod.yml'), /    paths:/);
  const prodDeploy = workflow('deploy-backend-prod.yml').split(/^  deploy:/m)[1];
  assert.doesNotMatch(prodDeploy, /npm ci|build-backend-lambda/, 'production deploy job must not rebuild');
  assert.ok(prodDeploy.indexOf('require-latest-main') < prodDeploy.indexOf('terraform apply'));
});

test('release guard reads main with git so self-hosted runners do not need the gh CLI', () => {
  const src = fs.readFileSync(path.join(__dirname, 'require-latest-main.js'), 'utf8');
  assert.match(src, /'ls-remote', 'origin', 'refs\/heads\/main'/);
  assert.doesNotMatch(src, /'gh'/);
});

test('queued promotions and production backend deployments reject superseded main commits', () => {
  for (const name of ['promote-frontend-staging.yml', 'promote-frontend-production.yml', 'deploy-backend-prod.yml']) {
    const yaml = workflow(name);
    assert.match(yaml, /cancel-in-progress: false/);
    assert.match(yaml, /run: node .github\/scripts\/require-latest-main.js/);
  }
});
