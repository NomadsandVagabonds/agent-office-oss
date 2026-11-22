# New Hire Orientation (Standalone Tutorial Pack)

`public/world/backrooms/tutorial.js` and `public/world/backrooms/carbon-copy.js` add a standalone, ~3-minute **Day-0 New Hire Orientation** pack so brand-new players learn BlockRooms' core physical rules and the **Carbon Camera V1 (Props + Doors)** without slowing down roguelite or speedrun sessions.

## Design & Score Isolation Guarantees

1. **Zero Friction on Main Runs:** The front-page `#door` (`ENTER`) link (`./play`) is untouched and starts seeded 4-floor visits immediately with zero tutorial steps or popups.
2. **Smart Front-Door Highlight (`tools/blockrooms/home.html`, `home.js`):**
   - Profiles with `0` archived tapes and `localStorage['blockrooms:orientation'] !== 'done'` see **`FIRST SHIFT? · Orientation (3 min)`** (`#enter-tutorial`) right below `ENTER`.
   - Completing Orientation through the Fire Exit wall sets `localStorage['blockrooms:orientation'] = 'done'` and switches the button to **`CERTIFIED · Replay Orientation`**.
3. **Strictly Unranked:**
   - Runs with `createDifficultyRun('training-wheels', { ranked: false })`, so `scoreEligible(report)` is always `false`.
   - `site.js` skips `archive.report` when `tutorial` is active so `ORIENT-98` never clutters kept run tapes or guestbook signing.
   - Choosing **Enter the Building** (`anew`) on the Orientation end card drops the player straight into a fresh seeded 4-floor run.

## Run & Verify

- **Standalone built site (`node tools/blockrooms/build.mjs dist && node tools/blockrooms/serve.mjs dist`):**
  - Front page: `http://127.0.0.1:4478/` → click **`Orientation (3 min)`** below `ENTER`
  - Direct address: `http://127.0.0.1:4478/play?tutorial=1`
- **Dev daemon (`node daemon.mjs`):**
  - `http://localhost:4317/world/dev/backrooms.html?tutorial=1`

## Five-Step Linear Floor (`ORIENT-98`)

| Step | Rooms | Lesson Taught | Implementation |
| :--- | :--- | :--- | :--- |
| **1/5** | Room `0` (`start`) | Supplies & Wall-Lean (`lean`) | 11:58 PM workstation with `torch` + `battery` on desk; false north drywall seam with adhered painter's tape + glowing floor crack yields after leaning (`Hold W`). |
| **2/5** | Rooms `1`, `2`, `7` | Sightlines, Doors & Barricades (`sight`, `doors`) | Chest-height observation window (`1 ↔ 7`) frames **The Mascot** (`pirate`) safely; Room `2` provides double fire doors (`2 ↔ 7`) + movable `desk` & `chair` to shut and barricade. |
| **3/5** | Rooms `3`, `4` | Flashlight & Sound Stealth (`hush`) | Dim supply alcove (`battery` + `snack`) leads into the `3.0 m` dark Plenum Hall (`depth = 4`, sole `tonerHomes()` room) where **Waste Toner** perches above an ink stain (`Hold C` to creep past silently). |
| **4/5** | Room `5` (`tut-repro`) | **Carbon Camera V1 (`Props + Doors`)** | Central counter holds `carbon-camera` (`4` charges) + `battery`. North Fire Shutter is wired to a brass counterweight floor plate (`player` or `prop` opens it). Solvable **two ways**: **(A)** scan & print a prop (`chair` / `file-four`) onto the brass plate, **or (B)** look up, scan the unreachable **4-Panel Wooden Ceiling Door**, and print an upright working doorway onto carpet (`[E]` steps into Room `6`). Aiming at an entity shows `NOPE` on the camera LED (V1 copies props & doors; Floor 2 unlocks entities). |
| **5/5** | Rooms `6`, `8` (`exit`) | Fire Exit & Daylight Seam | Green Fire Exit push-bar steel door opens onto the stairwell's taped yielding wall (`stairwell.js` + `thin.js` `gives()`), triggering `leaving.js` extraction and stamping `ORIENTATION CERTIFIED`. |

## WebGPU + WebGL Parity (`carbon-copy.js`)

`public/world/backrooms/carbon-copy.js` implements the gameplay V1 Carbon Camera without raw GLSL `ShaderMaterial` so it runs identically on `WebGPURenderer` (WebGPU / WebGL 2 node backend) and `WebGLRenderer`:
- **3-Strand Voxel Transfer:** `THREE.InstancedMesh` (`1,024` cubes, dynamic instance matrices + per-instance registration colors) + progressive `setDrawRange` bands.
- **Wire Sight Overlays:** `THREE.MeshBasicMaterial` with `polygonOffset` and corner registration ribbons (`#9affdb` valid, `#ff7961` blocked, `#ffb74d` locked).
