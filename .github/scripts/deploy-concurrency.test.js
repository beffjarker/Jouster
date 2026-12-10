'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main: guardMain, requireLatestMain } = require('./require-latest-main');

const workflow = (name) => fs.readFileSync(path.join(__dirname, '../workflows', name), 'utf8');

test('release guard skips obsolete main, rejects unreadable main or wrong refs, and preserves manual recovery', (t) => {
  const env = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main',
    GITHUB_REPOSITORY: 'owner/repo', GITHUB_SHA: 'latest' };
  const api = (endpoint) => {
    assert.equal(endpoint, 'repos/owner/repo/git/ref/heads/main');
    return { object: { sha: 'latest' } };
  };
  assert.equal(requireLatestMain(env, api), true);
  assert.equal(requireLatestMain({ ...env, GITHUB_SHA: 'old' }, api), false);
  assert.throws(() => requireLatestMain(env, () => ({})), /Cannot determine/);
  assert.throws(() => requireLatestMain(env, () => { throw new Error('API unavailable'); }), /API unavailable/);
  assert.throws(() => requireLatestMain({ ...env, GITHUB_REF: 'refs/heads/feature' }, api), /requires main/);
  for (const event of ['workflow_dispatch', 'pull_request']) {
    assert.equal(requireLatestMain({ ...env, GITHUB_EVENT_NAME: event },
      () => { throw new Error('Manual and PR runs must not query main'); }), true);
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'latest-main-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const GITHUB_OUTPUT = path.join(dir, 'output');
  const logs = [];
  assert.equal(guardMain({ ...env, GITHUB_OUTPUT }, api, (line) => logs.push(line)), true);
  assert.equal(guardMain({ ...env, GITHUB_OUTPUT, GITHUB_SHA: 'old' }, api, (line) => logs.push(line)), false);
  assert.equal(fs.readFileSync(GITHUB_OUTPUT, 'utf8'), 'latest=true\nlatest=false\n');
  assert.deepEqual(logs, ['::notice::Superseded by a newer main commit; deployment skipped. The newer run owns this release.']);
});

/** Steps after the guard in its job, as [name, if-condition] pairs. */
function stepsAfterGuard(yaml) {
  const lines = yaml.split(/\r?\n/);
  const guard = lines.findIndex((line) => line.includes('require-latest-main.js'));
  let start = guard;
  while (!/^\s*- /.test(lines[start])) start--;
  const indent = lines[start].match(/^(\s*)- /)[1];
  const steps = [];
  for (let i = guard + 1; i < lines.length && (!lines[i].trim() || lines[i].startsWith(indent)); i++) {
    if (!lines[i].startsWith(`${indent}- `)) continue;
    const name = lines[i].match(/name: (.*)/)?.[1] ?? lines[i].trim();
    let condition = '';
    for (let j = i + 1; j < lines.length && lines[j].startsWith(`${indent}  `); j++) {
      const match = lines[j].match(new RegExp(`^${indent}  if: (.*)`));
      if (match) condition = match[1];
    }
    steps.push([name, condition]);
  }
  return steps;
}

test('superseded deployments and promotions end green with every live step skipped', () => {
  for (const name of ['qa-deploy.yml', 'deploy-backend-nonprod.yml', 'deploy-backend-prod.yml',
    'promote-frontend-staging.yml', 'promote-frontend-production.yml']) {
    const yaml = workflow(name);
    assert.match(yaml, /id: latest\r?\n\s+run: node .github\/scripts\/require-latest-main.js/, name);
    const steps = stepsAfterGuard(yaml);
    assert.ok(steps.length > 0, name);
    for (const [step, condition] of steps) {
      if (condition === 'always()') continue;
      assert.match(condition, /^steps\.latest\.outputs\.latest == 'true'( && \(.*\))?$/, `${name}: ${step}`);
    }
  }
  const qa = workflow('qa-deploy.yml');
  assert.match(qa, /latest: \$\{\{ steps.latest.outputs.latest \}\}/);
  for (const job of ['promote-staging', 'promote-production', 'deploy-backend-production']) {
    assert.match(qa, new RegExp(`  ${job}:\\n[\\s\\S]*?if: .*needs.deploy-qa.outputs.latest == 'true'`), job);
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
