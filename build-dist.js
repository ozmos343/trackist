import fs from 'node:fs';
import path from 'node:path';
import { writeZip } from './src/zip.js';

const rootDir = import.meta.dirname;
const distDir = path.join(rootDir, 'dist');
const jsDir = path.join(distDir, 'js');
const interopDir = path.join(jsDir, 'interop');

// Ensure directories exist without destroying Drive folder ID
fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(jsDir, { recursive: true });
fs.mkdirSync(interopDir, { recursive: true });

console.log('Building self-contained distribution for casuconsulto.click...');

// 1. index.html
let html = fs.readFileSync(path.join(rootDir, 'web/index.html'), 'utf8');
// Update script src to ./js/app.js and css to ./style.css
html = html.replace('src="app.js"', 'src="./js/app.js"');
html = html.replace('href="style.css"', 'href="./style.css"');
fs.writeFileSync(path.join(distDir, 'index.html'), html);

// 2. style.css
fs.copyFileSync(path.join(rootDir, 'web/style.css'), path.join(distDir, 'style.css'));

// 3. demo.xrns
const demoPath = 'C:/Program Files/Renoise 2.8.0/Songs/DemoSong - Sunjammer - I Understand Now.xrns';
if (fs.existsSync(demoPath)) {
  fs.copyFileSync(demoPath, path.join(distDir, 'demo.xrns'));
} else if (fs.existsSync(path.join(rootDir, 'output/test-multi-synth.xrns'))) {
  fs.copyFileSync(path.join(rootDir, 'output/test-multi-synth.xrns'), path.join(distDir, 'demo.xrns'));
}

// 4. JS Files
// web/app.js with path adjustments
let appJs = fs.readFileSync(path.join(rootDir, 'web/app.js'), 'utf8');
appJs = appJs.replace("../src/interop/index.js", "./interop/index.js");
appJs = appJs.replace("../src/writer.js", "./writer.js");
appJs = appJs.replace("../src/model.js", "./model.js");
appJs = appJs.replace("../src/interop/wav-helper.js", "./interop/wav-helper.js");
fs.writeFileSync(path.join(jsDir, 'app.js'), appJs);

// web/audio.js with path adjustments
let audioJs = fs.readFileSync(path.join(rootDir, 'web/audio.js'), 'utf8');
audioJs = audioJs.replace("../src/model.js", "./model.js");
audioJs = audioJs.replace("../src/interop/wav-helper.js", "./interop/wav-helper.js");
fs.writeFileSync(path.join(jsDir, 'audio.js'), audioJs);

// web/synth-gen.js with path adjustment
let synthGenJs = fs.readFileSync(path.join(rootDir, 'web/synth-gen.js'), 'utf8');
synthGenJs = synthGenJs.replace("../src/interop/wav-helper.js", "./interop/wav-helper.js");
fs.writeFileSync(path.join(jsDir, 'synth-gen.js'), synthGenJs);

// web/vfs.js
fs.copyFileSync(path.join(rootDir, 'web/vfs.js'), path.join(jsDir, 'vfs.js'));

// src files
fs.copyFileSync(path.join(rootDir, 'src/model.js'), path.join(jsDir, 'model.js'));
fs.copyFileSync(path.join(rootDir, 'src/reader.js'), path.join(jsDir, 'reader.js'));
fs.copyFileSync(path.join(rootDir, 'src/writer.js'), path.join(jsDir, 'writer.js'));
fs.copyFileSync(path.join(rootDir, 'src/zip.js'), path.join(jsDir, 'zip.js'));
fs.copyFileSync(path.join(rootDir, 'src/xml.js'), path.join(jsDir, 'xml.js'));
fs.copyFileSync(path.join(rootDir, 'src/dump.js'), path.join(jsDir, 'dump.js'));

// interop files
fs.copyFileSync(path.join(rootDir, 'src/interop/index.js'), path.join(interopDir, 'index.js'));
fs.copyFileSync(path.join(rootDir, 'src/interop/effects.js'), path.join(interopDir, 'effects.js'));
fs.copyFileSync(path.join(rootDir, 'src/interop/mod.js'), path.join(interopDir, 'mod.js'));
fs.copyFileSync(path.join(rootDir, 'src/interop/xm.js'), path.join(interopDir, 'xm.js'));
fs.copyFileSync(path.join(rootDir, 'src/interop/s3m.js'), path.join(interopDir, 's3m.js'));
fs.copyFileSync(path.join(rootDir, 'src/interop/it.js'), path.join(interopDir, 'it.js'));
fs.copyFileSync(path.join(rootDir, 'src/interop/spc.js'), path.join(interopDir, 'spc.js'));
fs.copyFileSync(path.join(rootDir, 'src/interop/wav-helper.js'), path.join(interopDir, 'wav-helper.js'));

// 5. vercel.json
const vercelConfig = {
  cleanUrls: true,
  headers: [
    {
      source: "/(.*)",
      headers: [
        {
          key: "Cache-Control",
          value: "public, max-age=3600"
        }
      ]
    }
  ]
};
fs.writeFileSync(path.join(distDir, 'vercel.json'), JSON.stringify(vercelConfig, null, 2));

// 6. Build Info and README.md with deployment guide for Tacitus
const buildTimestamp = new Date().toISOString();
const buildInfo = {
  version: "1.2.0",
  builtAt: buildTimestamp,
  description: "Self-contained multi-format tracker for casuconsulto.click with Chiptune Library & IndexedDB VFS",
  features: [
    "Chiptune Library: 848 vintage scene modules (MOD, XM, S3M, IT, SPC) with instant on-demand streaming",
    "IndexedDB Virtual Filesystem: Unified tree browser for persistent User Files and read-only Library",
    "Impulse Tracker reader: Complete .it / IMPM parser supporting uncompressed, delta, and IT 2.14/2.15 compression",
    "SNES SPC reader: Authentic ID666 metadata and BRR ADPCM audio decoding to 16-bit PCM tracker instruments",
    "VFS actions: Save to IndexedDB, copy library songs to user disk, rename, delete, and direct export",
    "Loop modes: Song, Pattern, Range with transport button, Key L toggle, and Matrix range picker",
    "SFXR 8-bit procedural sound synthesizer with Coin, Laser, Explosion, Random presets in Synth Lab",
    "Advanced modular drum synthesizer with Tone, SVF Filter, Noise, Transient, and Punch controls",
    "Pattern follow playback roll synchronization across sequence boundaries",
    "Multi-format playback and round-trip export (.xrns, .mod, .xm, .s3m)"
  ]
};

fs.writeFileSync(path.join(distDir, 'build-info.json'), JSON.stringify(buildInfo, null, 2));
fs.writeFileSync(path.join(distDir, 'BUILD_VERSION.txt'), `Version 1.2.0 - Built ${buildTimestamp}\nFeatures:\n- ${buildInfo.features.join('\n- ')}\n`);

const readmeContent = `# Tracker - Self-Contained Vercel Distribution (v1.2.0)
For deployment on **casuconsulto.click** (hosted on Vercel).
*Last built: ${buildTimestamp}*

## Architecture & Compatibility
- **Zero build dependencies:** 100% vanilla ES modules, modern Web Audio, and Web Streams.
- **Zero external CDNs or Google Fonts:** uses system monospace font stack (immune to font loading locks).
- **Virtual Filesystem (VFS) & Chiptunes Library:**
  - Integrated 848-track vintage chiptune library (Amiga MOD, FastTracker XM, Scream Tracker S3M, Impulse Tracker IT, and SNES SPC).
  - Persistent User Files stored client-side in IndexedDB (\`TrackerVirtualFS\`).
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
  - Playback loop modes: \`LOOP: SONG\`, \`LOOP: PAT\` (continuous pattern loop), and \`LOOP: RANGE\` (matrix section looping).
  - Smooth follow-playback synchronization across pattern sequence boundaries.

## Deployment Options for casuconsulto.click (Vercel)

### Option A: Sub-path on casuconsulto.click (Recommended)
If your site repository has a \`public/\` folder (standard in Next.js, SvelteKit, Astro, or Vite):
1. Copy this entire distribution folder into \`public/tracker/\`.
2. Deploy or git push to Vercel.
3. Access at: \`https://casuconsulto.click/tracker/\`
*Note: All paths are relative (\`./\`), so it works seamlessly at any subpath.*

### Option B: Standalone Project or Subdomain
1. Place this distribution folder in its own git repo or directory.
2. Run \`vercel\` in the directory, or link the repo in the Vercel dashboard.
3. Point your domain or subdomain (e.g., \`tracker.casuconsulto.click\`) to the project.

## Included Files
- \`index.html\`: Tracker application interface with Pattern Editor, Matrix, Sampler, Mixer, and Synth Lab.
- \`style.css\`: tracker UI theme using system fonts only.
- \`demo.xrns\`: Default starter song bundled locally.
- \`js/\`: Vanilla JavaScript ES modules (audio scheduling, tracker model, reader/writer, synthesis engines, and interop parsers).
- \`vercel.json\`: Caching headers and clean URL configuration for Vercel.
- \`build-info.json\`: Build metadata, timestamp, and changelog.
- \`casuconsulto-tracker-dist.zip\`: Self-contained archive ready for immediate deployment.
`;
fs.writeFileSync(path.join(distDir, 'README.md'), readmeContent);

// 7. Generate ZIP archive
async function createZipBundle() {
  const filesToZip = {};
  function addDir(dir, base) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name.endsWith('.zip')) continue; // Avoid nesting zip in zip
      const full = path.join(dir, ent.name);
      const rel = base ? `${base}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        addDir(full, rel);
      } else {
        filesToZip[rel] = fs.readFileSync(full);
      }
    }
  }
  addDir(distDir, '');
  const zipBytes = await writeZip(filesToZip);
  const zipBuffer = Buffer.from(zipBytes);
  const zipPath = path.join(rootDir, 'casuconsulto-tracker-dist.zip');
  fs.writeFileSync(zipPath, zipBuffer);
  // Also place in dist/ and parent NEWPC/ for easy access
  fs.writeFileSync(path.join(distDir, 'casuconsulto-tracker-dist.zip'), zipBuffer);
  try {
    fs.writeFileSync(path.join(rootDir, '../casuconsulto-tracker-dist.zip'), zipBuffer);
  } catch (e) {}
  console.log(`ZIP package created: ${zipPath} (${zipBytes.length} bytes)`);
}

createZipBundle().then(() => {
  console.log('Distribution build completed successfully at:', distDir);
});
