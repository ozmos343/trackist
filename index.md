# renoise-tracker — index

Browser-based Renoise `.xrns` tracker workstation, chiptune synthesis lab, and multi-format module converter (`.mod`, `.xm`, `.s3m`, `.it`, `.spc`). Active Git repo lives at `C:\projects\renoise-tracker` (`ozmos343/trackist`); this folder holds the frozen working-tree snapshot and build deliverables.

## key files & directories
- `server.js` — local Node.js HTTP server for the web tracker (`http://localhost:3000`)
- `build-dist.js` — builds standalone static bundle into `dist/` and `casuconsulto-tracker-dist.zip`
- `src/` — lossless `.xrns` parser/serializer and legacy tracker format interop
- `web/` — Web Audio playback engine, pattern editor UI, synth lab, and VFS
- `test/` — automated roundtrip verification (`npm test`)
- `dist/`, `casuconsulto-tracker-dist.zip` — compiled static deliverables
- `manifest.md`, `README.md` — Ozmos Project Complex registration & usage docs
