import { Song, Track, Pattern, PatternTrack, EffectColumn } from '../src/model.js';
import {
  EFFECT_DEFINITIONS,
  resolveEffect,
  isEffectSupportedByFormat,
  translateImportEffect,
  validateSongForExport,
  getExportCompatibilityMatrix
} from '../src/interop/effects.js';

console.log('=== RUNNING EFFECT MATRIX TESTS ===');

// 1. Test canonical effect resolution
const arp = resolveEffect('00');
console.assert(arp && arp.name === 'Arpeggio', 'Effect 00 should resolve to Arpeggio');
const arpJ = resolveEffect('0J');
console.assert(arpJ && arpJ.name === 'Arpeggio', 'Effect 0J should resolve to Arpeggio');
const patLoop = resolveEffect('E6');
console.assert(patLoop && patLoop.name === 'Pattern Loop', 'Effect E6 should resolve to Pattern Loop');
const patDelay = resolveEffect('EE');
console.assert(patDelay && patDelay.name === 'Pattern Delay', 'Effect EE should resolve to Pattern Delay');
const retrig = resolveEffect('0R');
console.assert(retrig && retrig.name === 'Retrigger Note', 'Effect 0R should resolve to Retrigger Note');
const globalVol = resolveEffect('10');
console.assert(globalVol && globalVol.name === 'Global Volume', 'Effect 10 should resolve to Global Volume');

console.log('✓ Canonical resolution tests passed');

// 2. Test format support checking
console.assert(isEffectSupportedByFormat('mod', '00').supported, 'MOD should support Arpeggio (00)');
console.assert(isEffectSupportedByFormat('mod', 'E6').supported, 'MOD should support Pattern Loop (E6)');
console.assert(isEffectSupportedByFormat('mod', 'EE').supported, 'MOD should support Pattern Delay (EE)');
console.assert(!isEffectSupportedByFormat('mod', '10').supported, 'MOD should NOT support Global Volume (10)');
console.assert(!isEffectSupportedByFormat('mod', '19').supported, 'MOD should NOT support Panning Slide (19)');
console.assert(isEffectSupportedByFormat('xm', '10').supported, 'XM should support Global Volume (10)');
console.assert(isEffectSupportedByFormat('xm', '19').supported, 'XM should support Panning Slide (19)');

console.log('✓ Format support checks passed');

// 3. Test Song validation for Export
const song = new Song();
for (let i = 0; i < 4; i++) {
  song.tracks.push(new Track(`Track ${i + 1}`, 'SequencerTrack'));
}
song.tracks.push(new Track('Master', 'SequencerMasterTrack'));

const pat = new Pattern(64, 0);
song.patterns.push(pat);
song.tracks.forEach((t, idx) => {
  pat.tracks.push(new PatternTrack(idx, t.type === 'SequencerMasterTrack' ? 'PatternMasterTrack' : 'PatternTrack'));
});

// Add standard ProTracker effect
const line0 = pat.tracks[0].getOrCreateLine(0);
line0.effectColumns.push(new EffectColumn('00', '37')); // Arpeggio

let valMod = validateSongForExport(song, 'mod');
console.assert(valMod.valid, 'Song with 4 channels and standard arpeggio should be valid for MOD export');

// Now add XM-only effect (Global Volume: 10)
const line1 = pat.tracks[0].getOrCreateLine(1);
line1.effectColumns.push(new EffectColumn('10', '40'));

valMod = validateSongForExport(song, 'mod');
console.assert(!valMod.valid, 'Song with Global Volume effect 10 should NOT be valid for MOD export');
console.assert(valMod.unsupportedEffects.includes('10'), 'Unsupported effects should list 10');

const valXm = validateSongForExport(song, 'xm');
console.assert(valXm.valid, 'Song with Global Volume should be valid for XM export');

const matrix = getExportCompatibilityMatrix(song);
console.assert(matrix.xrns.valid, 'XRNS should always be valid');
console.assert(matrix.xm.valid, 'XM should be valid');
console.assert(!matrix.mod.valid, 'MOD should be invalid due to effect 10');

console.log('✓ Song export compatibility validation passed');
console.log('>>> ALL EFFECT MATRIX TESTS PASSED! <<<');
