// Assembles the loadable extensions in dist/<target>/: src/ with a target
// manifest, plus the vendored Mermaid bundle.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const TARGETS = ['chrome', 'firefox'];
export const GECKO_ID = 'mermaid-render-atlassian@boogle42.github.io';

export function manifestFor(base, target) {
  const manifest = structuredClone(base);
  if (target === 'chrome') return manifest;
  if (target === 'firefox') {
    manifest.name = 'Mermaid Render: Jira, Confluence & Bitbucket';
    manifest.background = {
      scripts: [base.background.service_worker],
      type: base.background.type,
    };
    manifest.web_accessible_resources = [
      {
        resources: [
          'vendor/mermaid.esm.min.mjs',
          'vendor/chunks/mermaid.esm.min/*.mjs',
        ],
        matches: ['https://*/*', 'http://*/*'],
      },
    ];
    manifest.browser_specific_settings = {
      gecko: {
        id: GECKO_ID,
        strict_min_version: '142.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    };
    return manifest;
  }
  throw new Error(`Unknown build target "${target}". Expected one of: ${TARGETS.join(', ')}`);
}

export function build(target) {
  if (!TARGETS.includes(target)) {
    throw new Error(`Unknown build target "${target}". Expected one of: ${TARGETS.join(', ')}`);
  }
  const base = JSON.parse(readFileSync(`${root}src/manifest.json`, 'utf8'));
  const out = `${root}dist/${target}`;

  rmSync(out, { recursive: true, force: true });
  cpSync(`${root}src`, out, { recursive: true });
  writeFileSync(`${out}/manifest.json`, `${JSON.stringify(manifestFor(base, target), null, 2)}\n`);
  mkdirSync(`${out}/vendor`, { recursive: true });
  if (target === 'firefox') {
    cpSync(`${root}node_modules/mermaid/dist/mermaid.esm.min.mjs`, `${out}/vendor/mermaid.esm.min.mjs`);
    cpSync(
      `${root}node_modules/mermaid/dist/chunks/mermaid.esm.min`,
      `${out}/vendor/chunks/mermaid.esm.min`,
      { recursive: true, filter: (src) => !src.endsWith('.map') },
    );
  } else {
    cpSync(`${root}node_modules/mermaid/dist/mermaid.min.js`, `${out}/vendor/mermaid.min.js`);
  }
  cpSync(`${root}node_modules/mermaid/LICENSE`, `${out}/vendor/MERMAID-LICENSE`);

  console.log(`Built ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2] ?? 'all';
  if (arg === 'all') {
    rmSync(`${root}dist`, { recursive: true, force: true });
    for (const target of TARGETS) build(target);
  } else {
    build(arg);
  }
}
