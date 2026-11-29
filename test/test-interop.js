import fs from 'node:fs';
import path from 'node:path';
import { parseMod, writeMod } from '../src/interop/mod.js';
import { parseXm, writeXm } from '../src/interop/xm.js';
import { parseS3m, writeS3m } from '../src/interop/s3m.js';
import { importModule, exportModule } from '../src/interop/index.js';
import { writeXrns } from '../src/writer.js';
import { dumpSongSummary } from '../src/dump.js';

// Create a synthetic valid ProTracker .MOD in memory
function createTestMod() {
  const buf = new Uint8Array(1084 + 2 * 64 * 4 * 4 + 2000);
  const encoder = new TextEncoder();

  // Song title (20 bytes)
  const title = encoder.encode('Interop MOD Test');
  buf.set(title, 0);

  // Sample 1 header at offset 20
  const sName = encoder.encode('Test Synth');
  buf.set(sName, 20);
  buf[20 + 22] = 0; // length high byte
  buf[20 + 23] = 250; // length in words = 250 -> 500 bytes
  buf[20 + 24] = 0; // finetune
  buf[20 + 25] = 64; // volume = 64
  buf[20 + 26] = 0; // loop start
  buf[20 + 27] = 0;
  buf[20 + 28] = 0; // loop len
  buf[20 + 29] = 1;

  // Song length at 950
  buf[950] = 2; // 2 orders
  buf[951] = 0; // restart
  buf[952] = 0; // order 0 = pat 0
  buf[953] = 1; // order 1 = pat 1

  // Format tag "M.K." at 1080
  buf.set([0x4D, 0x2E, 0x4B, 0x2E], 1080);

  // Pattern data at 1084
  // Write a C-3 note on channel 0, row 0 with sample 1 (period 428 = 0x01AC)
  // b0 = (sampleHigh & 0xF0) | (period >> 8) = 0x00 | 0x01 = 0x01
  // b1 = period & 0xFF = 0xAC
  // b2 = (sampleLow << 4) | fx = (1 << 4) = 0x10
  // b3 = 0x00
  buf[1084] = 0x01;
  buf[1084 + 1] = 0xAC;
  buf[1084 + 2] = 0x10;
  buf[1084 + 3] = 0x00;

  // Sample audio data follows patterns (offset = 1084 + 2 * 64 * 4 * 4 = 1084 + 2048 = 3132)
  const sampleStart = 1084 + 2 * 64 * 4 * 4;
  for (let i = 0; i < 500; i++) {
    // A simple sine wave
    buf[sampleStart + i] = Math.round(Math.sin(i * 0.1) * 100);
  }

  return buf.subarray(0, sampleStart + 500);
}

// Create a synthetic valid FastTracker II .XM in memory
function createTestXm() {
  const headerSize = 276;
  const numChannels = 4;
  const numPatterns = 1;
  const numInstruments = 1;

  // Pattern data: 1 pattern of 64 rows, 4 channels
  // Row 0 has C-4 (note 49) on channel 0 with inst 1
  const patData = [];
  // Row 0
  // Ch 0: note=49, inst=1
  patData.push(0x80 | 0x03, 49, 1);
  // Ch 1, 2, 3: empty
  patData.push(0x80, 0x80, 0x80);
  // Rows 1..63 empty (each row 4 channels with mask 0x80)
  for (let r = 1; r < 64; r++) {
    patData.push(0x80, 0x80, 0x80, 0x80);
  }

  const patHeaderLen = 9;
  const packedPatSize = patData.length;

  // Sample data: 400 bytes delta sine wave
  const sampleLen = 400;
  const sampleHeaderLen = 40;
  const instHeaderLen = 29 + 4 + 96 + 48 + 48 + 14 + sampleHeaderLen;

  const totalLen = 60 + headerSize + patHeaderLen + packedPatSize + instHeaderLen + sampleLen;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);
  const encoder = new TextEncoder();

  // "Extended Module: "
  buf.set(encoder.encode('Extended Module: '), 0);
  // Song name
  buf.set(encoder.encode('Interop XM Test'), 17);
  buf[37] = 0x1A;
  buf.set(encoder.encode('FastTracker v2.00   '), 38);
  view.setUint16(58, 0x0104, true); // version 1.04
  view.setUint32(60, headerSize, true);
  view.setUint16(64, 1, true); // song len
  view.setUint16(66, 0, true); // restart
  view.setUint16(68, numChannels, true);
  view.setUint16(70, numPatterns, true);
  view.setUint16(72, numInstruments, true);
  view.setUint16(74, 1, true); // linear freq
  view.setUint16(76, 6, true); // speed
  view.setUint16(78, 130, true); // bpm
  buf[80] = 0; // order 0 = pat 0

  // Pattern header at offset 60 + 276 = 336
  const patOffset = 60 + headerSize;
  view.setUint32(patOffset, patHeaderLen, true);
  buf[patOffset + 4] = 0; // packing type
  view.setUint16(patOffset + 5, 64, true); // num rows
  view.setUint16(patOffset + 7, packedPatSize, true);
  buf.set(patData, patOffset + patHeaderLen);

  // Instrument header
  const instOffset = patOffset + patHeaderLen + packedPatSize;
  view.setUint32(instOffset, 29 + 4 + 96 + 48 + 48 + 14, true);
  buf.set(encoder.encode('XM Lead Synth'), instOffset + 4);
  buf[instOffset + 26] = 0;
  view.setUint16(instOffset + 27, 1, true); // 1 sample
  view.setUint32(instOffset + 29, sampleHeaderLen, true);

  // Sample header
  const sHeaderOffset = instOffset + 29 + 4 + 96 + 48 + 48 + 14;
  view.setUint32(sHeaderOffset, sampleLen, true);
  view.setUint32(sHeaderOffset + 4, 0, true); // loop start
  view.setUint32(sHeaderOffset + 8, sampleLen, true); // loop len
  buf[sHeaderOffset + 12] = 64; // vol
  buf[sHeaderOffset + 13] = 0;  // finetune
  buf[sHeaderOffset + 14] = 1;  // loop forward
  buf[sHeaderOffset + 15] = 128; // pan
  buf[sHeaderOffset + 16] = 0;  // rel note
  buf.set(encoder.encode('Sine Sample'), sHeaderOffset + 18);

  // Sample data (delta values)
  const sDataOffset = sHeaderOffset + sampleHeaderLen;
  let prev = 0;
  for (let i = 0; i < sampleLen; i++) {
    const cur = Math.round(Math.sin(i * 0.15) * 80);
    const delta = (cur - prev) & 0xFF;
    buf[sDataOffset + i] = delta;
    prev = cur;
  }

  return buf;
}

async function runInteropTests() {
  console.log('=== RUNNING INTEROP TESTS ===\n');

  // Test 1: MOD Import -> Song Model -> XRNS Export
  console.log('Testing ProTracker .MOD import & export...');
  const modBytes = createTestMod();
  const modSong = await importModule(modBytes, 'test.mod');
  console.log(`Parsed MOD: "${modSong.global.songName}", ${modSong.tracks.length} tracks, ${modSong.instruments.length} instruments`);
  console.log(dumpSongSummary(modSong));

  const outDir = path.resolve(import.meta.dirname, '../output');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const modXrnsBytes = await writeXrns(modSong);
  console.log(`Converted MOD to .xrns: ${modXrnsBytes.length} bytes`);
  fs.writeFileSync(path.join(outDir, 'interop-mod-converted.xrns'), modXrnsBytes);
  console.log('Saved to output/interop-mod-converted.xrns');

  // Test 2: XM Import -> Song Model -> XRNS Export
  console.log('\nTesting FastTracker II .XM import & export...');
  const xmBytes = createTestXm();
  const xmSong = await importModule(xmBytes, 'test.xm');
  console.log(`Parsed XM: "${xmSong.global.songName}", ${xmSong.tracks.length} tracks, ${xmSong.instruments.length} instruments, BPM: ${xmSong.global.bpm}`);
  console.log(dumpSongSummary(xmSong));

  const xmXrnsBytes = await writeXrns(xmSong);
  console.log(`Converted XM to .xrns: ${xmXrnsBytes.length} bytes`);
  fs.writeFileSync(path.join(outDir, 'interop-xm-converted.xrns'), xmXrnsBytes);
  console.log('Saved to output/interop-xm-converted.xrns');

  // Test 3: Full Round-trip tests for .MOD, .S3M, .XM
  console.log('\n--- VERIFYING WRITER ROUND-TRIPS ---');

  // MOD Round-trip
  console.log('\nTesting .MOD writer round-trip:');
  const writtenModBytes = writeMod(modSong);
  const reMod = parseMod(writtenModBytes);
  console.log(`Re-read MOD: "${reMod.global.songName}", seq: ${reMod.sequence.length}, tracks: ${reMod.tracks.length}, insts: ${reMod.instruments.length}`);
  if (reMod.global.songName !== modSong.global.songName) throw new Error('MOD song name mismatch');
  if (reMod.sequence.length !== modSong.sequence.length) throw new Error('MOD sequence mismatch');
  const modSample = reMod.instruments[0].samples[0];
  if (!modSample || !modSample.data || modSample.data.length < 500) throw new Error('MOD sample data missing');
  console.log('MOD round-trip passed!');

  // S3M Round-trip
  console.log('\nTesting .S3M writer round-trip:');
  const s3mOutBytes = writeS3m(modSong);
  const reS3m = parseS3m(s3mOutBytes);
  console.log(`Re-read S3M: "${reS3m.global.songName}", seq: ${reS3m.sequence.length}, tracks: ${reS3m.tracks.length}, insts: ${reS3m.instruments.length}`);
  if (reS3m.global.songName !== modSong.global.songName) throw new Error('S3M song name mismatch');
  if (reS3m.sequence.length !== modSong.sequence.length) throw new Error('S3M sequence mismatch');
  const s3mSample = reS3m.instruments[0].samples[0];
  if (!s3mSample || !s3mSample.data || s3mSample.data.length < 500) throw new Error('S3M sample data missing');
  console.log('S3M round-trip passed!');

  // XM Round-trip
  console.log('\nTesting .XM writer round-trip:');
  const writtenXmBytes = writeXm(xmSong);
  const reXm = parseXm(writtenXmBytes);
  console.log(`Re-read XM: "${reXm.global.songName}", seq: ${reXm.sequence.length}, tracks: ${reXm.tracks.length}, insts: ${reXm.instruments.length}`);
  if (reXm.global.songName !== xmSong.global.songName) throw new Error('XM song name mismatch');
  if (reXm.sequence.length !== xmSong.sequence.length) throw new Error('XM sequence mismatch');
  const xmSample = reXm.instruments[0].samples[0];
  if (!xmSample || !xmSample.data || xmSample.data.length < 400) throw new Error('XM sample data missing');
  console.log('XM round-trip passed!');

  console.log('\n>>> ALL INTEROP AND WRITER ROUND-TRIP TESTS PASSED! <<<');
}

runInteropTests().catch(err => {
  console.error('Interop test error:', err);
  process.exit(1);
});
