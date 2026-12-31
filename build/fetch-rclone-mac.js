'use strict';
// Downloads the official macOS rclone binary into vendor/rclone and checks its SHA-256
// against rclone's own SHA256SUMS. Usage: node build/fetch-rclone-mac.js [arm64|amd64]
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const arch = process.argv[2] || 'arm64';
if (!['arm64', 'amd64'].includes(arch)) throw new Error(`Unsupported architecture: ${arch}`);
const BASE = 'https://downloads.rclone.org';
const vendor = path.join(__dirname, '..', 'vendor');

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

(async () => {
  const version = (await get(`${BASE}/version.txt`)).toString('utf8').trim().split(/\s+/).pop();
  if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error(`Unexpected rclone version: ${version}`);
  const name = `rclone-${version}-osx-${arch}`;
  const sums = (await get(`${BASE}/${version}/SHA256SUMS`)).toString('utf8');
  const line = sums.split('\n').find((l) => l.trim().endsWith(`${name}.zip`));
  if (!line) throw new Error(`${name}.zip is not listed in SHA256SUMS`);
  const zip = await get(`${BASE}/${version}/${name}.zip`);
  const got = crypto.createHash('sha256').update(zip).digest('hex');
  if (got !== line.trim().split(/\s+/)[0]) throw new Error('SHA-256 mismatch, refusing to use this rclone');
  const tmp = path.join(vendor, 'rclone-mac.zip');
  const out = path.join(vendor, 'rclone');
  fs.writeFileSync(tmp, zip);
  try { fs.writeFileSync(out, execFileSync('unzip', ['-p', tmp, `${name}/rclone`], { maxBuffer: 512 * 1024 * 1024 })); }
  finally { fs.rmSync(tmp, { force: true }); }
  fs.chmodSync(out, 0o755);
  console.log(`${name}: checksum OK, saved to vendor/rclone`);
})().catch((e) => { console.error(e.message); process.exit(1); });
