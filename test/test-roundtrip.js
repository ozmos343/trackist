import fs from 'node:fs';
import path from 'node:path';
import { readXrns } from '../src/reader.js';
import { writeXrns } from '../src/writer.js';
import { dumpSongSummary } from '../src/dump.js';

async function runRoundTripTest(songPath, outputDir) {
  console.log(`\n================================================================================`);
  console.log(`Testing file: ${path.basename(songPath)}`);
  console.log(`================================================================================`);

  const fileBytes = fs.readFileSync(songPath);
  console.log(`Original file size: ${fileBytes.length} bytes`);

  // Step 1: Read into model
  const t0 = Date.now();
  const song = await readXrns(fileBytes);
  const readTime = Date.now() - t0;
  console.log(`Parsed into song model in ${readTime}ms`);

  // Dump summary
  const summary = dumpSongSummary(song);
  console.log('\n' + summary + '\n');

  // Step 2: Write out model untouched
  const t1 = Date.now();
  const outBytes = await writeXrns(song);
  const writeTime = Date.now() - t1;
  console.log(`Wrote model back to .xrns in ${writeTime}ms`);
  console.log(`Exported file size: ${outBytes.length} bytes`);

  // Save exported file
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  const outPath = path.join(outputDir, path.basename(songPath));
  fs.writeFileSync(outPath, outBytes);
  console.log(`Saved exported file to: ${outPath}`);

  // Step 3: Re-read exported file to verify integrity
  const song2 = await readXrns(outBytes);

  // Verify XML tag counts for section names and starts
  const origZip = await (await import('../src/zip.js')).readZip(fileBytes);
  const outZip = await (await import('../src/zip.js')).readZip(outBytes);
  const origXml = new TextDecoder().decode(origZip['Song.xml']);
  const outXml = new TextDecoder().decode(outZip['Song.xml']);

  const countMatches = (str, regex) => (str.match(regex) || []).length;
  const origSections = countMatches(origXml, /<SectionName>/g);
  const outSections = countMatches(outXml, /<SectionName>/g);
  const origStarts = countMatches(origXml, /<IsSectionStart>/g);
  const outStarts = countMatches(outXml, /<IsSectionStart>/g);

  console.log(`Original Song.xml size: ${origXml.length} bytes | Exported Song.xml size: ${outXml.length} bytes`);
  console.log(`SectionName tags: ${origSections} orig -> ${outSections} exported`);
  console.log(`IsSectionStart tags: ${origStarts} orig -> ${outStarts} exported`);

  assertEq('SectionName tag count', outSections, origSections);
  assertEq('IsSectionStart tag count', outStarts, origStarts);

  // Assertions
  console.log('\n--- Verifying Model Equivalence ---');
  assertEq('doc_version', song.docVersion, song2.docVersion);
  assertEq('SongName', song.global.songName, song2.global.songName);
  assertEq('Artist', song.global.artist, song2.global.artist);
  assertEq('BPM', song.global.bpm, song2.global.bpm);
  assertEq('LPB', song.global.lpb, song2.global.lpb);
  assertEq('TPL', song.global.tpl, song2.global.tpl);
  assertEq('Tracks count', song.tracks.length, song2.tracks.length);
  assertEq('Sequence length', song.sequence.length, song2.sequence.length);
  assertEq('Patterns count', song.patterns.length, song2.patterns.length);
  assertEq('Instruments count', song.instruments.length, song2.instruments.length);

  // Compare sequence entries including sections
  for (let i = 0; i < song.sequence.length; i++) {
    const seq1 = song.sequence[i];
    const seq2 = song2.sequence[i];
    assertEq(`Sequence ${i} pattern`, seq1.pattern !== undefined ? seq1.pattern : seq1, seq2.pattern !== undefined ? seq2.pattern : seq2);
    assertEq(`Sequence ${i} isSectionStart`, Boolean(seq1.isSectionStart), Boolean(seq2.isSectionStart));
    assertEq(`Sequence ${i} sectionName`, seq1.sectionName || '', seq2.sectionName || '');
  }

  // Compare tracks
  for (let i = 0; i < song.tracks.length; i++) {
    assertEq(`Track ${i} name`, song.tracks[i].name, song2.tracks[i].name);
    assertEq(`Track ${i} type`, song.tracks[i].type, song2.tracks[i].type);
  }

  // Compare instruments and samples
  for (let i = 0; i < song.instruments.length; i++) {
    const inst1 = song.instruments[i];
    const inst2 = song2.instruments[i];
    assertEq(`Inst ${i} name`, inst1.name, inst2.name);
    assertEq(`Inst ${i} samples count`, inst1.samples.length, inst2.samples.length);
    for (let s = 0; s < inst1.samples.length; s++) {
      const s1 = inst1.samples[s];
      const s2 = inst2.samples[s];
      assertEq(`Inst ${i} Samp ${s} name`, s1.name, s2.name);
      assertEq(`Inst ${i} Samp ${s} baseNote`, s1.baseNote, s2.baseNote);
      if (s1.data && s2.data) {
        assertEq(`Inst ${i} Samp ${s} audio bytes`, s1.data.byteLength, s2.data.byteLength);
      }
    }
  }

  // Compare patterns
  for (let p = 0; p < song.patterns.length; p++) {
    const p1 = song.patterns[p];
    const p2 = song2.patterns[p];
    assertEq(`Pattern ${p} lines count`, p1.numberOfLines, p2.numberOfLines);
    for (let t = 0; t < p1.tracks.length; t++) {
      const pt1 = p1.tracks[t];
      const pt2 = p2.tracks[t];
      const l1Keys = Object.keys(pt1.lines);
      const l2Keys = Object.keys(pt2.lines);
      assertEq(`Pat ${p} Trk ${t} lines count`, l1Keys.length, l2Keys.length);
      for (const lKey of l1Keys) {
        const line1 = pt1.lines[lKey];
        const line2 = pt2.lines[lKey];
        if (line1 && line2) {
          assertEq(`Pat ${p} Trk ${t} Line ${lKey} notes count`, line1.noteColumns.length, line2.noteColumns.length);
          assertEq(`Pat ${p} Trk ${t} Line ${lKey} fx count`, line1.effectColumns.length, line2.effectColumns.length);
        }
      }
    }
  }

  console.log(`\n>>> ROUND-TRIP TEST PASSED FOR: ${path.basename(songPath)} <<<\n`);
  return outPath;
}

function assertEq(label, actual, expected) {
  if (actual !== expected) {
    throw new Error(`Assertion failed for ${label}: actual "${actual}" !== expected "${expected}"`);
  }
}

async function main() {
  const renoiseSongsDir = 'C:/Program Files/Renoise 2.8.0/Songs';
  const outputDir = path.resolve(import.meta.dirname, '../output');

  const testSongs = [
    'DemoSong - Sunjammer - I Understand Now.xrns',
    'Tutorial - Beat Slicing.xrns',
    'DemoSong - Daed - Bears.xrns'
  ];

  for (const songName of testSongs) {
    const fullPath = path.join(renoiseSongsDir, songName);
    if (fs.existsSync(fullPath)) {
      await runRoundTripTest(fullPath, outputDir);
    } else {
      console.warn(`File not found: ${fullPath}`);
    }
  }
}

main().catch(err => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
