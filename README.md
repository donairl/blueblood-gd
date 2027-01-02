| `make_assets` | Makes the font, the textures of the temple, and the walker, robot and hall models. Each has a bash script beside its files that runs it |
# Blueblood

A small, modular 3D game engine prototype written in [Blood](https://github.com/anomalyco/blood), a
compiled language with compile-time ownership checks and no garbage collector. It draws with OpenGL 4.5
and opens its window with SDL3.

![The temple demo: an overgrown Javanese temple beside a waterfall in three tiers and a turquoise lagoon, in low sun](docs/temple.png)

![The gallery demo: a crate and six balls on a tiled floor, under a glowing lamp with sparks](docs/gallery.png)

![The marbles demo: hundreds of glass marbles bouncing down a tiled marble staircase by the sea](docs/marbles.png)

> This is a prototype for learning and experiments. Its API changes without notice, and so does Blood,
> which is pre-alpha.

## What works

- **Rendering**
  - PBR materials (glTF's metallic-roughness model) with normal maps
  - Sun shadows in four cascades, plus spot and point lights with shadows
  - Image-based lighting from a sky, and reflections of whatever else is in view
  - Ambient occlusion gathered over several pictures, bloom, fog with light beams, and particles that stream or burst, glowing or see-through
  - Shaders of your own, which can use the engine's lights and shadows and a clock, for wind and water
  - HDR with ACES tone mapping, camera exposure and 4× MSAA
  - Models from binary glTF files (`.glb`), with their materials and textures
  - Models on bones, with clips that play, loop and ease into each other
  - Surfaces that are seen through, drawn from the furthest to the nearest
  - Frustum culling
- **Scene**: an entity-component world with parents and children. Each component type is packed in one
  array.
- **Game loop**: fixed simulation steps, with drawing interpolated between them, so the simulation does
  not depend on the frame rate. Pictures come no more often than the screen shows them, also where vsync
  does not work.
- **Input**: keyboard, mouse, touch and gamepads, through named actions whose buttons can be changed. Every press
  counts exactly once at any frame rate, and the mouse can be locked to turn a camera. Sticks have a dead
  middle, and triggers count as buttons too. Several fingers are told apart, any of them can be a stick, and the
  first is a mouse as well.
- **Sound**: many sounds at once, each with its volume, side and speed, looping or not, and softer and to one
  side when it has a place in the world. Sounds are WAV files, or made in code from waves and noise.
- **Text**: words and plain panels over the picture, fastened to a corner, an edge or the middle of the window,
  sharp at any size. The font has the letters of ASCII only.
- **Physics**: spheres, boxes, capsules, planes and triangle meshes that fall, stack, slide, roll and
  bounce. Fast things do not pass through thin walls. There are ray casts, overlap queries, collision
  layers, triggers, and events for when things begin and stop touching. Bodies that lie still go to
  sleep and cost almost nothing until something touches them: a heap of 1000 balls steps four times as
  fast.
- **Joints**: pins, hinges and springs, between two bodies or a body and the world, for chains, doors,
  pendulums and things that hang.
- **Cloth**: flags, curtains and blankets that hang, fold, blow in the wind and lie on spheres, boxes,
  capsules and planes. It can weigh on the bodies under it, and keep its folds off each other. It goes to sleep
  as bodies do: in the cloth demo a step takes a third of the time once the blanket lies still.

![The cloth demo: a red and white flag, a pirates' flag, silk curtains and a batik blanket over a golden ball, on a terrace by the sea at sunset](docs/cloth.png)

What is new in each version is in [CHANGELOG.md](CHANGELOG.md).

## Requirements

- Linux on x86-64. Other systems are not set up: only Linux has link settings. Games can also be built for
  [browsers](docs/web.md), which takes `wasm-ld`.
- Blood 0.0.29, the version `workspace.blood` pins, and Clang 16 or newer, which Blood needs
- SDL3 and libOpenGL (part of GLVND), with their development files
- A graphics driver with OpenGL 4.5

## Run the demos

Run these from the project folder, because the demos load their shaders and textures from there:

```sh
blood run --release temple.main    # the first picture: a temple in the rainforest, to look at or walk in
blood run gallery.main             # the second: materials, lights, shadows, fog
blood run marbles.main             # the third: up to 800 marbles falling down stairs
blood run --release cloth.main     # flags, curtains and a batik blanket at sunset: Space drops the blanket again
blood run cube.main                # a spinning cube with one simple shader
blood run starter.main             # a ball that jumps on a floor: the least a game needs
blood run viewer.main              # a barrel from a model file; give it a .glb file to see another
blood run viewer.main -- demos/viewer/models/walker.glb   # a figure that walks, waves and waits
blood run --release robot.main     # a machine on bones walks round a hall at night: Space stops it and sends it on
blood run --release marbles.main   # any of them, optimised
```

Press Esc or close the window to quit.

A game can run in a browser as well, with WebGL2: see [docs/web.md](docs/web.md).

```sh
blood run web_build.main -- web_starter build/web --serve   # then open http://localhost:8000
```

In the temple demo a camera glides round the clearing until you click the button at the bottom, which
changes between it and walking:

| Do this | With |
|---|---|
| Change between the gliding camera and walking | Click the button, or Tab |
| Turn the gliding camera, go closer or further | Drag with the left button, the wheel |
| Walk | W A S D or the arrow keys, faster with Shift |
| Look around on foot | Mouse |
| Free the mouse, then quit | Esc, Esc again (a click takes the mouse back) |

The steps lead into the temple, and the path to the water, where salmon leap. The demo takes a few seconds
to open, and it is made for a graphics card: in a window of 1600 x 900, a GeForce RTX 3060 Ti takes 9 to
15 ms for a frame.

![Two statues of the temple demo: a kneeling guard with a club beside the steps, and a Buddha between two flames](docs/temple-statues.png)

The statues are carved in code, after photographs of those of Central Java: the guards follow
[Candi Sewu](https://commons.wikimedia.org/wiki/File:Arca_Dwarapala_Candi_Sewu.jpg), and the Buddha
[Candi Mendut](https://commons.wikimedia.org/wiki/File:Buddha_Mendut.jpg), though he sits with crossed legs as at
Borobudur. Crowned bodhisattvas sit in the niches outside. They are free versions, not copies.

In the marbles demo you can take the camera and throw marbles yourself, and hear them: glass on stone, splashes
and the sea are all made in code. `--hear FILE.wav` writes the first twelve seconds of that to a file.

| Do this | With |
|---|---|
| Take the mouse, then throw a marble | Left click (F throws too) |
| Look around | Mouse, once it is taken |
| Move | W A S D or the arrow keys, faster with Shift |
| Go up, down | E or Space, Q or Ctrl |
| Give the mouse back, then quit | Esc, Esc again |
| The same with a gamepad | Left stick moves, right stick looks, right trigger or A throws, the shoulders go down and up, left trigger is faster |

In the robot demo a walking machine goes round a hall at night, under lamps that shine through mist, over a wet
floor that mirrors them, past a reactor of light in glass. It has 17 bones, a lamp in its head that turns with
it, a core that glows behind glass in its chest, and it strikes sparks where its feet come down. Its legs are
worked out backwards from where the feet should be, so a foot on the floor stays where it is. Space stops it and
sends it on, and it eases from one clip into the other. A picture takes 9 ms on an RTX 2050.

![The robot demo: a machine in white plates over a dark frame walks through mist, its head lamp cutting a beam, beside a column of light](docs/robot.png)

The robot's shape is modelled in code with [Bloodshot](https://github.com/anomalyco/bloodshot), in
`skills/bloodshot/examples/robot.blood`: plates carved from rounded blocks with flat cuts and gaps, a helmet cut
across for one long eye, a waist of bellows, pistons, and hands with fingers, in 53,500 triangles. An export from
Bloodshot does not move, so `demos/robot/models/make_robot.sh` puts each piece on its
bone and writes the two clips. It writes the hall as well. This is the robot as Bloodshot renders it:

![The robot standing in a grey studio: white armour, orange marks, blue lights at its joints and a round core in its chest](docs/robot-model.png)

## Models

`demos/viewer` shows a `.glb` file as the engine draws it. This barrel was written in code with
[Bloodshot](https://github.com/anomalyco/bloodshot), a separate tool in Blood, and has 2,088 triangles:

![The viewer demo: an oak barrel with four iron hoops on a grey floor](docs/barrel.png)

[skills/bloodshot](skills/bloodshot/SKILL.md) is a guide, also for AI agents, to making such a model and putting it
into a game. It covers a model that moves too: the robot above is its second example.

A file with bones and clips moves. The viewer plays the clips of `walker.glb` one after the other, four seconds
each. Its helmet is glass that is seen through. The figure is made by `demos/viewer/models/make_walker.sh`:

![The viewer demo: a small figure in an orange suit and a glass helmet, in the middle of a step](docs/walker.png)

## Packages

| Package | What it does |
|---|---|
| `engine_math` | Frustums, bounding spheres, shadow views and SIMD batch transforms, on top of Blood's `math` |
| `engine_ecs` | Entities, components, parents and children |
| `engine_core` | Fixed-step game loop, input, and gathering what a camera sees |
| `engine_physics` | Rigid body physics: shapes, contacts, a solver, sleeping, joints, queries and events. Cloth |
| `engine_audio` | Sounds and the mixer that plays them together, without any calls to the system |
| `engine_render` | Meshes, materials, textures, shaders, text and the drawing passes, without any OpenGL calls |
| `engine_platform` | The SDL3 window, speakers and gamepads, and the OpenGL 4.5 backend |
| `engine_web` | The same for a browser: WebGL2, WebAudio, and a page to show it in |
| `web_build` | Builds a game into a folder for a web server, and shows it |
| `demos/*` | Programs that use the engine |

A few rules hold throughout:

- **All foreign and unsafe code is in `engine_platform` and `engine_web`.** The other engine packages are plain checked
  Blood.
- **GPU objects are linear types**, so the compiler refuses code that forgets to free one.
- **The renderer and input are services.** `engine_render` says what it needs, and the program provides
  the desktop, the browser or a headless backend for tests.
- **Limits are in the types.** A field of view or a step rate outside its range is not a valid value.

## Test

```sh
blood check
blood lint
blood test
```

`node --test engine_web/page/` checks that browsers would take every shader; it needs `glslangValidator`.

The tests need no window or GPU. Many of them generate random input; to try more of it, natively and
fast:

```sh
blood test --release --seeds 0:500
```
