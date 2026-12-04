import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const COVERS_DIR = path.join(ROOT, 'public', 'covers');
const PUBLIC_DIR = path.join(ROOT, 'public');

const REQUIRED_COVERS = [
  'blueprint-grid.svg',
  'type-specimen.svg',
  'architectural-lines.svg',
  'monolith-study.svg',
];

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css']);

function walkFiles(dir, exts = null) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (!exts || exts.has(path.extname(entry.name).toLowerCase())) {
      results.push(full);
    }
  }
  return results;
}

const errors = [];

// 1. Verify all 4 SVG covers exist and are valid <svg files
for (const filename of REQUIRED_COVERS) {
  const coverPath = path.join(COVERS_DIR, filename);
  if (!fs.existsSync(coverPath)) {
    errors.push(`Missing cover SVG: public/covers/${filename}`);
    continue;
  }
  const content = fs.readFileSync(coverPath, 'utf8').trim();
  if (!/<svg\b[^>]*>/i.test(content) || !/<\/svg>\s*$/i.test(content)) {
    errors.push(`Invalid SVG markup in public/covers/${filename}`);
  }
  if (!/viewBox\s*=\s*["'][^"']+["']/i.test(content)) {
    errors.push(`Missing viewBox in public/covers/${filename}`);
  }
}

// 2. Scan src/ for banned patterns & broken local image paths
const srcFiles = walkFiles(SRC_DIR, SOURCE_EXTENSIONS);
assert.ok(srcFiles.length > 0, 'No source files found under src/');

const BANNED_PATTERNS = [
  { name: 'transition: all', regex: /transition\s*:\s*all\b/gi },
  { name: 'transition-all', regex: /\btransition-all\b/gi },
  { name: '100vw', regex: /\b100vw\b/gi },
  { name: 'from-purple', regex: /\bfrom-purple\b/gi },
  { name: 'from-indigo', regex: /\bfrom-indigo\b/gi },
  { name: '#8b5cf6', regex: /#8b5cf6\b/gi },
  { name: '#6366f1', regex: /#6366f1\b/gi },
];

// Match local asset paths such as '/covers/blueprint-grid.svg' or "/images/logo.png"
const LOCAL_ASSET_REGEX = /["'`](\/[a-zA-Z0-9_.\-/]+\.(?:svg|png|jpe?g|webp|gif|ico))["'`]/gi;

let checkedAssets = 0;

for (const file of srcFiles) {
  const rel = path.relative(ROOT, file).replaceAll('\\', '/');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    for (const rule of BANNED_PATTERNS) {
      rule.regex.lastIndex = 0;
      if (rule.regex.test(line)) {
        errors.push(`Banned pattern "${rule.name}" found in ${rel}:${idx + 1} -> ${line.trim()}`);
      }
    }

    LOCAL_ASSET_REGEX.lastIndex = 0;
    let match;
    while ((match = LOCAL_ASSET_REGEX.exec(line)) !== null) {
      const assetUrl = match[1];
      // Ignore Next.js special icon convention or API URLs if any
      if (assetUrl.startsWith('/api/')) continue;
      checkedAssets += 1;
      const diskPath = path.join(PUBLIC_DIR, assetUrl.slice(1));
      if (!fs.existsSync(diskPath)) {
        errors.push(`Broken local image/asset path "${assetUrl}" referenced in ${rel}:${idx + 1}`);
      }
    }
  });
}

if (errors.length > 0) {
  console.error(`Static check FAILED with ${errors.length} issue(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Static check PASSED: 4/4 SVG covers verified, ${srcFiles.length} src files scanned, ${checkedAssets} local asset reference(s) verified, 0 banned patterns.`
);
