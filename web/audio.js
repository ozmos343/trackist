// Web Audio Engine & Scheduler for Renoise Web Tracker

import { stringToMidiNote } from '../src/model.js';
import { wavToPcm } from '../src/interop/wav-helper.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.trackNodes = [];
    this.sendNodes = [];
    this.isPlaying = false;
    this.song = null;

    // Transport state
    this.currentSeqIndex = 0;
    this.currentLineIndex = 0;
    this.nextNoteTime = 0;
    this.timerId = null;
    this.lookahead = 25.0; // ms
    this.scheduleAheadTime = 0.1; // seconds

    // Callbacks
    this.onPositionChange = null;
    this.onStateChange = null;

    // Active voices for note off / cut
    this.activeVoices = new Map(); // trackIndex -> array of active source nodes
    this.lastTrackInstrument = new Map(); // trackIndex -> last played instrument index

    // Loop modes: 'song' | 'pattern' | 'range'
    this.loopMode = 'song';
    this.loopRange = { start: 0, end: 0 };

    // Pattern loop (0E6x / ZL) & Pattern delay (0EEx / ZE) states
    this.trackLoopStart = new Map();
    this.trackLoopCount = new Map();
    this.patternDelayRemaining = 0;
    this.lastTonePortaSpeed = new Map();
    this.lastVolSlide = new Map();
  }

  async init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.8, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (e) {}
    }
    if (this.song) {
      if (!this.trackNodes || this.trackNodes.length === 0) {
        this.buildMixer();
      }
      await this.decodeAllSamples();
    }
    return this.ctx;
  }

  async loadSong(song) {
    this.stop();
    this.song = song;
    this.currentSeqIndex = 0;
    this.currentLineIndex = 0;
    this.lastTrackInstrument.clear();
    if (this.ctx) {
      this.buildMixer();
      await this.decodeAllSamples();
    }
  }

  buildMixer() {
    if (!this.ctx || !this.song) return;

    // Disconnect old nodes
    for (const tn of this.trackNodes) {
      if (tn.gain) tn.gain.disconnect();
      if (tn.panner) tn.panner.disconnect();
    }
    this.trackNodes = [];
    this.sendNodes = [];

    // Create sends first
    const sendTracks = this.song.sendTracks || [];
    for (const sendTrk of sendTracks) {
      const gain = this.ctx.createGain();
      gain.gain.value = sendTrk.volume;
      gain.connect(this.masterGain);
      this.sendNodes.push(gain);
    }

    // Create track channels
    this.song.tracks.forEach((track, i) => {
      const gain = this.ctx.createGain();
      gain.gain.value = track.state === 'Mute' ? 0.0 : track.volume;

      let panner = null;
      if (this.ctx.createStereoPanner) {
        panner = this.ctx.createStereoPanner();
        panner.pan.value = (track.panning - 0.5) * 2;
        panner.connect(gain);
      }

      const inputNode = panner || gain;
      gain.connect(this.masterGain);

      this.trackNodes.push({ input: inputNode, gain, panner });
    });
  }

  async decodeAllSamples() {
    if (!this.ctx || !this.song) return;
    for (const inst of this.song.instruments) {
      for (const sample of inst.samples) {
        if (sample.data && !sample.audioBuffer) {
          try {
            // Direct PCM buffer extraction: preserves bit-exact chiptune loop lengths and rates without resampler jitter
            const { pcm16, sampleRate, channels } = wavToPcm(sample.data);
            if (pcm16 && pcm16.length > 0 && sampleRate >= 3000 && sampleRate <= 384000) {
              const audioBuf = this.ctx.createBuffer(Math.max(1, channels || 1), pcm16.length, sampleRate);
              const chData = audioBuf.getChannelData(0);
              for (let i = 0; i < pcm16.length; i++) {
                chData[i] = pcm16[i] / 32768.0;
              }
              sample.audioBuffer = audioBuf;
              sample.sampleRate = sampleRate;
            } else {
              const copyBuf = sample.data.buffer.slice(sample.data.byteOffset, sample.data.byteOffset + sample.data.byteLength);
              sample.audioBuffer = await this.ctx.decodeAudioData(copyBuf);
            }
          } catch (e) {
            try {
              const copyBuf = sample.data.buffer.slice(sample.data.byteOffset, sample.data.byteOffset + sample.data.byteLength);
              sample.audioBuffer = await this.ctx.decodeAudioData(copyBuf);
            } catch (err2) {
              console.warn(`Could not decode audio for sample "${sample.name}":`, e);
            }
          }
        }
      }
    }
  }

  async play() {
    await this.init();
    if (!this.song) return;
    if (this.isPlaying) return;

    if (!this.trackNodes || this.trackNodes.length === 0) {
      this.buildMixer();
    }
    await this.decodeAllSamples();

    this.isPlaying = true;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.scheduleLoop();

    if (this.onStateChange) this.onStateChange(true);
  }

  stop() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.cutAllVoices();
    this.trackLoopStart.clear();
    this.trackLoopCount.clear();
    this.patternDelayRemaining = 0;
    this.lastTonePortaSpeed.clear();
    this.lastVolSlide.clear();
    this.currentLineIndex = 0;
    if (this.onPositionChange) {
      this.onPositionChange({
        sequenceIndex: this.currentSeqIndex,
        patternIndex: this.song ? this.song.getSequencePattern(this.currentSeqIndex) : 0,
        lineIndex: 0
      });
    }
    if (this.onStateChange) this.onStateChange(false);
  }

  pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.cutAllVoices();
    if (this.onStateChange) this.onStateChange(false);
  }

  scheduleLoop() {
    if (!this.isPlaying) return;

    try {
      while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTime) {
        this.scheduleCurrentLine(this.nextNoteTime);
        this.advanceLine();
      }
    } catch (err) {
      console.error('Audio scheduler error:', err);
    }

    this.timerId = setTimeout(() => this.scheduleLoop(), this.lookahead);
  }

  scheduleCurrentLine(time) {
    if (!this.song || this.currentSeqIndex >= this.song.sequence.length) return;

    const entry = this.song.sequence[this.currentSeqIndex];
    const patIdx = typeof entry === 'number' ? entry : (entry ? entry.pattern : 0);
    const pat = this.song.patterns[patIdx];
    if (!pat) return;

    const lineIdx = this.currentLineIndex;
    const currentSeq = this.currentSeqIndex;
    const speed = this.song.global.speed || this.song.global.tpl;
    const secondsPerLine = (this.song.global.isTrackerTiming && speed)
      ? ((2.5 / this.song.global.bpm) * speed)
      : (60.0 / (this.song.global.bpm * this.song.global.lpb));

    // Notify UI (scheduled slightly in advance for accurate visual sync)
    const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
    setTimeout(() => {
      if (this.isPlaying && this.onPositionChange) {
        this.onPositionChange({
          sequenceIndex: currentSeq,
          patternIndex: patIdx,
          lineIndex: lineIdx
        });
      }
    }, delayMs);

    // Schedule audio events for each track
    pat.tracks.forEach((pTrack, tIdx) => {
      try {
        const line = pTrack.lines[lineIdx];
        if (!line) return;

        const trackNode = this.trackNodes[tIdx];
        if (!trackNode) return;

        // Collect effect columns for this track
        const effects = [];
        if (line.effectColumns) {
          for (const ec of line.effectColumns) {
            if (!ec.number || ec.number === '..' || (ec.number === '00' && (!ec.value || ec.value === '00' || ec.value === '..'))) continue;
            const num = ec.number.toUpperCase();
            const valStr = (ec.value || '00').trim();
            let val = 0;
            let x = 0;
            let y = 0;
            if (valStr.length > 2) {
              val = parseInt(valStr, 16) || 0;
              const mid = Math.floor(valStr.length / 2);
              x = parseInt(valStr.slice(0, mid), 16) || 0;
              y = parseInt(valStr.slice(mid), 16) || 0;
            } else {
              val = parseInt(valStr, 16) || 0;
              x = (val >> 4) & 0x0F;
              y = val & 0x0F;
            }
            effects.push({ num, val, x, y, valStr });
          }
        }

      // 1. Process global song & structural effects
      for (const fx of effects) {
        if (fx.num === '0B' || fx.num === 'B' || fx.num === 'ZB') {
          // Pattern / Position Jump
          this.scheduledJump = { seq: fx.val, line: 0 };
        } else if (fx.num === '0D' || fx.num === 'D' || fx.num === 'ZD') {
          // Pattern Break (BCD line)
          const targetLine = (fx.x * 10) + fx.y;
          const targetSeq = this.scheduledJump ? this.scheduledJump.seq : (this.currentSeqIndex + 1);
          this.scheduledJump = { seq: targetSeq, line: targetLine };
        } else if (fx.num === 'ZL' || fx.num === 'E6' || fx.num === '0E6' || (fx.num === '0E' && fx.x === 0x6)) {
          // Pattern Loop: E60 = set loop point; E6x (x > 0) = loop x times
          const loopCount = (fx.num === 'ZL') ? fx.val : fx.y;
          if (loopCount === 0) {
            this.trackLoopStart.set(tIdx, lineIdx);
          } else {
            if (!this.trackLoopCount.has(tIdx)) {
              this.trackLoopCount.set(tIdx, loopCount);
              const targetLine = this.trackLoopStart.get(tIdx) ?? 0;
              this.scheduledJump = { seq: this.currentSeqIndex, line: targetLine };
            } else {
              const remaining = this.trackLoopCount.get(tIdx) - 1;
              if (remaining > 0) {
                this.trackLoopCount.set(tIdx, remaining);
                const targetLine = this.trackLoopStart.get(tIdx) ?? 0;
                this.scheduledJump = { seq: this.currentSeqIndex, line: targetLine };
              } else {
                this.trackLoopCount.delete(tIdx);
              }
            }
          }
        } else if (fx.num === 'ZE' || fx.num === 'EE' || fx.num === '0EE' || (fx.num === '0E' && fx.x === 0xE)) {
          // Pattern Delay: hold pattern progression by x lines
          const delayRows = (fx.num === 'ZE') ? fx.val : fx.y;
          if (delayRows > 0 && !this.patternDelayRemaining) {
            this.patternDelayRemaining = delayRows;
          }
        } else if (fx.num === '0F' || fx.num === 'F') {
          // Set Speed / Tempo
          if (fx.val <= 32 && fx.val > 0) {
            this.song.global.speed = fx.val;
            this.song.global.tpl = fx.val;
            this.song.global.isTrackerTiming = true;
            this.song.global.lpb = Math.max(1, Math.round(24 / fx.val));
            if (this.onTempoChange) this.onTempoChange(this.song.global.bpm, this.song.global.lpb);
          } else if (fx.val > 32) {
            this.song.global.bpm = fx.val;
            if (this.onTempoChange) this.onTempoChange(fx.val, this.song.global.lpb);
          }
        }
      }

      let newVoiceTriggered = false;

      // 2. Process Note Columns
      if (line.noteColumns) {
        for (const nc of line.noteColumns) {
          if (nc.note === 'OFF') {
            this.cutTrackVoices(tIdx, time);
            continue;
          }

          const midiNote = stringToMidiNote(nc.note);
          if (midiNote === -1) continue;

          // Resolve instrument
          let instIdx = -1;
          if (nc.instrument && nc.instrument !== '..') {
            if (/[a-fA-F]/.test(nc.instrument)) {
              instIdx = parseInt(nc.instrument, 16);
            } else {
              const dec = parseInt(nc.instrument, 10);
              if (this.song.instruments[dec]) {
                instIdx = dec;
              } else {
                const hex = parseInt(nc.instrument, 16);
                instIdx = this.song.instruments[hex] ? hex : dec;
              }
            }
            if (!isNaN(instIdx)) {
              this.lastTrackInstrument.set(tIdx, instIdx);
            }
          } else {
            instIdx = this.lastTrackInstrument.get(tIdx) ?? 0;
          }
          if (isNaN(instIdx) || instIdx < 0) instIdx = 0;
          const inst = this.song.instruments[instIdx];
          if (!inst) continue;

          // Resolve sample: check splitMap or default to first active sample
          let sample = null;
          if (inst.splitMap && inst.splitMap.length > 0) {
            const mapping = inst.splitMap.find(m => midiNote >= m.noteStart && midiNote <= m.noteEnd);
            if (mapping && inst.samples[mapping.sampleIndex]) {
              sample = inst.samples[mapping.sampleIndex];
            }
          }
          if (!sample) {
            sample = inst.samples.find(s => s.audioBuffer || (s.data && s.data.length > 0)) || inst.samples[0];
          }

          if (sample && sample.audioBuffer) {
            // Compute delay if any
            let lineDelay = 0;
            if (nc.delay && nc.delay !== '..') {
              lineDelay = (parseInt(nc.delay, 16) / 256.0) * secondsPerLine;
            }
            const ticksPerLine = this.song.global.speed || this.song.global.tpl || 6;
            const delayFx = effects.find(f => f.num === 'ED' || (f.num === '0E' && f.x === 0xD));
            if (delayFx) {
              lineDelay = Math.max(lineDelay, (delayFx.y / ticksPerLine) * secondsPerLine);
            }
            const startTime = time + lineDelay;

            // Tone portamento check: if 03xx, slide from previous note pitch rather than cutting
            const tonePortaFx = effects.find(f => f.num === '03' || f.num === '3');
            const arpFx = effects.find(f => (f.num === '00' || f.num === '0' || f.num === '0J' || f.num === 'J') && (f.x > 0 || f.y > 0));
            const candidateVoice = tonePortaFx ? this.getLastActiveVoice(tIdx) : null;
            const isAlive = candidateVoice && !candidateVoice.isStopped && (candidateVoice.vol === undefined || candidateVoice.vol > 0.001) && (!candidateVoice.stopTime || candidateVoice.stopTime > startTime + 0.005);
            const prevVoice = isAlive ? candidateVoice : null;

            if (tonePortaFx && prevVoice) {
              // 03xx Tone Portamento on ongoing voice:
              // Seamlessly glide running voice to targetRate, DO NOT spawn duplicate voice!
              const targetSample = prevVoice.sample || sample;
              const semitones = (midiNote - targetSample.baseNote) + targetSample.transpose + (targetSample.finetune / 128.0);
              const targetRate = Math.pow(2, semitones / 12.0);

              let portaSpeed = tonePortaFx.val;
              if (portaSpeed === 0) {
                portaSpeed = this.lastTonePortaSpeed.get(tIdx) || 16;
              } else {
                this.lastTonePortaSpeed.set(tIdx, portaSpeed);
              }

              const glideTime = (portaSpeed >= 0xE0) ? 0.005 : Math.max(0.01, Math.min(secondsPerLine, (secondsPerLine * 32.0) / Math.max(1, portaSpeed)));

              try {
                prevVoice.src.playbackRate.cancelScheduledValues(startTime);
                prevVoice.src.playbackRate.setValueAtTime(prevVoice.rate, startTime);
                prevVoice.src.playbackRate.linearRampToValueAtTime(targetRate, startTime + glideTime);
              } catch (e) {}

              prevVoice.rate = targetRate;
              prevVoice.baseRate = targetRate;
              prevVoice.targetRate = targetRate;

              if (nc.volume && nc.volume !== '..') {
                const hexVal = parseInt(nc.volume, 16);
                const newVol = (Math.min(128, hexVal) / 128.0) * targetSample.volume;
                try {
                  prevVoice.gain.gain.cancelScheduledValues(startTime);
                  prevVoice.gain.gain.setValueAtTime(newVol, startTime);
                } catch (e) {}
                prevVoice.vol = newVol;
              }
              const setVolFx = effects.find(f => f.num === '0C' || f.num === 'C');
              if (setVolFx) {
                const newVol = (Math.min(64, setVolFx.val) / 64.0) * targetSample.volume;
                try {
                  prevVoice.gain.gain.cancelScheduledValues(startTime);
                  prevVoice.gain.gain.setValueAtTime(newVol, startTime);
                } catch (e) {}
                prevVoice.vol = newVol;
              }

              newVoiceTriggered = true;
              continue;
            }

            // Normal note triggering: cut any previous voices on this track
            this.cutTrackVoices(tIdx, time);
            newVoiceTriggered = true;

            if (tonePortaFx && tonePortaFx.val > 0) {
              this.lastTonePortaSpeed.set(tIdx, tonePortaFx.val);
            }

            // Compute pitch / playback rate
            const semitones = (midiNote - sample.baseNote) + sample.transpose + (sample.finetune / 128.0);
            const targetRate = Math.pow(2, semitones / 12.0);
            const startRate = targetRate;

            // Compute volume
            let vol = sample.volume;
            if (nc.volume && nc.volume !== '..') {
              const hexVal = parseInt(nc.volume, 16);
              vol = (Math.min(128, hexVal) / 128.0) * sample.volume;
            }
            const setVolFx = effects.find(f => f.num === '0C' || f.num === 'C');
            if (setVolFx) {
              vol = (Math.min(64, setVolFx.val) / 64.0) * sample.volume;
            }

            // Check 09xx / 0Sxx Sample Offset
            let offsetSeconds = 0;
            const offsetFx = effects.find(f => f.num === '09' || f.num === '9' || f.num === '0S' || f.num === 'S');
            if (offsetFx) {
              offsetSeconds = (offsetFx.val / 256.0) * sample.audioBuffer.duration;
            }

            // Check Retrigger: 0Rxy (Renoise) or 0E9y (Classic Tracker)
            const retriggerFx = effects.find(f =>
              f.num === '0R' || f.num === 'R' ||
              f.num === 'E9' || f.num === '0E9' ||
              (f.num === '0E' && f.x === 0x9)
            );

            let retriggerInterval = 0;
            let retriggerVolMod = 0;
            if (retriggerFx) {
              if (retriggerFx.num === '0R' || retriggerFx.num === 'R') {
                retriggerVolMod = retriggerFx.x; // 0..F volume change per retrigger
                retriggerInterval = Math.max(1, retriggerFx.y); // 1..F tick interval
              } else {
                retriggerInterval = Math.max(1, retriggerFx.y || (retriggerFx.val & 0x0F));
              }
            }

            // Create voice node
            const src = this.ctx.createBufferSource();
            src.buffer = sample.audioBuffer;
            src.playbackRate.setValueAtTime(startRate, startTime);

            const lfoNodes = [];

            // Apply pitch effects to this voice
            if (arpFx) {
              const tickLen = secondsPerLine / ticksPerLine;
              for (let t = 0; t < ticksPerLine; t++) {
                const mod = t % 3;
                const semi = mod === 0 ? 0 : (mod === 1 ? arpFx.x : arpFx.y);
                const tickTime = startTime + t * tickLen;
                src.playbackRate.setValueAtTime(targetRate * Math.pow(2, semi / 12.0), tickTime);
              }
            }

              // 01xx Portamento Up
              const portaUp = effects.find(f => f.num === '01' || f.num === '1');
              if (portaUp && portaUp.val > 0) {
                src.playbackRate.linearRampToValueAtTime(targetRate * (1 + portaUp.val * 0.005), startTime + secondsPerLine);
              }

              // 02xx Portamento Down
              const portaDown = effects.find(f => f.num === '02' || f.num === '2');
              if (portaDown && portaDown.val > 0) {
                src.playbackRate.linearRampToValueAtTime(targetRate * Math.max(0.05, 1 - portaDown.val * 0.005), startTime + secondsPerLine);
              }

              // 04xy Vibrato
              const vibFx = effects.find(f => f.num === '04' || f.num === '4');
              if (vibFx && (vibFx.x > 0 || vibFx.y > 0)) {
                const vibSpeed = Math.max(1, vibFx.x * 2.0);
                const vibDepth = (vibFx.y / 15.0) * 0.04 * targetRate;
                const lfo = this.ctx.createOscillator();
                lfo.frequency.setValueAtTime(vibSpeed, startTime);
                const lfoGain = this.ctx.createGain();
                lfoGain.gain.setValueAtTime(vibDepth, startTime);
                lfo.connect(lfoGain);
                lfoGain.connect(src.playbackRate);
                lfo.start(startTime);
                lfoNodes.push(lfo);
              }

            // Loop settings
            if (['Forward', 'PingPong'].includes(sample.loopMode) && sample.loopEnd > sample.loopStart) {
              src.loop = true;
              const origRate = sample.sampleRate || (sample.audioBuffer ? sample.audioBuffer.sampleRate : 44100);
              const dur = sample.audioBuffer.duration;
              src.loopStart = Math.max(0, Math.min(dur - 0.0001, sample.loopStart / origRate));
              src.loopEnd = Math.max(src.loopStart + 0.0001, Math.min(dur, sample.loopEnd / origRate));
            }

            const voiceGain = this.ctx.createGain();
            voiceGain.gain.setValueAtTime(vol, startTime);

            // 0Axy / 05xy / 06xy Volume Slide
            let stopScheduledTime = null;
            const volSlide = effects.find(f => f.num === '0A' || f.num === 'A' || f.num === '05' || f.num === '5' || f.num === '06' || f.num === '6');
            if (volSlide) {
              let slideX = volSlide.x;
              let slideY = volSlide.y;
              if (slideX === 0 && slideY === 0) {
                const last = this.lastVolSlide.get(tIdx);
                if (last) { slideX = last.x; slideY = last.y; }
              } else {
                this.lastVolSlide.set(tIdx, { x: slideX, y: slideY });
              }

              if (slideX > 0 || slideY > 0) {
                const divisor = (volSlide.valStr && volSlide.valStr.length > 2) ? 255.0 : 64.0;
                const delta = ((slideX > 0 ? slideX : -slideY) * Math.max(1, ticksPerLine - 1)) / divisor;
                const targetVol = Math.max(0.0, Math.min(1.0, vol + delta));
                if (targetVol <= 0.001) {
                  const fadeDuration = Math.max(0.005, (vol / Math.max(0.001, Math.abs(delta))) * secondsPerLine);
                  const rampTime = startTime + Math.min(secondsPerLine, fadeDuration);
                  try {
                    voiceGain.gain.setValueAtTime(Math.max(0.0001, vol), startTime);
                    voiceGain.gain.linearRampToValueAtTime(0.0001, Math.max(startTime + 0.005, rampTime));
                  } catch (e) {}
                  stopScheduledTime = Math.max(startTime + 0.008, rampTime + 0.003);
                } else {
                  try {
                    voiceGain.gain.setValueAtTime(Math.max(0.0001, vol), startTime);
                    voiceGain.gain.linearRampToValueAtTime(targetVol, startTime + secondsPerLine);
                  } catch (e) {}
                }
                vol = targetVol;
              }
            }

            // 07xy Tremolo
            const tremFx = effects.find(f => f.num === '07' || f.num === '7');
            if (tremFx && (tremFx.x > 0 || tremFx.y > 0)) {
              const tremSpeed = Math.max(1, tremFx.x * 2.0);
              const tremDepth = (tremFx.y / 15.0) * 0.3 * vol;
              const lfo = this.ctx.createOscillator();
              lfo.frequency.setValueAtTime(tremSpeed, startTime);
              const lfoGain = this.ctx.createGain();
              lfoGain.gain.setValueAtTime(tremDepth, startTime);
              lfo.connect(lfoGain);
              lfoGain.connect(voiceGain.gain);
              lfo.start(startTime);
              lfoNodes.push(lfo);
            }

            // 0ECx Note Cut
            const cutFx = effects.find(f => f.num === 'EC' || f.num === '0EC' || (f.num === '0E' && f.x === 0xC));
            if (cutFx) {
              const cutTicks = cutFx.y || 1;
              const cutTime = startTime + (cutTicks / ticksPerLine) * secondsPerLine;
              voiceGain.gain.setValueAtTime(vol, cutTime);
              voiceGain.gain.linearRampToValueAtTime(0.0001, cutTime + 0.005);
              src.stop(cutTime + 0.005);
            }

            // Panning: check note column panning + 08xx effect
            let panVal = null;
            if (nc.panning && nc.panning !== '..') {
              const hexPan = parseInt(nc.panning, 16);
              if (!isNaN(hexPan)) panVal = Math.max(-1, Math.min(1, (hexPan - 64) / 64.0));
            }
            const setPanFx = effects.find(f => f.num === '08' || f.num === '8');
            if (setPanFx) {
              panVal = Math.max(-1, Math.min(1, (setPanFx.val - 128) / 128.0));
            }
            if (panVal === null && sample.panning !== undefined && sample.panning !== null && sample.panning !== 0.5) {
              panVal = (sample.panning - 0.5) * 2.0;
            }

            let panNode = null;
            if (panVal !== null && this.ctx.createStereoPanner) {
              panNode = this.ctx.createStereoPanner();
              panNode.pan.setValueAtTime(panVal, startTime);
            }

            src.connect(voiceGain);
            if (panNode) {
              voiceGain.connect(panNode);
              panNode.connect(trackNode.input);
            } else {
              voiceGain.connect(trackNode.input);
            }

            if (!this.activeVoices.has(tIdx)) {
              this.activeVoices.set(tIdx, []);
            }

            if (retriggerInterval > 0) {
              const ticksPerLine = 12;
              const tickTime = secondsPerLine / ticksPerLine;
              let currentVoiceVol = vol;

              for (let tick = 0; tick < ticksPerLine; tick += retriggerInterval) {
                const triggerTime = startTime + tick * tickTime;
                const nextTriggerTime = Math.min(startTime + secondsPerLine, triggerTime + retriggerInterval * tickTime);

                // Compute volume modifier if x != 0
                if (tick > 0 && retriggerVolMod > 0) {
                  if (retriggerVolMod >= 1 && retriggerVolMod <= 5) {
                    currentVoiceVol = Math.max(0.01, currentVoiceVol * (1.0 - retriggerVolMod * 0.1));
                  } else if (retriggerVolMod === 6) {
                    currentVoiceVol = currentVoiceVol * (2.0 / 3.0);
                  } else if (retriggerVolMod === 7) {
                    currentVoiceVol = currentVoiceVol * 0.5;
                  } else if (retriggerVolMod >= 9 && retriggerVolMod <= 13) {
                    currentVoiceVol = Math.min(1.0, currentVoiceVol * (1.0 + (retriggerVolMod - 8) * 0.15));
                  } else if (retriggerVolMod === 14) {
                    currentVoiceVol = Math.min(1.0, currentVoiceVol * 1.5);
                  } else if (retriggerVolMod === 15) {
                    currentVoiceVol = Math.min(1.0, currentVoiceVol * 2.0);
                  }
                }

                const rSrc = this.ctx.createBufferSource();
                rSrc.buffer = sample.audioBuffer;
                rSrc.playbackRate.setValueAtTime(targetRate, triggerTime);

                const rGain = this.ctx.createGain();
                rGain.gain.setValueAtTime(currentVoiceVol, triggerTime);
                rGain.gain.setValueAtTime(currentVoiceVol, Math.max(triggerTime, nextTriggerTime - 0.003));
                rGain.gain.linearRampToValueAtTime(0.0001, nextTriggerTime);

                rSrc.connect(rGain);
                if (panNode) {
                  rGain.connect(panNode);
                } else {
                  rGain.connect(trackNode.input);
                }

                rSrc.start(triggerTime, offsetSeconds);
                rSrc.stop(nextTriggerTime);

                this.activeVoices.get(tIdx).push({
                  src: rSrc, gain: rGain, panner: panNode, stopTime: nextTriggerTime,
                  rate: targetRate, baseRate: targetRate, vol: currentVoiceVol, sample, lfoNodes,
                  isArp: !!arpFx
                });
              }
            } else {
              src.start(startTime, offsetSeconds);
              if (stopScheduledTime) {
                try { src.stop(stopScheduledTime); } catch (e) {}
              }
              this.activeVoices.get(tIdx).push({
                src, gain: voiceGain, panner: panNode, stopTime: stopScheduledTime || null,
                rate: targetRate, baseRate: targetRate, vol, sample, lfoNodes,
                isArp: !!arpFx
              });
            }
          }
        }
      }

      // 3. What if NO new note, but effects were present on this track?
      if (!newVoiceTriggered) {
        const activeVoice = this.getLastActiveVoice(tIdx);
        if (activeVoice) {
          const ticksPerLine = this.song.global.speed || this.song.global.tpl || 6;
          // Arpeggio on ongoing note
          const arpFx = effects.find(f => (f.num === '00' || f.num === '0' || f.num === '0J' || f.num === 'J') && (f.x > 0 || f.y > 0));
          if (arpFx) {
            const tickLen = secondsPerLine / ticksPerLine;
            const baseRate = activeVoice.baseRate || activeVoice.rate;
            for (let t = 0; t < ticksPerLine; t++) {
              const mod = t % 3;
              const semi = mod === 0 ? 0 : (mod === 1 ? arpFx.x : arpFx.y);
              const tickTime = time + t * tickLen;
              activeVoice.src.playbackRate.setValueAtTime(baseRate * Math.pow(2, semi / 12.0), tickTime);
            }
            activeVoice.isArp = true;
          } else if (activeVoice.isArp) {
            const baseRate = activeVoice.baseRate || activeVoice.rate;
            activeVoice.src.playbackRate.setValueAtTime(baseRate, time);
            activeVoice.isArp = false;
          }

          for (const fx of effects) {
            if (fx.num === '01' || fx.num === '1') {
              // Portamento up continuous
              const currentRate = activeVoice.baseRate || activeVoice.rate;
              const newRate = currentRate * (1 + fx.val * 0.005);
              activeVoice.src.playbackRate.linearRampToValueAtTime(newRate, time + secondsPerLine);
              activeVoice.rate = newRate;
              activeVoice.baseRate = newRate;
            } else if (fx.num === '02' || fx.num === '2') {
              // Portamento down continuous
              const currentRate = activeVoice.baseRate || activeVoice.rate;
              const newRate = currentRate * Math.max(0.05, 1 - fx.val * 0.005);
              activeVoice.src.playbackRate.linearRampToValueAtTime(newRate, time + secondsPerLine);
              activeVoice.rate = newRate;
              activeVoice.baseRate = newRate;
            } else if (fx.num === '03' || fx.num === '3') {
              if (activeVoice.targetRate) {
                let portaSpeed = fx.val;
                if (portaSpeed === 0) portaSpeed = this.lastTonePortaSpeed.get(tIdx) || 16;
                else this.lastTonePortaSpeed.set(tIdx, portaSpeed);
                const glideTime = (portaSpeed >= 0xE0) ? 0.005 : Math.max(0.01, Math.min(secondsPerLine, (secondsPerLine * 32.0) / Math.max(1, portaSpeed)));
                try {
                  activeVoice.src.playbackRate.cancelScheduledValues(time);
                  activeVoice.src.playbackRate.setValueAtTime(activeVoice.rate, time);
                  activeVoice.src.playbackRate.linearRampToValueAtTime(activeVoice.targetRate, time + glideTime);
                } catch (e) {}
                activeVoice.rate = activeVoice.targetRate;
                activeVoice.baseRate = activeVoice.targetRate;
              }
            } else if (fx.num === '0A' || fx.num === 'A' || fx.num === '05' || fx.num === '5' || fx.num === '06' || fx.num === '6') {
              // Volume slide continuous on running voice
              let slideX = fx.x;
              let slideY = fx.y;
              if (slideX === 0 && slideY === 0) {
                const last = this.lastVolSlide.get(tIdx);
                if (last) { slideX = last.x; slideY = last.y; }
              } else {
                this.lastVolSlide.set(tIdx, { x: slideX, y: slideY });
              }

              if (slideX > 0 || slideY > 0) {
                const divisor = (fx.valStr && fx.valStr.length > 2) ? 255.0 : 64.0;
                const delta = ((slideX > 0 ? slideX : -slideY) * Math.max(1, ticksPerLine - 1)) / divisor;
                const startVol = activeVoice.vol ?? 1.0;
                const targetVol = Math.max(0.0, Math.min(1.0, startVol + delta));
                if (targetVol <= 0.001) {
                  const fadeDuration = Math.max(0.005, (startVol / Math.max(0.001, Math.abs(delta))) * secondsPerLine);
                  const stopAt = time + Math.min(secondsPerLine, fadeDuration);
                  try {
                    activeVoice.gain.gain.cancelScheduledValues(time);
                    activeVoice.gain.gain.setValueAtTime(Math.max(0.0001, startVol), time);
                    activeVoice.gain.gain.linearRampToValueAtTime(0.0001, Math.max(time + 0.005, stopAt));
                    activeVoice.src.stop(Math.max(time + 0.008, stopAt + 0.003));
                  } catch (e) {}
                  activeVoice.vol = 0;
                } else {
                  try {
                    activeVoice.gain.gain.cancelScheduledValues(time);
                    activeVoice.gain.gain.setValueAtTime(Math.max(0.0001, startVol), time);
                    activeVoice.gain.gain.linearRampToValueAtTime(targetVol, time + secondsPerLine);
                  } catch (e) {}
                  activeVoice.vol = targetVol;
                }
              }
            } else if (fx.num === '0C' || fx.num === 'C') {
              // Set volume
              const targetVol = (Math.min(64, fx.val) / 64.0) * (activeVoice.sample ? activeVoice.sample.volume : 1.0);
              activeVoice.gain.gain.setValueAtTime(targetVol, time);
              activeVoice.vol = targetVol;
            } else if (fx.num === '08' || fx.num === '8') {
              // Set panning
              if (activeVoice.panner) {
                const panVal = Math.max(-1, Math.min(1, (fx.val - 128) / 128.0));
                activeVoice.panner.pan.setValueAtTime(panVal, time);
              }
            } else if (fx.num === 'EC' || fx.num === '0EC' || fx.num === '14' || (fx.num === '0E' && fx.x === 0xC)) {
              // Note cut
              const cutTicks = (fx.num === '14') ? (fx.val || 1) : (fx.y || 1);
              const cutTime = time + (cutTicks / ticksPerLine) * secondsPerLine;
              try {
                activeVoice.gain.gain.cancelScheduledValues(cutTime);
                activeVoice.gain.gain.setValueAtTime(activeVoice.vol ?? 1.0, cutTime);
                activeVoice.gain.gain.linearRampToValueAtTime(0.0001, cutTime + 0.003);
                activeVoice.src.stop(cutTime + 0.003);
              } catch (e) {}
            } else if (fx.num === 'E1' || fx.num === '0E1' || (fx.num === '0E' && fx.x === 1) || fx.num === '11') {
              const amt = fx.num === '11' ? (fx.val * 0.0005) : (fx.y * 0.002);
              const newRate = (activeVoice.baseRate || activeVoice.rate) * (1 + amt);
              activeVoice.src.playbackRate.setValueAtTime(newRate, time);
              activeVoice.rate = newRate;
              activeVoice.baseRate = newRate;
            } else if (fx.num === 'E2' || fx.num === '0E2' || (fx.num === '0E' && fx.x === 2) || fx.num === '12') {
              const amt = fx.num === '12' ? (fx.val * 0.0005) : (fx.y * 0.002);
              const newRate = (activeVoice.baseRate || activeVoice.rate) * Math.max(0.05, 1 - amt);
              activeVoice.src.playbackRate.setValueAtTime(newRate, time);
              activeVoice.rate = newRate;
              activeVoice.baseRate = newRate;
            } else if (fx.num === 'EA' || fx.num === '0EA' || (fx.num === '0E' && fx.x === 0xA)) {
              const newVol = Math.min(1.0, activeVoice.vol + (fx.y / 64.0));
              activeVoice.gain.gain.setValueAtTime(newVol, time);
              activeVoice.vol = newVol;
            } else if (fx.num === 'EB' || fx.num === '0EB' || (fx.num === '0E' && fx.x === 0xB)) {
              const newVol = Math.max(0.0, activeVoice.vol - (fx.y / 64.0));
              activeVoice.gain.gain.setValueAtTime(newVol, time);
              activeVoice.vol = newVol;
            } else if (fx.num === '14') {
              const cutTicks = fx.val || 1;
              const cutTime = time + (cutTicks / ticksPerLine) * secondsPerLine;
              activeVoice.gain.gain.setValueAtTime(activeVoice.vol, cutTime);
              activeVoice.gain.gain.linearRampToValueAtTime(0.0001, cutTime + 0.005);
              activeVoice.src.stop(cutTime + 0.005);
            } else if (fx.num === '0R' || fx.num === 'R' || fx.num === 'E9' || fx.num === '0E9' || (fx.num === '0E' && fx.x === 0x9)) {
              // Retrigger on ongoing active voice
              const interval = Math.max(1, (fx.num === '0R' || fx.num === 'R') ? fx.y : (fx.y || (fx.val & 0x0F)));
              const volMod = (fx.num === '0R' || fx.num === 'R') ? fx.x : 0;
              const ticksPerLine = 12;
              const tickTime = secondsPerLine / ticksPerLine;
              let currentVoiceVol = activeVoice.vol;
              const sample = activeVoice.sample;
              if (sample && sample.audioBuffer) {
                this.cutTrackVoices(tIdx, time);
                for (let tick = 0; tick < ticksPerLine; tick += interval) {
                  const triggerTime = time + tick * tickTime;
                  const nextTriggerTime = Math.min(time + secondsPerLine, triggerTime + interval * tickTime);

                  if (tick > 0 && volMod > 0) {
                    if (volMod >= 1 && volMod <= 5) currentVoiceVol = Math.max(0.01, currentVoiceVol * (1.0 - volMod * 0.1));
                    else if (volMod === 6) currentVoiceVol = currentVoiceVol * (2.0 / 3.0);
                    else if (volMod === 7) currentVoiceVol = currentVoiceVol * 0.5;
                    else if (volMod >= 9 && volMod <= 13) currentVoiceVol = Math.min(1.0, currentVoiceVol * (1.0 + (volMod - 8) * 0.15));
                    else if (volMod === 14) currentVoiceVol = Math.min(1.0, currentVoiceVol * 1.5);
                    else if (volMod === 15) currentVoiceVol = Math.min(1.0, currentVoiceVol * 2.0);
                  }

                  const rSrc = this.ctx.createBufferSource();
                  rSrc.buffer = sample.audioBuffer;
                  rSrc.playbackRate.setValueAtTime(activeVoice.rate, triggerTime);

                  const rGain = this.ctx.createGain();
                  rGain.gain.setValueAtTime(currentVoiceVol, triggerTime);
                  rGain.gain.setValueAtTime(currentVoiceVol, Math.max(triggerTime, nextTriggerTime - 0.003));
                  rGain.gain.linearRampToValueAtTime(0.0001, nextTriggerTime);

                  rSrc.connect(rGain);
                  if (activeVoice.panner) rGain.connect(activeVoice.panner);
                  else rGain.connect(trackNode.input);

                  rSrc.start(triggerTime, 0);
                  rSrc.stop(nextTriggerTime);

                  this.activeVoices.get(tIdx).push({
                    src: rSrc, gain: rGain, panner: activeVoice.panner, stopTime: nextTriggerTime,
                    rate: activeVoice.rate, vol: currentVoiceVol, sample
                  });
                }
              }
            }
          }
        }
      }
    } catch (trackErr) {
        console.error(`Error scheduling track ${tIdx} at line ${lineIdx}:`, trackErr);
      }
    });
  }

  advanceLine() {
    const speed = this.song.global.speed || this.song.global.tpl;
    const secondsPerLine = (this.song.global.isTrackerTiming && speed)
      ? ((2.5 / this.song.global.bpm) * speed)
      : (60.0 / (this.song.global.bpm * this.song.global.lpb));
    this.nextNoteTime += secondsPerLine;

    // 1. Process Pattern Delay (0EEx / ZE)
    if (this.patternDelayRemaining > 0) {
      this.patternDelayRemaining--;
      return;
    }

    // 2. Process Scheduled Jumps (0Bxx, 0Dxx, or Pattern Loop jump)
    if (this.scheduledJump) {
      const jump = this.scheduledJump;
      this.scheduledJump = null;
      const prevSeq = this.currentSeqIndex;
      this.currentSeqIndex = jump.seq % this.song.sequence.length;
      this.currentLineIndex = jump.line;
      if (this.currentSeqIndex !== prevSeq) {
        this.trackLoopStart.clear();
        this.trackLoopCount.clear();
      }
      return;
    }

    const entry = this.song.sequence[this.currentSeqIndex];
    const patIdx = typeof entry === 'number' ? entry : (entry ? entry.pattern : 0);
    const pat = this.song.patterns[patIdx];
    const numLines = pat ? pat.numberOfLines : 64;

    this.currentLineIndex++;
    if (this.currentLineIndex >= numLines) {
      this.currentLineIndex = 0;
      this.trackLoopStart.clear();
      this.trackLoopCount.clear();

      if (this.loopMode === 'pattern') {
        // Continuous pattern loop: stay on currentSeqIndex
        return;
      }

      if (this.loopMode === 'range' && this.loopRange && this.song.sequence.length > 0) {
        const start = Math.max(0, Math.min(this.song.sequence.length - 1, Math.min(this.loopRange.start, this.loopRange.end)));
        const end = Math.max(0, Math.min(this.song.sequence.length - 1, Math.max(this.loopRange.start, this.loopRange.end)));
        this.currentSeqIndex++;
        if (this.currentSeqIndex > end || this.currentSeqIndex < start) {
          this.currentSeqIndex = start;
        }
        return;
      }

      this.currentSeqIndex++;
      if (this.currentSeqIndex >= this.song.sequence.length) {
        // Loop song from beginning
        this.currentSeqIndex = 0;
      }
    }
  }

  setLoopMode(mode) {
    if (['song', 'pattern', 'range'].includes(mode)) {
      this.loopMode = mode;
    }
  }

  setLoopRange(start, end) {
    this.loopRange = {
      start: Math.max(0, parseInt(start, 10) || 0),
      end: Math.max(0, parseInt(end, 10) || 0)
    };
  }

  getLastActiveVoice(trackIndex) {
    const list = this.activeVoices.get(trackIndex);
    if (!list || list.length === 0) return null;
    return list[list.length - 1];
  }

  cutTrackVoices(trackIndex, time) {
    const voices = this.activeVoices.get(trackIndex);
    if (voices && voices.length > 0) {
      const cutTime = Math.max(time, this.ctx ? this.ctx.currentTime : 0);
      for (const v of voices) {
        v.isStopped = true;
        try {
          // 3ms quick fade to prevent click/pop while guaranteeing voice termination
          v.gain.gain.cancelScheduledValues(cutTime);
          v.gain.gain.setValueAtTime(v.vol ?? 1.0, cutTime);
          v.gain.gain.linearRampToValueAtTime(0.0001, cutTime + 0.003);
          const actualStop = Math.max(cutTime, (v.stopTime || cutTime));
          v.src.stop(actualStop + 0.003);
          if (v.lfoNodes) {
            for (const lfo of v.lfoNodes) {
              try { lfo.stop(cutTime + 0.003); } catch (e) {}
            }
          }
        } catch (e) {
          // Already stopped
        }
      }
      this.activeVoices.set(trackIndex, []);
    }
  }

  cutAllVoices() {
    const t = this.ctx ? this.ctx.currentTime : 0;
    for (const [tIdx] of this.activeVoices.entries()) {
      this.cutTrackVoices(tIdx, t);
    }
    this.activeVoices.clear();
  }

  jumpTo(seqIndex, lineIndex = 0) {
    this.currentSeqIndex = Math.max(0, Math.min(this.song.sequence.length - 1, seqIndex));
    this.currentLineIndex = Math.max(0, lineIndex);
    this.cutAllVoices();
    if (this.onPositionChange) {
      this.onPositionChange({
        sequenceIndex: this.currentSeqIndex,
        patternIndex: this.song ? this.song.getSequencePattern(this.currentSeqIndex) : 0,
        lineIndex: this.currentLineIndex
      });
    }
  }
}
