// Human-readable summary dumper for Renoise Song model

export function dumpSongSummary(song) {
  const lines = [];

  lines.push('================================================================================');
  lines.push(` SONG SUMMARY: "${song.global.songName}" by ${song.global.artist}`);
  lines.push(` Renoise doc_version: ${song.docVersion} | Playback Engine: v${song.global.playbackEngineVersion}`);
  lines.push('================================================================================');
  lines.push(` Tempo: ${song.global.bpm} BPM | LPB: ${song.global.lpb} | TPL: ${song.global.tpl} | Octave: ${song.global.octave}`);
  lines.push(` Time Signature: ${song.global.signatureNumerator}/${song.global.signatureDenominator}`);
  lines.push(` Sequence Length: ${song.sequence.length} patterns | Unique Patterns in Pool: ${song.patterns.length}`);
  lines.push(` Total Tracks: ${song.tracks.length} | Total Instruments: ${song.instruments.length}`);
  lines.push('');

  lines.push('--------------------------------------------------------------------------------');
  lines.push(' TRACKS & ROUTING');
  lines.push('--------------------------------------------------------------------------------');
  song.tracks.forEach((t, i) => {
    const typeLabel = t.type.replace('Sequencer', '').replace('Track', '');
    const stateBadge = t.state === 'Active' ? '[Active]' : `[${t.state}]`;
    const solo = t.soloed ? ' SOLO' : '';
    lines.push(` [${String(i).padStart(2, '0')}] ${typeLabel.padEnd(8)} "${t.name}" ${stateBadge}${solo} (Cols: ${t.visibleNoteColumns} note, ${t.visibleEffectColumns} fx | Color: ${t.color})`);
  });
  lines.push('');

  lines.push('--------------------------------------------------------------------------------');
  lines.push(' INSTRUMENTS & SAMPLES');
  lines.push('--------------------------------------------------------------------------------');
  song.instruments.forEach((inst, i) => {
    const activeSamples = inst.samples.filter(s => s.name || s.data);
    lines.push(` [${String(i).padStart(2, '0')}] Instrument: "${inst.name}" (${inst.samples.length} sample slot(s), ${activeSamples.length} active)`);
    inst.samples.forEach((s, sIdx) => {
      const dataSize = s.data ? `${(s.data.byteLength / 1024).toFixed(1)} KB` : 'no audio data';
      const loop = s.loopMode !== 'Off' ? `Loop: ${s.loopMode} [${s.loopStart}..${s.loopEnd}]` : 'Loop: Off';
      lines.push(`      - Sample ${sIdx}: "${s.name}" (BaseNote: ${s.baseNote}, Vol: ${s.volume}, Pan: ${s.panning}, ${loop}, ${dataSize})`);
    });
    if (inst.splitMap.length > 0) {
      lines.push(`      - Keyzones: ${inst.splitMap.length} mapping(s) defined`);
    }
  });
  lines.push('');

  lines.push('--------------------------------------------------------------------------------');
  lines.push(' PATTERN SEQUENCE');
  lines.push('--------------------------------------------------------------------------------');
  const seqDisplay = song.sequence.map((entry, seqIdx) => {
    const patIdx = typeof entry === 'number' ? entry : entry.pattern;
    const section = entry && entry.isSectionStart ? `[${entry.sectionName}] ` : '';
    return `${section}${seqIdx}:${patIdx}`;
  }).join(' -> ');
  lines.push(` ${seqDisplay}`);
  lines.push('');

  lines.push('--------------------------------------------------------------------------------');
  lines.push(' PATTERN DATA BREAKDOWN');
  lines.push('--------------------------------------------------------------------------------');
  let totalNotes = 0;
  let totalEffects = 0;
  let totalAutomations = 0;

  song.patterns.forEach((pat, pIdx) => {
    let patNotes = 0;
    let patEffects = 0;
    let patAutos = 0;

    pat.tracks.forEach(pTrack => {
      for (const line of Object.values(pTrack.lines)) {
        if (line.noteColumns) {
          patNotes += line.noteColumns.filter(nc => !nc.isEmpty()).length;
        }
        if (line.effectColumns) {
          patEffects += line.effectColumns.filter(ec => !ec.isEmpty()).length;
        }
      }
      patAutos += pTrack.automations.length;
    });

    totalNotes += patNotes;
    totalEffects += patEffects;
    totalAutomations += patAutos;

    if (patNotes > 0 || patEffects > 0 || patAutos > 0 || pIdx < 5) {
      lines.push(` Pattern ${String(pIdx).padStart(2, '0')}: ${pat.numberOfLines} lines | Notes: ${patNotes} | Effects: ${patEffects} | Automations: ${patAutos}`);
    }
  });

  lines.push('');
  lines.push(` Total Note Events across Song: ${totalNotes}`);
  lines.push(` Total Effect Events across Song: ${totalEffects}`);
  lines.push(` Total Automations across Song: ${totalAutomations}`);
  lines.push('================================================================================');

  return lines.join('\n');
}
