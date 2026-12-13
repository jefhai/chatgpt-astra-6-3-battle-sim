# ChatGPT Astra 6.3 Battle Sim

Play in a phone, tablet or desktop browser with WebGPU and hardware acceleration enabled. Tap or click a mode, or use the arrow keys and Enter.

* **The Furnace Road** — deploy in a volcanic pass.
* **The Drowned Choir** — cross a flooded shrine.
* **Arena Duel** — walk from the waiting room to face the champion.

On either battlefield you can customize both armies, watch with the free camera or join a side.
On the deployment screen, tap a formation or use Left and Right to switch between **Head-on** for opposing lines
and **Sparse** for scattered groups and lone soldiers from both armies.

**AC-130 Cannon View**

Select **AC-130 Cannon View** when deploying or from the pause menu. **X** toggles the view during a battle. The camera circles the field and keeps the center of the reticle on the same ground point as you zoom.

* Move the mouse or press **WASD** to aim. Hold **Shift** to pan faster. Click or press **Space** to fire. Hold to repeat. Ammunition is unlimited. The amber ring shows the wait between shots.
* Scroll or press **+** or **−** to step through 1×, 2×, 5× and 10×. Right-click or press **Z** to cycle. **0** returns to free camera and **1** or **2** joins an army.
* On touchscreens, drag the scene or use the stick to aim. Pinch or tap the magnifier to zoom. Hold the crosshair to fire. Tap the exit icon to return to free camera.
* Both armies react. Survivors get up where they land. Nearby allies pass warnings, flee the impact area and regroup. Toggle **L** or the connected dots to see warning lines. **T** or the clock toggles slow motion.

**Touch controls**

* Drag the left stick to move. Push to its rim to sprint. Drag the scene to look around. Pinch in third person to adjust camera distance.
* Tap the sword for a quick strike or hold to charge. Swipe sideways to slash, up to thrust or down to chop. Release to strike. Hold the shield to guard, drag it to turn, and tap the arrow to jump.
* Tap the eye to change views. In free camera, use the double arrows to fly up or down. The clock changes speed and the connected dots show allied signals.
* Tap pause to change sides, spectate, restart or leave. Rotate for a wider view. For slower devices, start with smaller armies.

**Desktop controls**

Use WASD to move, V to change views and Esc to pause. Press B from pause to go back to the menu.

Select the speaker in the upper right or press **F2** to adjust sound. **M** mutes or restores
the mix. The master starts at 40% and the browser remembers your levels across modes.

This repository contains the ready-to-host static build. Serve the directory over HTTPS or run
`python -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/ locally.
The game runs in the browser with WebGPU and WebAssembly. Both battlefields and Arena Duel
include the first-person and third-person skeletons and animation tracks converted from
the Morrowind animation files supplied for this project. No separate installation is required.

[Water sound credits](audio/Water-credits.md)
