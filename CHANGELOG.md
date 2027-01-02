# Changelog

Versions are Git tags. Until 1.0, a new middle number may change the API; what then has to be changed in a game is
under "Changed".

## Unreleased

### Added

- Cloth that lies or hangs still goes to sleep, as bodies do, and costs almost nothing until something moves it.
  `Cloth.is_asleep` asks and `Cloth.wake` wakes it. `Physics.sleeping = false` turns this off as well.

### Changed

- Cloth only looks at the bodies that are really near it, not also at their neighbours in the tree.
- Games for the browser are built with `blood run web_build.main -- PACKAGE OUT`, a program in Blood, in place of the
  Python script `engine_web/build.py`. What it makes is the same.
- The engine's font, the temple's textures and the models of the viewer and the robot demo are made by `make_assets`, in
  Blood, with a short bash script beside each. They were Python scripts. The textures and models come out the same; the
  font and the temple's button and hints are drawn anew and look almost the same.

## 0.3.0 - 2027-01-02

### Added

- **Games in the browser.** `engine_web` is a backend beside `engine_platform`, with WebGL2, WebAudio and the
  browser's keyboard, mouse, gamepads and fingers. `engine_web/build.py` builds a game into a folder for a web server,
  and `demos/web_starter` is one to copy. See [docs/web.md](docs/web.md) for what differs and what was tried.
- **Touch**, in the browser and on computers with a touch screen: `Controls.touches`, `touch_from` and `tapped`, and
  `Touch.stick`, which makes a finger a stick. The first finger is also the left mouse button. Not yet tried on a real
  touch screen.
- `demos/robot`: a machine made in Bloodshot walks round a hall at night.
- `Actor.time`: how far an actor is into its clip.
- `node --test engine_web/page/` checks that browsers would take every shader.

### Changed

- `InputEvent` has three more cases, `Touched`, `Dragged` and `Lifted`. A `match` that names every case needs them.
- Shaders also have to work as GLSL ES 3.00 if the game is to run in a browser. Those of the engine do.

## 0.2.0 - 2027-01-02

### Added

- Models on bones from glTF files: skins, clips that play, loop and ease into each other, and actors with meshes of
  their own.
- Surfaces that are seen through, sorted from the furthest to the nearest.
- The viewer plays a model's clips, with a walking figure as an example.

## 0.1.0 - 2027-01-01

The first release, for Blood 0.0.29 on Linux with OpenGL 4.5 and SDL3.

- Rendering: physically based shading, sun and lamp shadows, ambient occlusion, reflections of what is on the screen,
  particles, glTF models.
- Physics: rigid bodies that stack, sleep and wake, joints (pin, hinge, spring), ray casts, triggers and events, and
  cloth that blows in the wind, lies on bodies, weighs on them and keeps its folds apart.
- Sound: tones, noise and WAV files, mixed with volume, pan, speed and distance.
- Text on the screen, and keyboard, mouse and gamepad input behind named actions.
- Demos: cloth, cube, gallery, marbles, starter, temple and viewer.
