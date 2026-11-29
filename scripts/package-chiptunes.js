// Chiptunes Library Packager & Manifest Generator
// Packages oz's chiptune collection from G:/My Drive/other-staging/Chiptunes into dist/chiptunes/

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const sourceBase = 'G:/My Drive/other-staging/Chiptunes';
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const distChiptunes = path.join(rootDir, 'dist/chiptunes');
const unrarExe = path.join(rootDir, 'tools/unrar.exe');

console.log('=== PACKAGING CHIPTUNES LIBRARY ===\n');

if (!fs.existsSync(sourceBase)) {
  console.error(`Source folder not found: ${sourceBase}`);
  process.exit(1);
}

fs.mkdirSync(distChiptunes, { recursive: true });
fs.mkdirSync(path.join(distChiptunes, 'MOD'), { recursive: true });
fs.mkdirSync(path.join(distChiptunes, 'XM'), { recursive: true });
fs.mkdirSync(path.join(distChiptunes, 'S3M'), { recursive: true });
fs.mkdirSync(path.join(distChiptunes, 'IT'), { recursive: true });
fs.mkdirSync(path.join(distChiptunes, 'SPC'), { recursive: true });

const manifestItems = [];

// Helper to clean ASCII strings
function cleanStr(buf, start, len) {
  let s = '';
  for (let i = 0; i < len; i++) {
    const ch = buf[start + i];
    if (ch === 0) break;
    s += String.fromCharCode(ch);
  }
  return s.trim();
}

// 1. MOD files (78)
console.log('Processing MOD files...');
const modDir = path.join(sourceBase, 'MOD');
const modFiles = fs.readdirSync(modDir).filter(f => f.toLowerCase().endsWith('.mod'));
for (const f of modFiles) {
  const src = path.join(modDir, f);
  const dst = path.join(distChiptunes, 'MOD', f);
  fs.copyFileSync(src, dst);
  const stat = fs.statSync(dst);

  // Extract song title from MOD (first 20 bytes)
  const buf = fs.readFileSync(dst);
  const title = cleanStr(buf, 0, 20) || path.basename(f, path.extname(f));

  manifestItems.push({
    id: `mod-${manifestItems.length}`,
    name: f,
    title: title,
    format: 'mod',
    category: 'MOD',
    subpath: `MOD/${f}`,
    size: stat.size
  });
}
console.log(`Packaged ${modFiles.length} MOD files.`);

// 2. XM files (495)
console.log('Processing XM files...');
const xmDir = path.join(sourceBase, 'XM');
const xmFiles = fs.readdirSync(xmDir).filter(f => f.toLowerCase().endsWith('.xm'));
for (const f of xmFiles) {
  const src = path.join(xmDir, f);
  const dst = path.join(distChiptunes, 'XM', f);
  fs.copyFileSync(src, dst);
  const stat = fs.statSync(dst);

  // Extract song title from XM (offset 17, 20 bytes)
  let title = path.basename(f, path.extname(f));
  try {
    const fd = fs.openSync(dst, 'r');
    const headerBuf = Buffer.alloc(40);
    fs.readSync(fd, headerBuf, 0, 40, 0);
    fs.closeSync(fd);
    const parsedTitle = cleanStr(headerBuf, 17, 20);
    if (parsedTitle) title = parsedTitle;
  } catch (e) {}

  manifestItems.push({
    id: `xm-${manifestItems.length}`,
    name: f,
    title: title,
    format: 'xm',
    category: 'XM',
    subpath: `XM/${f}`,
    size: stat.size
  });
}
console.log(`Packaged ${xmFiles.length} XM files.`);

// 3. S3M files (5 in Other/)
console.log('Processing S3M files...');
const otherDir = path.join(sourceBase, 'Other');
const s3mFiles = fs.readdirSync(otherDir).filter(f => f.toLowerCase().endsWith('.s3m'));
for (const f of s3mFiles) {
  const src = path.join(otherDir, f);
  const dst = path.join(distChiptunes, 'S3M', f);
  fs.copyFileSync(src, dst);
  const stat = fs.statSync(dst);

  const buf = fs.readFileSync(dst);
  const title = cleanStr(buf, 0, 28) || path.basename(f, path.extname(f));

  manifestItems.push({
    id: `s3m-${manifestItems.length}`,
    name: f,
    title: title,
    format: 's3m',
    category: 'S3M',
    subpath: `S3M/${f}`,
    size: stat.size
  });
}
console.log(`Packaged ${s3mFiles.length} S3M files.`);

// 4. IT files (12)
console.log('Processing IT files...');
const itDir = path.join(sourceBase, 'IT');
const itFiles = fs.readdirSync(itDir).filter(f => f.toLowerCase().endsWith('.it'));
for (const f of itFiles) {
  const src = path.join(itDir, f);
  const dst = path.join(distChiptunes, 'IT', f);
  fs.copyFileSync(src, dst);
  const stat = fs.statSync(dst);

  const buf = fs.readFileSync(dst);
  const title = cleanStr(buf, 4, 26) || path.basename(f, path.extname(f));

  manifestItems.push({
    id: `it-${manifestItems.length}`,
    name: f,
    title: title,
    format: 'it',
    category: 'IT',
    subpath: `IT/${f}`,
    size: stat.size
  });
}
console.log(`Packaged ${itFiles.length} IT files.`);

// 5. SPC & RSN files (264)
console.log('Processing RSN/SPC files...');
const rsnDir = path.join(sourceBase, 'RSN');

// 5a. The 1 standalone SPC in root (smbb-04.spc)
const rootSpc = path.join(rsnDir, 'smbb-04.spc');
if (fs.existsSync(rootSpc)) {
  const dst = path.join(distChiptunes, 'SPC', 'smbb-04.spc');
  fs.copyFileSync(rootSpc, dst);
  const buf = fs.readFileSync(dst);
  const songTitle = cleanStr(buf, 0x2E, 32);
  const gameTitle = cleanStr(buf, 0x4E, 32);
  const artist = cleanStr(buf, 0xB1, 32);
  const stat = fs.statSync(dst);

  manifestItems.push({
    id: `spc-${manifestItems.length}`,
    name: 'smbb-04.spc',
    title: songTitle || 'At the Movement',
    game: gameTitle || 'Seijuu Maden - Beasts & Blades',
    artist: artist || 'Hai12',
    format: 'spc',
    category: 'SPC',
    subpath: `SPC/smbb-04.spc`,
    size: stat.size
  });
}

// 5b. Unpack primary track from each of the 263 .rsn archives
const tempUnpack = 'C:/Users/oz/AppData/Local/Temp/spc-unpack-batch';
fs.mkdirSync(tempUnpack, { recursive: true });

const rsnFiles = fs.readdirSync(rsnDir).filter(f => f.toLowerCase().endsWith('.rsn'));
console.log(`Unpacking ${rsnFiles.length} .rsn game archives...`);

let spcCount = 0;
for (let i = 0; i < rsnFiles.length; i++) {
  const rsnFile = rsnFiles[i];
  const rsnPath = path.join(rsnDir, rsnFile);
  const gameName = path.basename(rsnFile, '.rsn');

  try {
    // List files inside RSN archive
    const listOut = execFileSync(unrarExe, ['lb', rsnPath], { encoding: 'utf8' });
    const spcList = listOut.split(/\r?\n/).map(s => s.trim()).filter(s => s.toLowerCase().endsWith('.spc'));

    if (spcList.length === 0) continue;

    // Pick first track (usually track 01 / title screen)
    const targetSpc = spcList[0];
    const outSpcName = `${gameName}.spc`;
    const targetDst = path.join(distChiptunes, 'SPC', outSpcName);

    // If already extracted, read metadata directly
    if (fs.existsSync(targetDst)) {
      const buf = fs.readFileSync(targetDst);
      const songTitle = cleanStr(buf, 0x2E, 32);
      const gameTitle = cleanStr(buf, 0x4E, 32);
      const artist = cleanStr(buf, 0xB1, 32);
      const stat = fs.statSync(targetDst);

      manifestItems.push({
        id: `spc-${manifestItems.length}`,
        name: outSpcName,
        title: songTitle || gameName,
        game: gameTitle || gameName,
        artist: artist || 'SNES',
        format: 'spc',
        category: 'SPC',
        subpath: `SPC/${outSpcName}`,
        size: stat.size
      });
      spcCount++;
      continue;
    }

    // Extract that single SPC file directly into tempUnpack
    execFileSync(unrarExe, ['e', '-y', rsnPath, targetSpc, tempUnpack + '/']);
    const extractedFile = path.join(tempUnpack, path.basename(targetSpc));

    if (fs.existsSync(extractedFile)) {
      fs.copyFileSync(extractedFile, targetDst);
      fs.unlinkSync(extractedFile);

      const buf = fs.readFileSync(targetDst);
      const songTitle = cleanStr(buf, 0x2E, 32);
      const gameTitle = cleanStr(buf, 0x4E, 32);
      const artist = cleanStr(buf, 0xB1, 32);
      const stat = fs.statSync(targetDst);

      manifestItems.push({
        id: `spc-${manifestItems.length}`,
        name: outSpcName,
        title: songTitle || gameName,
        game: gameTitle || gameName,
        artist: artist || 'SNES',
        format: 'spc',
        category: 'SPC',
        subpath: `SPC/${outSpcName}`,
        size: stat.size
      });
      spcCount++;
    }
  } catch (err) {
    console.warn(`Could not unpack ${rsnFile}:`, err.message);
  }

  if ((i + 1) % 50 === 0 || i === rsnFiles.length - 1) {
    console.log(`  [${i + 1}/${rsnFiles.length}] processed...`);
  }
}
console.log(`Packaged ${spcCount + 1} SPC files.`);

// 6. Write manifest
const manifest = {
  version: '1.0.0',
  generatedAt: new Date().toISOString(),
  totalItems: manifestItems.length,
  categories: {
    MOD: manifestItems.filter(m => m.category === 'MOD').length,
    XM: manifestItems.filter(m => m.category === 'XM').length,
    S3M: manifestItems.filter(m => m.category === 'S3M').length,
    IT: manifestItems.filter(m => m.category === 'IT').length,
    SPC: manifestItems.filter(m => m.category === 'SPC').length
  },
  items: manifestItems
};

const manifestPath = path.join(distChiptunes, 'manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

// Also place chiptunes.json in dist/ root for easy top-level fetch
fs.writeFileSync(path.join(rootDir, 'dist/chiptunes.json'), JSON.stringify(manifest));

console.log(`\n=== MANIFEST CREATED ===`);
console.log(`Total chiptune files: ${manifest.totalItems}`);
console.log(JSON.stringify(manifest.categories, null, 2));
console.log(`Manifest written to: ${manifestPath}`);
