# 🚀 MARS ROVER: SAMPLE HUNT

A fully playable, polished 2D browser game built with **HTML5 Canvas + vanilla JavaScript**. No server, no dependencies, no internet connection required.

---

## ▶️ How to Launch

**Option A – Direct open (simplest):**
1. Navigate to the project folder.
2. Double-click **`index.html`**.
3. The game opens in your default browser immediately.

**Option B – Local HTTP server (recommended for Chrome):**
```bash
# Python 3
python -m http.server 8080

# Then open:
# http://localhost:8080
```

---

## 🎮 Controls

| Key | Action |
|-----|--------|
| `W` / `↑` | Accelerate forward |
| `S` / `↓` | Reverse |
| `A` / `←` | Turn left |
| `D` / `→` | Turn right |
| `Space` | Collect nearby sample |
| `Esc` | Pause / Resume |
| `🔊` button | Toggle sound |
| `⏸` button | Pause |

---

## 🗺️ Game Screens

| Screen | Description |
|--------|-------------|
| **Main Menu** | Start mission or read instructions |
| **Instructions** | Full control reference & mission rules |
| **Level 1** | Static obstacles, 2 samples to collect |
| **Level 2** | Moving hazards + harder terrain, 2 samples |
| **Pause** | Resume, restart level, or return to menu |
| **Victory** | Shows score, time bonus, high score badge |
| **Game Over** | Shows fail reason (time / health), retry option |

---

## 🏆 Scoring

| Event | Points |
|-------|--------|
| Collect a sample | 150 + (time remaining × 0.5) |
| Level complete bonus | time remaining × 2 |

High score is saved automatically in `localStorage`.

---

## 🌋 Level Details

### Level 1 – Basic Exploration
- **Time limit:** 120 seconds  
- **Samples:** 2 (Alpha & Beta)  
- **Hazards:** Static rocks and craters only  
- **Goal:** Navigate carefully, collect both samples

### Level 2 – Advanced Mission
- **Time limit:** 150 seconds  
- **Samples:** 2 (Gamma & Delta)  
- **Hazards:** 3 **moving** rocks (glow red) + 12 static obstacles  
- **Goal:** Dodge moving hazards while securing both samples

---

## ❤️ Health System

- Rover starts with **100 HP**  
- **Bouncing into a static obstacle:** −8 HP (with 600 ms invincibility window)  
- **Contact with a moving hazard:** −22 HP/second  
- Reaching 0 HP = **Mission Failed**

---

## 🎨 Visual Features

- Procedurally drawn Martian terrain (no image files needed)  
- 180 twinkling background stars  
- Detailed 6-wheel rover with animated wheels, solar panel, camera mast and antenna  
- Pulsing glowing research samples  
- Particle effects on collect & collision  
- Live minimap (bottom-right)  
- Hull integrity bar (bottom-left)  
- Colour-coded HUD with objective tracker  

---

## 🔊 Audio

Synthesised with the Web Audio API — no `.mp3` files needed.

| Event | Sound |
|-------|-------|
| Sample collected | Rising two-tone chime |
| Obstacle hit | Low buzz |
| Level complete | Rising four-note fanfare |
| Mission complete (Level 2) | Victory jingle |
| Game over | Descending minor tones |

---

## 📂 Project Structure

```
Game 1/
├── index.html   ← Game shell, all screen overlays
├── style.css    ← Layout, HUD, screen cards, responsive design
├── game.js      ← Complete game engine (~1 150 lines)
└── README.md    ← This file
```

No `assets/` folder required — everything is drawn with Canvas 2D API.

---

## 🛠️ Browser Compatibility

| Browser | Support |
|---------|---------|
| Chrome 100+ | ✅ Full |
| Edge 100+ | ✅ Full |
| Firefox 100+ | ✅ Full |
| Safari 15.4+ | ✅ Full |
| Safari < 15.4 | ✅ (roundRect polyfill included) |

---

## 🔧 Customisation

All level data is in the `LEVEL_DATA` object at the top of `game.js`:

```js
const LEVEL_DATA = {
  1: { time: 120, samples: [...], obstacles: [...], hazards: [] },
  2: { time: 150, samples: [...], obstacles: [...], hazards: [...] },
};
```

Tweak `time`, add more `obstacles`, or increase hazard speeds (`vx`, `vy`) to change difficulty.

---

*Built with HTML5 Canvas · Vanilla JavaScript · CSS3 — zero dependencies.*
