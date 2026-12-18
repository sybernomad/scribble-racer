# Scribble Racer ✏️🏁

A free-to-play, hyper-casual racing game for phones. You draw your car's wheels in real time and race a rival over shifting terrain to the finish line.

It is a Progressive Web App: plain HTML, CSS and JavaScript with no build step and no dependencies (a small built-in WebGL renderer draws the 3D world). It runs directly from GitHub Pages, can be installed to the home screen, and works offline.

**Look:** a 2.5D side-scroller with a slightly angled camera. Tracks are built from flat-shaded 3D blocks in bright themes (meadow, beach, desert pyramids, snow, volcano, sky islands). You and your rival ride parallel lanes, one in front and one behind, so you can always see each other. Your 2D drawing is extruded into thick, solid 3D tires.

## How to play

- Your car drives itself. **Draw a shape in the box at the bottom.** When you lift your finger, that drawing becomes both wheels.
- Redraw any time. Tap a thumbnail on the left to reuse one of your last three wheels.
- Bigger drawings make bigger wheels. The stats under the pad (Speed / Grip / Paddle / Size) show what your shape is good at.

| Terrain | What works | Why |
|---|---|---|
| 🛣️ Flat road, hills | Big circles | Smooth rolling and a high top speed |
| 🪜 Stairs, 🧱 steep walls | Stars, triangles, jagged shapes | Sharp corners give grip and dig into walls |
| 🧊 Ice | Spiky shapes | Spikes bite into the ice, circles slide back |
| 🌊 Water | Crosses, flat paddles | Faces that push against the water make thrust |
| 🌋 Lava | Huge circles | They keep your car body above the lava. Wheels slowly melt, so redraw them |
| 🌀 Updraft over a chasm | Propellers (long thin blades) | Spinning blades make lift |

- ⚡ **Boost**: the meter fills slowly over time and when you grab bolts. Tap ⚡ to boost.
- ✏️ **Scribble**: grab a pencil, then tap ✏️ to turn your rival's wheels into useless scribbles for 3 seconds. Your rival can do this to you too!
- Floating emoji pop up above the racers when something happens (a redraw, a splash, an overtake, a crash).
- 🛠 **Garage**: stars you earn unlock new rides (Toy Bike, Woody, Coaster, Neon Rider, Piggy, Ducky) and tire styles (Ink, Pencil, Tentacle, Baguette, Candy Cane, Neon Tube).
- ↺ sends you back to the last checkpoint if you get stuck.
- **Two modes** (toggle on the course screen):
  - 🏁 **Race a rival**: win by 3s for ★★, by 7s for ★★★.
  - 🧭 **Solo ride** (default): no opponent, just you and the course. ★ for finishing, ★ for a clean run (no crashes or resets), ★ for beating the par time.
- Stars from either mode unlock the next course and Garage items.
- There are 9 races, each against a tougher rival. Beat a race to unlock the next. Win by more than 3 seconds for ★★, or by more than 7 seconds for ★★★.

## Deploy to GitHub Pages

1. Create a new GitHub repository and push this folder to it:
   ```powershell
   git init
   ```
   ```powershell
   git add .
   ```
   ```powershell
   git commit -m "Scribble Racer"
   ```
   ```powershell
   git branch -M main
   ```
   ```powershell
   git remote add origin https://github.com/<you>/<repo>.git
   ```
   ```powershell
   git push -u origin main
   ```
2. On GitHub, open **Settings → Pages**. Under **Build and deployment**, set Source to **Deploy from a branch**, the branch to **main**, and the folder to **/ (root)**. Save.
3. After a minute the game is live at `https://<you>.github.io/<repo>/`. Open it on your phone and choose **Add to Home Screen** (or tap the **⬇ Install** button on the menu) to install it.

All paths are relative, so the game works from any repository name or subfolder. `.nojekyll` stops GitHub from running Jekyll on the files.

## Updating the game

The service worker (`sw.js`) loads from the network first and falls back to its cache, so players get updates automatically whenever they're online. If you add new files, list them in `ASSETS` in `sw.js` and bump `CACHE` (for example to `scribble-racer-v2`) so offline players get them too.

## Run locally

Any static web server works. Service workers need `http://localhost`, not `file://`.

```powershell
python -m http.server 8173
```

Then open http://localhost:8173.

## Project layout

```
index.html              page shell, HUD, menus
css/style.css           notebook-doodle styling, responsive portrait and landscape
js/main.js              game loop, drawing pad, UI, save data, sound, PWA install
js/shape.js             turns a stroke into a wheel and scores roundness, grip and paddle
js/car.js               custom physics: chassis, spinning wheels of any shape, water, lift, lava
js/track.js             level list and terrain generator (stairs, walls, ice, water, lava, updrafts)
js/ai.js                rival driver: looks ahead, picks wheels, with delay and mistakes by skill
js/gl.js                tiny WebGL layer: shaders, matrices, flat-shaded mesh builder
js/render3d.js          2.5D world: block terrain, themes, scenery, camera, particles, emoji
js/vehicles.js          toy ride frames, riders, and extruded tire skins (garage items)
sw.js                   offline cache
manifest.webmanifest    PWA manifest
icons/                  app icons (regenerate with: node tools/make-icons.mjs)
```

Progress (unlocked levels, stars, best times) is saved in `localStorage` on the device.
