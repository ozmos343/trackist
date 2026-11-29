// Creates standard RIFF/WAVE audio byte arrays from raw PCM data

export function pcm8ToWav(int8Array, sampleRate = 22050) {
  const numSamples = int8Array.length;
  const headerSize = 44;
  const totalSize = headerSize + numSamples;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  // "RIFF"
  out.set([0x52, 0x49, 0x46, 0x46], 0);
  view.setUint32(4, totalSize - 8, true);
  // "WAVE"
  out.set([0x57, 0x41, 0x56, 0x45], 8);
  // "fmt "
  out.set([0x66, 0x6d, 0x74, 0x20], 12);
  view.setUint32(16, 16, true); // subchunk1 size
  view.setUint16(20, 1, true);  // audio format 1 = PCM
  view.setUint16(22, 1, true);  // num channels = 1 (mono)
  view.setUint32(24, sampleRate, true); // sample rate
  view.setUint32(28, sampleRate * 1, true); // byte rate (sampleRate * numChannels * bitsPerSample/8)
  view.setUint16(32, 1, true);  // block align
  view.setUint16(34, 8, true);  // bits per sample
  // "data"
  out.set([0x64, 0x61, 0x74, 0x61], 36);
  view.setUint32(40, numSamples, true);

  // Convert 8-bit signed to 8-bit unsigned (WAV standard for 8-bit is unsigned)
  for (let i = 0; i < numSamples; i++) {
    const val = int8Array[i];
    // If input is signed (-128..127), convert to 0..255
    const uval = typeof val === 'number' ? (val + 128) & 0xFF : 128;
    out[headerSize + i] = uval;
  }

  return out;
}

export function pcm16ToWav(int16Array, sampleRate = 44100) {
  const numSamples = int16Array.length;
  const dataSize = numSamples * 2;
  const headerSize = 44;
  const totalSize = headerSize + dataSize;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  // "RIFF"
  out.set([0x52, 0x49, 0x46, 0x46], 0);
  view.setUint32(4, totalSize - 8, true);
  // "WAVE"
  out.set([0x57, 0x41, 0x56, 0x45], 8);
  // "fmt "
  out.set([0x66, 0x6d, 0x74, 0x20], 12);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  // "data"
  out.set([0x64, 0x61, 0x74, 0x61], 36);
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    view.setInt16(headerSize + i * 2, int16Array[i], true);
  }

  return out;
}

export function wavToPcm(wavBytes) {
  if (!wavBytes || wavBytes.length < 44) {
    return { pcm8: new Int8Array(0), pcm16: new Int16Array(0), sampleRate: 22050, bitsPerSample: 8, channels: 1 };
  }

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);

  let pos = 12;
  let sampleRate = 22050;
  let bitsPerSample = 8;
  let channels = 1;
  let dataOffset = 44;
  let dataSize = wavBytes.length - 44;

  while (pos < wavBytes.length - 8) {
    const chunkId = String.fromCharCode(wavBytes[pos], wavBytes[pos + 1], wavBytes[pos + 2], wavBytes[pos + 3]);
    const chunkSize = view.getUint32(pos + 4, true);

    if (chunkId === 'fmt ') {
      channels = view.getUint16(pos + 10, true);
      sampleRate = view.getUint32(pos + 12, true);
      bitsPerSample = view.getUint16(pos + 22, true);
    } else if (chunkId === 'data') {
      dataOffset = pos + 8;
      dataSize = Math.min(chunkSize, wavBytes.length - dataOffset);
      break;
    }
    pos += 8 + chunkSize;
  }

  if (bitsPerSample === 16) {
    const numSamples = Math.floor(dataSize / 2);
    const pcm16 = new Int16Array(numSamples);
    const pcm8 = new Int8Array(numSamples);
    for (let i = 0; i < numSamples; i++) {
      const val = view.getInt16(dataOffset + i * 2, true);
      pcm16[i] = val;
      pcm8[i] = val >> 8;
    }
    return { pcm8, pcm16, sampleRate, bitsPerSample: 16, channels };
  } else {
    const numSamples = dataSize;
    const pcm8 = new Int8Array(numSamples);
    const pcm16 = new Int16Array(numSamples);
    for (let i = 0; i < numSamples; i++) {
      const uval = wavBytes[dataOffset + i];
      const sval = uval - 128;
      pcm8[i] = sval;
      pcm16[i] = sval << 8;
    }
    return { pcm8, pcm16, sampleRate, bitsPerSample: 8, channels };
  }
}
