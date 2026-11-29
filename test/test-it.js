// Test loading all 12 Impulse Tracker (.IT) files from the chiptune collection
import fs from 'node:fs';
import path from 'node:path';
import { parseIt } from '../src/interop/it.js';

const itDir = 'G:/My Drive/other-staging/Chiptunes/IT';
console.log('=== TESTING IMPULSE TRACKER (.IT) PARSER ===\n');

if (!fs.existsSync(itDir)) {
  console.error(`Directory not found: ${itDir}`);
  process.exit(1);
}

const files = fs.readdirSync(itDir).filter(f => f.toLowerCase().endsWith('.it'));
console.log(`Found ${files.length} .IT files to test.\n`);

let passed = 0;
let failed = 0;

for (const file of files) {
  const filePath = path.join(itDir, file);
  const buf = fs.readFileSync(filePath);
  try {
    const song = parseIt(buf);
    const numTracks = song.tracks.length;
    const numPatterns = song.patterns.length;
    const numInsts = song.instruments.length;
    const totalLines = song.patterns.reduce((sum, p) => sum + p.numberOfLines, 0);

    let totalNotes = 0;
    for (const pat of song.patterns) {
      for (const trk of pat.tracks) {
        for (const line of Object.values(trk.lines)) {
          if (line && line.noteColumns && line.noteColumns[0] && line.noteColumns[0].note && line.noteColumns[0].note !== '---') {
            totalNotes++;
          }
        }
      }
    }

    console.log(`[PASS] ${file.padEnd(45)} | Tracks: ${String(numTracks).padStart(2)} | Patterns: ${String(numPatterns).padStart(2)} | Insts: ${String(numInsts).padStart(2)} | Notes: ${String(totalNotes).padStart(4)} | "${song.global.songName}"`);
    passed++;
  } catch (err) {
    console.error(`[FAIL] ${file}: ${err.message}`);
    failed++;
  }
}

console.log(`\n=== RESULTS: ${passed} PASSED, ${failed} FAILED ===`);
if (failed > 0) process.exit(1);
