import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distChiptunes = path.join(rootDir, 'dist/chiptunes');
const manifestPath = path.join(distChiptunes, 'manifest.json');
const manifestJsonPath = path.join(rootDir, 'dist/chiptunes.json');

if (!fs.existsSync(manifestPath)) {
  console.error('manifest.json not found at:', manifestPath);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

function cleanStr(buf, offset, length) {
  if (offset + length > buf.length) return '';
  const slice = buf.subarray(offset, offset + length);
  let str = '';
  for (let i = 0; i < slice.length; i++) {
    const b = slice[i];
    if (b === 0) break;
    if (b >= 32 && b <= 126) str += String.fromCharCode(b);
    else str += ' ';
  }
  return str.trim();
}

function extractArtistFromText(lines, filename) {
  let artist = '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const match = trimmed.replace(/^#\s*/, '').split('/')[0].trim();
      if (match && match.length > 1 && !match.toLowerCase().startsWith('instrument')) {
        artist = match;
        break;
      }
    }
    const byMatch = trimmed.match(/^(?:by|made by|author|tracked by|composed by)\s*:?\s*([^/\\()]+)/i);
    if (byMatch && byMatch[1].trim()) {
      const candidate = byMatch[1].trim();
      if (candidate.length > 1 && !candidate.toLowerCase().startsWith('instrument')) {
        artist = candidate;
        break;
      }
    }
    if (trimmed.includes('@')) {
      const u = trimmed.split('@')[0].trim();
      if (u.length > 2 && !u.includes(' ')) {
        artist = u;
        break;
      }
    }
  }

  if (!artist && filename) {
    const base = path.basename(filename, path.extname(filename));
    const parts = base.split(' - ');
    if (parts.length > 1) {
      const prefix = parts[0].trim();
      if (!prefix.match(/^(setup|crack|installer|key|keygen|patch|trainer|music|ost)/i)) {
        artist = prefix;
      }
    }
  }
  return artist;
}

console.log('Enriching chiptunes library metadata for 848 files...');

let withArtist = 0;

for (const item of manifest.items) {
  const filePath = path.join(distChiptunes, item.subpath);
  if (!fs.existsSync(filePath)) continue;

  const buf = fs.readFileSync(filePath);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  if (item.format === 'xm') {
    try {
      item.channels = view.getUint16(68, true);
      item.patterns = view.getUint16(70, true);
      item.instruments = view.getUint16(72, true);

      let offset = 60 + view.getUint32(60, true);
      for (let p = 0; p < item.patterns; p++) {
        if (offset + 8 >= buf.length) break;
        const patHeaderLen = view.getUint32(offset, true);
        const packedSize = view.getUint16(offset + 7, true);
        offset += patHeaderLen + packedSize;
      }

      const instNames = [];
      for (let i = 0; i < item.instruments; i++) {
        if (offset + 29 >= buf.length) break;
        const instHeaderSize = view.getUint32(offset, true);
        const nameBytes = buf.subarray(offset + 4, offset + 26);
        const name = String.fromCharCode(...nameBytes).replace(/\0/g, '').trim();
        if (name) instNames.push(name);
        const numSamples = view.getUint16(offset + 27, true);
        if (numSamples > 0 && offset + 29 < buf.length) {
          const sampleHeaderSize = view.getUint32(offset + 29, true);
          let sampDataOffset = offset + instHeaderSize + (numSamples * sampleHeaderSize);
          for (let s = 0; s < numSamples; s++) {
            const sHeader = offset + instHeaderSize + (s * sampleHeaderSize);
            if (sHeader + 4 <= buf.length) {
              const sampLen = view.getUint32(sHeader, true);
              sampDataOffset += sampLen;
            }
          }
          offset = sampDataOffset;
        } else {
          offset += instHeaderSize || 29;
        }
      }

      const extracted = extractArtistFromText(instNames, item.name);
      if (extracted) item.artist = extracted;

      const messageLines = instNames.filter(n => !n.match(/^Instrument\s*\d+$/i));
      if (messageLines.length > 0) {
        item.message = messageLines.slice(0, 12).join('\n');
      }
    } catch (e) {}
  } else if (item.format === 'mod') {
    try {
      item.instruments = 31;
      const sampleNames = [];
      for (let i = 0; i < 31; i++) {
        const sName = cleanStr(buf, 20 + i * 30, 22);
        if (sName) sampleNames.push(sName);
      }
      // Magic at 1080
      let ch = 4;
      if (buf.length >= 1084) {
        const magic = cleanStr(buf, 1080, 4);
        if (magic === '8CHN' || magic === 'CD81' || magic === 'OKTA') ch = 8;
        else if (magic === '6CHN') ch = 6;
        else if (magic && magic.endsWith('CH')) ch = parseInt(magic, 10) || 4;
      }
      item.channels = ch;

      // Extract artist
      const extracted = extractArtistFromText(sampleNames, item.name);
      if (extracted) item.artist = extracted;

      const messageLines = sampleNames.filter(n => !n.match(/^Sample\s*\d+$/i));
      if (messageLines.length > 0) {
        item.message = messageLines.slice(0, 12).join('\n');
      }
    } catch (e) {}
  } else if (item.format === 'it') {
    try {
      item.patterns = view.getUint16(38, true);
      item.instruments = view.getUint16(34, true);
      item.channels = 64; // Max IT channels

      // Check IT message
      const flags = view.getUint16(18, true);
      if (flags & 1) {
        const msgLen = view.getUint16(54, true);
        const msgOffset = view.getUint32(56, true);
        if (msgOffset + msgLen <= buf.length) {
          const msg = cleanStr(buf, msgOffset, Math.min(msgLen, 500));
          if (msg) {
            item.message = msg;
            const lines = msg.split('\n');
            const extracted = extractArtistFromText(lines, item.name);
            if (extracted) item.artist = extracted;
          }
        }
      }
      if (!item.artist) {
        const extracted = extractArtistFromText([], item.name);
        if (extracted) item.artist = extracted;
      }
    } catch (e) {}
  } else if (item.format === 's3m') {
    try {
      item.channels = 32;
      item.instruments = view.getUint16(34, true);
      item.patterns = view.getUint16(36, true);
      if (!item.artist) {
        const extracted = extractArtistFromText([], item.name);
        if (extracted) item.artist = extracted;
      }
    } catch (e) {}
  } else if (item.format === 'spc') {
    item.channels = 8; // Super Nintendo S-DSP always has 8 hardware voices
  }

  if (item.artist) withArtist++;
}

console.log(`Enrichment complete: ${manifest.items.length} items processed. Items with artist: ${withArtist}`);

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
fs.writeFileSync(manifestJsonPath, JSON.stringify(manifest, null, 2));

console.log('Updated manifest.json and chiptunes.json successfully.');
