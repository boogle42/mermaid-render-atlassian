import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GECKO_ID, manifestFor } from '../scripts/build.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const base = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));

test('manifest version matches package.json', () => {
  assert.equal(base.version, pkg.version);
});

test('chrome manifest keeps service worker and omits gecko settings', () => {
  const m = manifestFor(base, 'chrome');
  assert.equal(m.background.service_worker, 'background.js');
  assert.equal(m.background.scripts, undefined);
  assert.equal(m.browser_specific_settings, undefined);
  assert.equal(m.web_accessible_resources, undefined);
});

test('firefox manifest uses background scripts, ESM chunks, short name, and declares no data collection', () => {
  const m = manifestFor(base, 'firefox');
  assert.equal(m.name, 'Mermaid Render: Jira, Confluence & Bitbucket');
  assert.ok(m.name.length <= 45, `Firefox name length ${m.name.length} exceeds 45`);
  assert.deepEqual(m.background.scripts, ['background.js']);
  assert.equal(m.background.type, 'module');
  assert.equal(m.background.service_worker, undefined);
  assert.deepEqual(m.web_accessible_resources?.[0]?.resources, [
    'vendor/mermaid.esm.min.mjs',
    'vendor/chunks/mermaid.esm.min/*.mjs',
  ]);
  assert.equal(m.browser_specific_settings.gecko.id, GECKO_ID);
  assert.equal(m.browser_specific_settings.gecko.strict_min_version, '142.0');
  assert.deepEqual(m.browser_specific_settings.gecko.data_collection_permissions.required, ['none']);
});

test('manifestFor rejects unknown targets', () => {
  assert.throws(() => manifestFor(base, 'unknown'));
});
