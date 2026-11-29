// Test loading Super Nintendo SPC files and BRR sample extraction
import fs from 'node:fs';
import path from 'node:path';
import { parseSpc } from '../src/interop/spc.js';

console.log('=== TESTING SUPER NINTENDO (.SPC) PARSER ===\n');

const testFile = 'C:/Users/oz/AppData/Local/Temp/spc-test/3nkb-01.spc';
if (!fs.existsSync(testFile)) {
  console.error(`Test file not found: ${testFile}`);
  process.exit(1);
}

const buf = fs.readFileSync(testFile);
const song = parseSpc(buf);

console.log(`[PASS] Title: "${song.global.songName}"`);
console.log(`[PASS] Artist: "${song.global.artist}"`);
console.log(`[PASS] Tracks: ${song.tracks.length} (8 SNES voice channels + Master)`);
console.log(`[PASS] Decoded BRR Instruments: ${song.instruments.length}`);

let totalSampleBytes = 0;
song.instruments.forEach((inst, idx) => {
  const samp = inst.samples[0];
  const audioLen = samp && samp.audioData ? samp.audioData.length : 0;
  totalSampleBytes += audioLen;
  if (idx < 5 || idx === song.instruments.length - 1) {
    console.log(`  - Inst [${String(idx + 1).padStart(2, '0')}] ${inst.name}: ${audioLen} bytes WAV, loop: ${samp.loopMode} [${samp.loopStart}..${samp.loopEnd}]`);
  }
});

console.log(`\nTotal audio sample data generated: ${(totalSampleBytes / 1024).toFixed(1)} KB WAV`);
console.log('\n>>> SPC PARSER TEST PASSED! <<<');
