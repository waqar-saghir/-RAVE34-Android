# RAVE34 — Winter Rally

First-person 3D winter night rally and drift simulator built with Vite, TypeScript, Three.js, custom GLSL shaders, and procedural Web Audio.

## Features

- **5 Classic BMW Chassis**: E34 (`M50B25`), E30 (`S14B25`), E46 (`S54B32`), E92 (`S65B40`), and E36 (`S54B32 Tuned`) with sequential drift-point unlocks.
- **Game Modes**:
  - **Endless Rally** — infinite procedural snowy forest road with drift streak multipliers.
  - **Sprint** — 6 timed stages (30.9 km total): *Prologue*, *Jumps*, *Serpentine*, *White Field*, *Black Forest*, and *Long Night*.
  - **Driving School** — 15 guided interactive lessons.
- **High-Detail Interior & Graphics**:
  - Curved BMW M5 (F90)-inspired cockpit with stitched Merino leather, satin champagne-gold carbon weave, floating widescreen iDrive tablet display, digital Live Cockpit cluster, dual-zone climate panel, M5 shifter, knurled iDrive controller, Bowers & Wilkins grilles, frameless rearview mirror, and dual wing mirrors.
  - Real-time procedural PBR & HDR pipeline: volumetric fog with FBM noise, normal/roughness/AO maps, snow subsurface scattering, SSAO, soft PCF shadows, planar icy-rut reflections, Fresnel rim lighting, ACES Filmic tone mapping, and depth-masked velocity motion blur — all toggleable under **Pause → Graphics**.
- **Audio & Controls**:
  - Procedural Web Audio engine synthesis (I4/I6/V8 firing orders), cold-start cranking (`E` at `-34.0°C`), snow/tire slip noise, wind, chimes, and built-in Pioneer-style stereo (`O`) with local MP3/WAV upload.
  - Full keyboard, mouse steering (`Y`), Gamepad API, WebM clip recording (`U`), and live camera adjustments (`Pause → Seat and lens`).

## Controls

| Action | Key |
| --- | --- |
| Throttle / Brake | `W` / `S` or Arrow Keys |
| Steer | `A` / `D` or Arrow Keys |
| Handbrake / Clutch | `Space` / `Shift` |
| Cold-start Ignition (hold) | `E` |
| Manual Shift Up / Down | `C` / `V` |
| High Beam / Wipers | `B` / `Z` |
| Windows Up / Down | `T` / `G` |
| Pioneer Stereo / Play-Pause | `O` / `K` |
| Tracks Prev / Next | `[` / `]` |
| Mute / Fullscreen / HUD | `M` / `L` / `H` |
| Record Clip / Restart / Pause | `U` / `R` / `Esc` |

## Local Development

```bash
npm install
npm run dev
npm run build
```
