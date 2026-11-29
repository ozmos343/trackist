# Trackist (Renoise Web Tracker & Chiptune Workstation)

[![License: WTFPL](https://img.shields.io/badge/License-WTFPL-brightgreen.svg)](LICENSE)
[![Format: XRNS](https://img.shields.io/badge/Format-Renoise%20XRNS-orange.svg)]()
[![Interop: MOD / XM / S3M / IT / SPC](https://img.shields.io/badge/Interop-MOD%20%7C%20XM%20%7C%20S3M%20%7C%20IT%20%7C%20SPC-blue.svg)]()
[![Web Audio](https://img.shields.io/badge/Audio-Web%20Audio%20API-purple.svg)]()

A modern browser-based Renoise tracker workstation, chiptune synthesis lab, and multi-format module converter.

Features lossless `.xrns` reading/writing, cross-format module conversion (`.mod`, `.xm`, `.s3m`, `.it`, `.spc`), an integrated Web Audio playback engine, procedural synthesis generator, and in-browser pattern editing.

---

## Features

- **Lossless `.xrns` Engine (`src/`)**:
  - Full read/write parser and serializer for Renoise `.xrns` (ZIP archive containing `Song.xml` + sample data).
  - Preserves track parameters, routing, effect columns, automation, instrument envelopes, and multi-sample definitions.
- **Legacy Tracker Interoperability (`src/interop/`)**:
  - **ProTracker (`.mod`)**: Multi-channel legacy module parsing, period-to-pitch math, volume scaling, and pattern decoding.
  - **FastTracker II (`.xm`)**: Linear & Amiga frequencies, envelopes, multi-instrument sample banks, and effect conversions.
  - **Scream Tracker 3 (`.s3m`)**: Pattern unpacking, sample headers, and command translation.
  - **Impulse Tracker (`.it`)** & **SNES (`.spc`)**: Extended effect commands, compression handling, and chiptune timbre mapping.
- **Web Tracker UI & Synth Lab (`web/`)**:
  - Real-time pattern viewer and sequencer powered by the Web Audio API.
  - Built-in synthesis generator for procedural instrument creation (subtractive, FM, chiptune pulses, noise).
  - Virtual File System (`vfs.js`) for browser-side project management, importing modules, and exporting `.xrns`.
- **Roundtrip Verification & Test Suite (`test/`)**:
  - Automated roundtrip tests verifying song reconstruction fidelity, sample alignment, and effect fidelity.

---

## Getting Started

### Prerequisites
- Node.js (v18+)

### Running the Web Tracker
```bash
node server.js
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### Running Tests
```bash
npm test
```
Runs the roundtrip parser validation against test `.xrns` files.

---

## Directory Structure

```
renoise-tracker/
├── src/
│   ├── reader.js        # XRNS unpacker and Song.xml parser
│   ├── writer.js        # XRNS packer and XML serializer
│   ├── model.js         # Object model for songs, tracks, patterns, instruments
│   └── interop/         # MOD, XM, S3M, IT, SPC format converters
├── web/
│   ├── index.html       # Web tracker user interface
│   ├── app.js           # Main UI orchestrator & tracker state
│   ├── audio.js         # Web Audio API multi-channel playback engine
│   ├── synth-gen.js     # Procedural synthesis instrument generator
│   └── vfs.js           # In-browser virtual file system
├── test/                # Roundtrip and format interop test suites
├── server.js            # Local dev server
└── build-dist.js        # Distribution packager
```

---

## License

This project is licensed under the **WTFPL** (Do What The Fuck You Want To Public License) - see the [LICENSE](LICENSE) file for details.
