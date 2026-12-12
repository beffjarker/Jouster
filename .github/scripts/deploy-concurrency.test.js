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
});

test('merges deploy QA only; staging and production are separate promotions', () => {
  const qa = workflow('qa-deploy.yml');
  assert.doesNotMatch(qa, /uses: \.\/\.github\/workflows\//, 'QA must not chain into other deployments');
  assert.doesNotMatch(qa, /name: (staging|production|backend-prod)\b/);
  assert.match(qa, /environment:\r?\n\s+name: qa\r?\n/);
  assert.ok(qa.indexOf('Archive this exact build') < qa.indexOf('Deploy to QA S3 bucket'),
    'QA must archive before serving a build-info.json that names the archive');
  assert.match(qa, /archive: \$archive/);

  const staging = workflow('promote-frontend-staging.yml');
  assert.doesNotMatch(staging, /workflow_call:/);
  assert.match(staging, /workflow_dispatch:/);
  assert.match(staging, /\.archive \/\/ empty/);
});

test('production releases need one approval and ship the same commit to backend then frontend', () => {
  const release = workflow('release-production.yml');
  assert.match(release, /^  workflow_dispatch:/m);
  assert.doesNotMatch(release, /^  (push|workflow_call|schedule):/m);
  assert.equal(release.match(/name: production\r?\n/g)?.length, 1, 'exactly one approval gate');
  assert.match(release, /  approve:\r?\n[\s\S]*?environment:\r?\n\s+name: production\r?\n/);
  assert.match(release, /  backend:\r?\n\s+needs: \[plan, approve\]\r?\n\s+uses: \.\/\.github\/workflows\/deploy-backend-prod\.yml/);
  assert.match(release, /  frontend:\r?\n\s+needs: \[plan, backend\]\r?\n\s+uses: \.\/\.github\/workflows\/promote-frontend-production\.yml/);
  assert.match(release, /ref: \$\{\{ needs\.plan\.outputs\.sha \}\}/);
  assert.match(release, /expected_sha: \$\{\{ needs\.plan\.outputs\.sha \}\}/);
  assert.match(release, /environment: production-frontend/);

  const backend = workflow('deploy-backend-prod.yml');
  assert.doesNotMatch(backend, /workflow_dispatch:/, 'production backend deploys only through the approved release');
  assert.match(backend, /ref:\r?\n[\s\S]*?required: true/);
  assert.doesNotMatch(backend, /github\.sha/, 'backend must build, tag and verify the released commit');
  assert.equal(backend.match(/ref: \$\{\{ env\.DEPLOY_SHA \}\}/g)?.length, 2, 'both jobs check out the released commit');

  const frontend = workflow('promote-frontend-production.yml');
  assert.match(frontend, /name: \$\{\{ inputs\.environment \|\| 'production' \}\}/);
  assert.match(frontend, /environment:\r?\n\s+type: string\r?\n\s+default: production/);
  assert.match(workflow('rollback-frontend-production.yml'), /name: production/);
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
