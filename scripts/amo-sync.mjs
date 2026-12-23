// Syncs the Firefox Add-ons (AMO) listing metadata and screenshots via API v5.
// Credentials are read from AMO_JWT_ISSUER / AMO_JWT_SECRET env vars or
// ~/.sidehustle/mozilla.credentials (override with AMO_CREDENTIALS_FILE).
import { createHmac, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GECKO_ID } from './build.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const API_BASE = 'https://addons.mozilla.org/api/v5';
const ADDON_PATH = `/addons/addon/${encodeURIComponent(GECKO_ID)}/`;

const HOMEPAGE_URL = 'https://github.com/boogle42/mermaid-render-atlassian';
const SUPPORT_URL = 'https://github.com/boogle42/mermaid-render-atlassian/issues';
const CONTRIBUTIONS_URL = 'https://ko-fi.com/jamiegoodfellow';

const PREVIEWS = [
  {
    file: '1-diagrams-light.png',
    caption: 'Mermaid diagrams rendered inline in Jira, Confluence and Bitbucket',
  },
  {
    file: '2-dark-mode.png',
    caption: 'Matches light and dark mode, with Show source to toggle back',
  },
  {
    file: '3-full-screen.png',
    caption: 'Full screen viewer with zoom and pan',
  },
];

function parseCredentialsFile(filePath) {
  const vars = {};
  for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }
  return vars;
}

function loadCredentials() {
  let issuer = process.env.AMO_JWT_ISSUER?.trim() ?? '';
  let secret = process.env.AMO_JWT_SECRET?.trim() ?? '';
  const credsPath =
    process.env.AMO_CREDENTIALS_FILE ?? join(homedir(), '.sidehustle', 'mozilla.credentials');

  if ((!issuer || !secret) && existsSync(credsPath)) {
    const fileVars = parseCredentialsFile(credsPath);
    issuer ||= fileVars.AMO_JWT_ISSUER?.trim() ?? '';
    secret ||= fileVars.AMO_JWT_SECRET?.trim() ?? '';
  }

  if (!issuer || !secret) {
    throw new Error(
      `Missing AMO_JWT_ISSUER or AMO_JWT_SECRET. Set them in env vars or ${credsPath}.`,
    );
  }
  return { issuer, secret };
}

function signJwt({ issuer, secret }) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({ iss: issuer, jti: randomUUID(), iat: now, exp: now + 60 });
  const signature = createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

async function amoRequest(creds, method, path, { json, formData } = {}) {
  const headers = { Authorization: `JWT ${signJwt(creds)}` };
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (formData !== undefined) {
    body = formData;
  }
  const res = await fetch(`${API_BASE}${path}`, { method, headers, body });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    throw new Error(`AMO ${method} ${path} failed (HTTP ${res.status}):\n${detail}`);
  }
  return data;
}

function loadListingContent() {
  const manifest = JSON.parse(readFileSync(`${root}src/manifest.json`, 'utf8'));
  const summary = manifest.description.trim();

  const listingMd = readFileSync(`${root}store/listing.md`, 'utf8');
  const descMatch = listingMd.match(/\*\*Description:\*\*\s*\n\s*```[^\n]*\n([\s\S]*?)\n```/);
  if (!descMatch) throw new Error('Could not find fenced Description block in store/listing.md');
  const description = descMatch[1].trim();

  const privacyMd = readFileSync(`${root}PRIVACY.md`, 'utf8');
  const privacyPolicy = privacyMd
    .replace(/^#\s+Privacy policy\s*\n+/i, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^- /gm, '• ')
    .trim();

  return { summary, description, privacyPolicy };
}

function printSummary(label, addon) {
  console.log(`\n=== ${label} ===`);
  console.log(`Name: ${addon.name?.['en-US'] ?? JSON.stringify(addon.name)}`);
  console.log(`Slug: ${addon.slug}`);
  console.log(`GUID: ${addon.guid}`);
  console.log(`Status: ${addon.status}`);
  console.log(`Current version: ${addon.current_version?.version ?? '(none)'}`);
  console.log(`Categories: ${JSON.stringify(addon.categories)}`);
  console.log(`Homepage: ${addon.homepage?.url?.['en-US'] ?? addon.homepage?.['en-US'] ?? addon.homepage ?? '(none)'}`);
  console.log(`Support URL: ${addon.support_url?.url?.['en-US'] ?? addon.support_url?.['en-US'] ?? addon.support_url ?? '(none)'}`);
  console.log(`Contributions URL: ${addon.contributions_url?.url ?? addon.contributions_url ?? '(none)'}`);
  console.log(`Has privacy policy: ${Boolean(addon.has_privacy_policy ?? addon.privacy_policy)}`);
  console.log(`Icon URL: ${addon.icon_url ?? '(none)'}`);
  console.log(`Previews: ${addon.previews?.length ?? 0}`);
  for (const p of addon.previews ?? []) {
    console.log(`  [${p.position}] id=${p.id} caption=${JSON.stringify(p.caption?.['en-US'] ?? p.caption ?? null)}`);
  }
  console.log(`Listing URL: ${addon.url ?? '(none)'}`);
  console.log(`Edit URL: https://addons.mozilla.org/en-US/developers/addon/${addon.slug}/edit`);
}

async function waitForPreviews(creds, ids) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const addon = await amoRequest(creds, 'GET', ADDON_PATH);
    const byId = new Map((addon.previews ?? []).map((p) => [p.id, p]));
    if (ids.every((id) => byId.get(id)?.image_size)) return;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

async function main() {
  const replacePreviews = process.argv.includes('--replace-previews');
  const creds = loadCredentials();
  const { summary, description, privacyPolicy } = loadListingContent();

  const before = await amoRequest(creds, 'GET', ADDON_PATH);
  printSummary('Current AMO listing', before);

  console.log('\nUpdating AMO listing metadata...');
  const payload = {
    categories: { firefox: ['web-development'] },
    summary: { 'en-US': summary },
    description: { 'en-US': description },
    homepage: { 'en-US': HOMEPAGE_URL },
    support_url: { 'en-US': SUPPORT_URL },
    contributions_url: CONTRIBUTIONS_URL,
    privacy_policy: { 'en-US': privacyPolicy },
  };
  await amoRequest(creds, 'PATCH', ADDON_PATH, { json: payload });
  console.log('Metadata updated.');

  const existingPreviews = before.previews ?? [];
  if (replacePreviews && existingPreviews.length > 0) {
    console.log(`Deleting ${existingPreviews.length} existing preview(s)...`);
    for (const p of existingPreviews) {
      await amoRequest(creds, 'DELETE', `${ADDON_PATH}previews/${p.id}/`);
    }
  }

  if (replacePreviews || existingPreviews.length === 0) {
    const createdIds = [];
    for (let i = 0; i < PREVIEWS.length; i++) {
      const { file } = PREVIEWS[i];
      const filePath = `${root}store/out/${file}`;
      const bytes = readFileSync(filePath);
      const formData = new FormData();
      formData.append('image', new Blob([bytes], { type: 'image/png' }), file);
      formData.append('position', String(i));
      console.log(`Uploading preview ${i}: ${file}...`);
      const created = await amoRequest(creds, 'POST', `${ADDON_PATH}previews/`, { formData });
      createdIds.push(created.id);
    }
    await waitForPreviews(creds, createdIds);
    for (let i = 0; i < PREVIEWS.length; i++) {
      await amoRequest(creds, 'PATCH', `${ADDON_PATH}previews/${createdIds[i]}/`, {
        json: { caption: { 'en-US': PREVIEWS[i].caption } },
      });
      console.log(`  Set caption on preview id=${createdIds[i]}`);
    }
  } else if (existingPreviews.length === PREVIEWS.length) {
    const sorted = [...existingPreviews].sort((a, b) => a.position - b.position);
    let updated = 0;
    for (let i = 0; i < PREVIEWS.length; i++) {
      const currentCaption = sorted[i].caption?.['en-US'] ?? null;
      if (currentCaption === PREVIEWS[i].caption) continue;
      await amoRequest(creds, 'PATCH', `${ADDON_PATH}previews/${sorted[i].id}/`, {
        json: { caption: { 'en-US': PREVIEWS[i].caption } },
      });
      console.log(`Set caption on preview id=${sorted[i].id}`);
      updated++;
    }
    if (updated === 0) console.log('All screenshot captions are already up to date.');
  } else {
    console.log(
      `Skipping screenshot upload (${existingPreviews.length} preview(s) already exist; pass --replace-previews to replace).`,
    );
  }

  const after = await amoRequest(creds, 'GET', ADDON_PATH);
  printSummary('Updated AMO listing', after);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
