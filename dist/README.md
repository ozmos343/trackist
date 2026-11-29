# Tracker - Self-Contained Vercel Distribution (v1.2.0)
For deployment on **casuconsulto.click** (hosted on Vercel).
*Last built: 2026-11-29T10:58:12.273Z*

## Architecture & Compatibility
- **Zero build dependencies:** 100% vanilla ES modules, modern Web Audio, and Web Streams.
- **Zero external CDNs or Google Fonts:** uses system monospace font stack (immune to font loading locks).
- **Virtual Filesystem (VFS) & Chiptunes Library:**
  - Integrated 848-track vintage chiptune library (Amiga MOD, FastTracker XM, Scream Tracker S3M, Impulse Tracker IT, and SNES SPC).
  - Persistent User Files stored client-side in IndexedDB (`TrackerVirtualFS`).
  - Search, format filtering (MOD, XM, S3M, IT, SPC, USER), folder trees, save current song, and copy library tracks to user storage.
- **Formats:**
  - Opens and writes .xrns song files (Renoise 2.8 / 3.x compatible).
  - Reads, plays, and round-trips ProTracker .mod, FastTracker II .xm, Scream Tracker 3 .s3m, and Impulse Tracker .it.
  - Reads SNES .spc sound snapshots with ID666 metadata and decoded BRR instruments.
- **Integrated Synthesis Engines Lab:**
  - 👾 **SFXR 8-Bit Synth** (Tomas Pettersson's DSP algorithm with Coin, Laser, Explosion, Powerup, Hit, Jump, Blip, Random, and Mutate)
  - 🥁 **Drum Synth** (Basic templates: Kick, Snare, Hats, Clap, Tom, Rimshot, Cymbal; Full Featured modular synth: Wave/FM/Metallic Tone, SVF Filter LP/BP/HP, Noise, Click Transient, and Punch Drive)
  - 🎛 **Subtractive Synth** (Dual Osc, Detune, Sub-osc, SVF Filter LP/BP/HP, Envelopes, Overdrive)
  - 🌊 **Multi-Operator Additive Synth** (8 Partials, Inharmonicity, Spectral Damping)
  - ⚡ **2-Operator FM Synth** (Carrier + Modulator with adjustable ratio, mod index, and decay)
  - 🎹 **Basic 1-Operator Synth** (Sine, Saw, Square, PWM Pulse, Triangle, Noise)
- **Pattern Sequencing & Loop Modes:**
  - Playback loop modes: `LOOP: SONG`, `LOOP: PAT` (continuous pattern loop), and `LOOP: RANGE` (matrix section looping).
  - Smooth follow-playback synchronization across pattern sequence boundaries.

## Deployment Options for casuconsulto.click (Vercel)

### Option A: Sub-path on casuconsulto.click (Recommended)
If your site repository has a `public/` folder (standard in Next.js, SvelteKit, Astro, or Vite):
1. Copy this entire distribution folder into `public/tracker/`.
2. Deploy or git push to Vercel.
3. Access at: `https://casuconsulto.click/tracker/`
*Note: All paths are relative (`./`), so it works seamlessly at any subpath.*

### Option B: Standalone Project or Subdomain
1. Place this distribution folder in its own git repo or directory.
2. Run `vercel` in the directory, or link the repo in the Vercel dashboard.
3. Point your domain or subdomain (e.g., `tracker.casuconsulto.click`) to the project.

## Included Files
- `index.html`: Tracker application interface with Pattern Editor, Matrix, Sampler, Mixer, and Synth Lab.
- `style.css`: tracker UI theme using system fonts only.
- `demo.xrns`: Default starter song bundled locally.
- `js/`: Vanilla JavaScript ES modules (audio scheduling, tracker model, reader/writer, synthesis engines, and interop parsers).
- `vercel.json`: Caching headers and clean URL configuration for Vercel.
- `build-info.json`: Build metadata, timestamp, and changelog.
- `casuconsulto-tracker-dist.zip`: Self-contained archive ready for immediate deployment.
