# Push-up Bird

A Flappy Bird-style browser game you control with real push-ups. The live camera fills the screen; the bird, pipes and score are drawn on top of it. Your head moves the bird, and MediaPipe Pose checks each repetition.

Vanilla JavaScript, no build step, no backend, no accounts, no API keys.

## Play

After the GitHub Pages deployment: `https://carlospeterdev.github.io/pushup-bird/`

Run it locally (a camera needs `localhost` or HTTPS):

```sh
npm start            # or: python3 -m http.server 8080
# open http://localhost:8080
```

Any static host works (Vercel: import the repository, framework "Other", no build command).

### Setting up

1. Stand the phone upright on the floor, low, facing you, about 1–1.5 m away. Use even light from the front.
2. Tap **Play** and get into position. Head, both shoulders and at least one whole arm (hand included) must be in the picture.
3. **Calibration:** hold the top position still, then lower only as far as is comfortable and push back up. Your own range becomes the game's range.
4. Fly: up is up, down is down. If the camera loses you, everything freezes and continues by itself once you are back.

Do not push through pain. This is a game, not medical or training advice.

## Modes

- **Classic Endless:** pipes, score, stages Easy → Endless Challenge, three warnings.
- **Practice:** no pipes, no game over, tracking points visible, recalibrate at any time.

Each stage narrows the gap and speeds up the scroll. Pipe heights are random across your calibrated range. The **time between pipes comes from your calibration pace** (2.2–4.5 s) and does not get shorter with the stage, and a height change is limited to what you can reach at that pace.

## Privacy

- Video is processed on your device. Frames are never saved, recorded or uploaded.
- The page's Content Security Policy is `connect-src 'self'`, so the browser blocks requests to other servers. MediaPipe and the model are served from this repository.
- Scores, settings and analytics are in this browser's `localStorage`. **Statistics** lets you export or delete them.

## Architecture

```
camera.js -> pose-detection.js -> features.js
                                     |-> calibration.js      (your range)
                                     |-> pushup-detector.js  (repetition state machine)
                                     |-> bird-controller.js  (head -> target height)
                                     |-> tracking.js         (freeze / auto-resume)
                                     '-> safety-manager.js   (knee warnings)
game-engine.js (physics, collision, pipe-generator) -> renderer.js
player-analytics.js -> storage.js -> ui.js        audio.js (synthesised)
main.js connects everything
```

- **Repetition:** `top → down → bottom → up → top`. Reaching the bottom needs elbow bend, shoulder drop *and* head drop, with separate thresholds in each direction. Head movement alone never counts. A tracking gap over 0.4 s discards the repetition.
- **Wrists** are used in addition to the nose, shoulders, elbows, hips and knees, because an elbow angle cannot be measured without them.
- **Warnings (one shared counter of 3):** knees on the floor; a hand off the floor (wrist up near shoulder height or lifted from its calibrated spot); only the head moving; dipping with straight arms. Each must hold 0.7–1.3 s, then 2 s of clean movement before another can count. Practice Mode only reports them.
- **Knee check:** needs knees clearly visible and two of three signals against your calibrated position. Otherwise the HUD says "Knees: not visible".
- **Hand out of the picture:** advice to move back or bring hands closer, never a warning. Calibration needs both hands visible.
- **Level:** shown only after 3 sessions with 5+ repetitions and 70%+ tracking, from consistency (50%), completion rate (30%) and steadiness (20%). Advanced needs 5 sessions.
- **Performance:** lite model, 640×480 capture, inference capped at 24 fps and slowed on weak devices, GPU with CPU fallback.

## Testing

```sh
npm test                                   # logic, with simulated poses
npm start & npm i --no-save playwright     # then:
node tests/e2e.cjs                         # whole app in Chromium, simulated poses
```

### What has been verified

| How | What |
|---|---|
| Real MediaPipe model in headless Chromium, still photo as a fake webcam | Model loads, face and shoulders detected, camera released on exit, no requests to other hosts |
| Simulated poses only | Calibration, repetition counting, bird control, scoring, collisions, knee warnings, tracking loss and recovery, Practice Mode, analytics, storage |
| Automated browser test | Fullscreen video layout, mute, pause, settings, export/delete, camera permission denial |
| **Not yet tested** | **A real person doing push-ups**, a physical phone, frame rate and battery on mid-range hardware, how the sound actually sounds, knee detection accuracy |

## Known limitations

- Thresholds are tuned on simulated data and need adjustment after real use.
- Anti-cheat rules are estimates from one camera, tested only with simulated poses; they can miss or misjudge, and can be switched off in Settings.
- From a front camera your knees and hips are usually hidden behind your torso, so knee warnings will often be unavailable. A slight side angle can help. Knee detection is **not validated**; treat it as a rough estimate.
- Elbow angles rely on MediaPipe's depth estimate and are noisier than 2D positions.
- Analytics compare your own sessions. They are not strength or fitness measurements.
- Fullscreen is unavailable on some browsers (notably iPhone Safari); the layout still fills the page.
- Records are per browser and disappear if you clear site data.

## Credits

[MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) 0.10.21 and the Pose Landmarker lite model, Apache-2.0, in `assets/`. Art and sound are original, made in code.
