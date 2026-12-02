# manifest — agent-projects/renoise-tracker

- **reads:** `.xrns`, `.mod`, `.xm`, `.s3m`, `.it`, `.spc` module files, `web/` UI assets, `src/` parser/interop modules
- **writes:** `dist/`, `casuconsulto-tracker-dist.zip`, exported `.xrns` / rendered audio in `output/`
- **provides:** Trackist — browser-based Renoise `.xrns` workstation, Web Audio chiptune synthesis lab, and multi-format tracker converter (`server.js`, `build-dist.js`)
- **needs:** Node.js v18+
- **entry point:** `node server.js` (http://localhost:3000) | `npm run build`
- **tests:** `npm test` (`node test/test-roundtrip.js`)
