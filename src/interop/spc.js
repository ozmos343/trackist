// Super Nintendo SNES SPC700 / SPC loader for Renoise Song Model
// Extracts ID666 metadata and decodes 16-bit PCM samples from BRR compressed RAM

import { Song, Track, Instrument, Sample, Pattern, PatternTrack } from '../model.js';
import { pcm16ToWav } from './wav-helper.js';

export function isSpcFormat(buf) {
  if (buf.length < 33) return false;
  const magic = String.fromCharCode(...buf.subarray(0, 11));
  return magic === 'SNES-SPC700';
}

export function parseSpc(uint8Array) {
  const buf = uint8Array;
  if (!isSpcFormat(buf)) {
    throw new Error('Not a valid SNES SPC700 file (missing SNES-SPC700 magic header).');
  }

  // 1. ID666 Metadata parsing
  const cleanStr = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0) break;
      s += String.fromCharCode(bytes[i]);
    }
    return s.trim();
  };

  const songTitle = cleanStr(buf.subarray(0x2E, 0x4E));
  const gameTitle = cleanStr(buf.subarray(0x4E, 0x6E));
  const dumper = cleanStr(buf.subarray(0x6E, 0x7E));
  const artist = cleanStr(buf.subarray(0xB1, 0xD1));
  const comments = cleanStr(buf.subarray(0x7E, 0x9E));

  const song = new Song();
  song.global.songName = songTitle || gameTitle || 'SNES SPC Track';
  song.global.artist = artist || gameTitle || 'Super Nintendo';
  song.global.bpm = 125;
  song.global.lpb = 4;
  song.global.tpl = 6;

  // 2. Setup 8 SNES voice tracks
  for (let v = 1; v <= 8; v++) {
    const trk = new Track(`Voice ${v}`, 'SequencerTrack');
    trk.panning = (v % 2 === 1) ? 0.35 : 0.65;
    song.tracks.push(trk);
  }
  song.tracks.push(new Track('Master', 'SequencerMasterTrack'));

  // 3. Decode BRR samples from 64 KB RAM
  const ramOffset = 0x100;
  if (buf.length >= ramOffset + 0x10000 + 128) {
    const ram = buf.subarray(ramOffset, ramOffset + 0x10000);
    const dspRegisters = buf.subarray(ramOffset + 0x10000, ramOffset + 0x10000 + 128);
    const dirPage = dspRegisters[0x5D];
    const dirOffset = dirPage * 256;

    // Scan sample directory table
    const seenAddresses = new Set();
    let instIndex = 1;

    for (let i = 0; i < 64; i++) {
      const entryOffset = dirOffset + i * 4;
      if (entryOffset + 4 > ram.length) break;

      const start = ram[entryOffset] | (ram[entryOffset + 1] << 8);
      const loop = ram[entryOffset + 2] | (ram[entryOffset + 3] << 8);

      if (start === 0 && loop === 0) continue;
      if (start >= ram.length - 9) continue;
      if (seenAddresses.has(start)) continue;
      seenAddresses.add(start);

      // Decode BRR blocks
      const decoded = decodeBrr(ram, start, loop);
      if (decoded && decoded.pcm && decoded.pcm.length > 0) {
        const instName = `SNES Smp ${String(instIndex).padStart(2, '0')} [0x${start.toString(16).padStart(4, '0')}]`;
        const inst = new Instrument(instName);

        const samp = new Sample(instName, 48); // Base note C-4
        samp.sampleRate = 32000;
        samp.volume = 1.0;

        if (decoded.hasLoop && decoded.loopSampleIdx < decoded.pcm.length) {
          samp.loopMode = 'Forward';
          samp.loopStart = decoded.loopSampleIdx;
          samp.loopEnd = decoded.pcm.length;
        } else {
          samp.loopMode = 'Off';
        }

        samp.audioData = pcm16ToWav(decoded.pcm, 32000);
        inst.addSample(samp);
        song.instruments.push(inst);
        instIndex++;
      }
    }
  }

  // If no samples were found, create a fallback instrument
  if (song.instruments.length === 0) {
    const inst = new Instrument('SNES Voice');
    inst.addSample(new Sample('Default', 48));
    song.instruments.push(inst);
  }

  // 4. Create initial pattern sequence
  song.sequence = [0];
  const pat = new Pattern(64);
  song.tracks.forEach((track, tIdx) => {
    const pTrack = new PatternTrack();
    pTrack.numberOfLines = 64;
    pat.tracks.push(pTrack);
  });
  song.patterns.push(pat);

  return song;
}

// Decode SNES BRR blocks into signed 16-bit PCM array
function decodeBrr(ram, startOffset, loopOffset) {
  let ptr = startOffset;
  const pcm = [];
  let p1 = 0, p2 = 0;
  let loopSampleIdx = 0;
  let hasLoop = false;
  let isLoopEnabled = false;
  let blockCount = 0;
  const maxBlocks = 8192; // Prevent infinite loop on corrupt RAM

  while (ptr <= ram.length - 9 && blockCount < maxBlocks) {
    if (ptr === loopOffset && !hasLoop) {
      loopSampleIdx = pcm.length;
      hasLoop = true;
    }

    const header = ram[ptr++];
    const shift = header >> 4;
    const filter = (header >> 2) & 3;
    const isLoop = (header & 2) !== 0;
    if (isLoop) isLoopEnabled = true;
    const isEnd = (header & 1) !== 0;

    for (let b = 0; b < 8; b++) {
      const byteVal = ram[ptr++];
      let n1 = (byteVal >> 4) & 0xF;
      if (n1 >= 8) n1 -= 16;
      let n2 = byteVal & 0xF;
      if (n2 >= 8) n2 -= 16;

      for (const n of [n1, n2]) {
        let s = (shift <= 12) ? ((n << shift) >> 1) : ((n < 0) ? -2048 : 0);
        if (filter === 1) {
          s += p1 + ((-p1) >> 4);
        } else if (filter === 2) {
          s += (p1 << 1) + ((-((p1 << 1) + p1)) >> 5) - p2 + (p2 >> 4);
        } else if (filter === 3) {
          s += (p1 << 1) + ((-(p1 + (p1 << 2) + (p1 << 3))) >> 6) - p2 + (((p2 << 1) + p2) >> 4);
        }
        s = Math.max(-32768, Math.min(32767, s | 0));
        p2 = p1;
        p1 = s;
        pcm.push(s);
      }
    }

    blockCount++;
    if (isEnd) break;
  }

  return {
    pcm: new Int16Array(pcm),
    loopSampleIdx,
    hasLoop: hasLoop && isLoopEnabled
  };
}
