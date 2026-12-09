'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const bash = process.platform === 'win32' ? path.join(process.env.ProgramFiles, 'Git', 'bin', 'bash.exe') : 'bash';
const posix = (value) => value.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`);

function archive(t, { missingFile = false, id = 'abc-123-1', uploadFails = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jouster-archive-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'index.html'), '<html>release</html>');
  if (!missingFile) fs.writeFileSync(path.join(dir, 'build-info.json'), '{"sha":"abc"}');
  const log = path.join(dir, 'aws.log');
  fs.writeFileSync(path.join(dir, 'aws'), [
    '#!/usr/bin/env bash',
    'printf "%s\\n" "$*" >> "$AWS_LOG"',
    'if [[ "$1 $2" == "s3 cp" && "$FAIL_UPLOAD" == "true" ]]; then exit 9; fi',
    '',
  ].join('\n'), { mode: 0o755 });
  const result = spawnSync(bash, [path.join(__dirname, 'frontend-release.sh'), 'archive', posix(dir), id], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}${path.delimiter}${process.env.PATH}`,
      AWS_LOG: posix(log),
      FAIL_UPLOAD: String(uploadFails),
      RELEASES_BUCKET: 'test-releases',
    },
  });
  return { ...result, calls: fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '' };
}

test('archive uploads the exact build to a run-specific URI and prints only that URI', (t) => {
  const result = archive(t);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 's3://test-releases/builds/abc-123-1');
  assert.match(result.calls, /s3 cp .*s3:\/\/test-releases\/builds\/abc-123-1\/ --recursive --only-show-errors/);
});

test('archive rejects incomplete builds or unsafe IDs before calling AWS', (t) => {
  for (const options of [{ missingFile: true }, { id: '../wrong-prefix' }]) {
    const result = archive(t, options);
    assert.notEqual(result.status, 0);
    assert.equal(result.calls, '');
    assert.equal(result.stdout, '');
  }
});

test('failed archive uploads cannot emit a promotable source URI', (t) => {
  const result = archive(t, { uploadFails: true });
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
});
