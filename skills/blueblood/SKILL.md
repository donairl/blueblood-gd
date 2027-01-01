---
name: blueblood
description: Build and change 3D games and demos with the Blueblood engine, which is written in the Blood language (`.blood` files, `package.blood`, `workspace.blood`). Use it to add objects, physics, lights, materials, shaders, particles or collision events, to start a new game from `demos/starter`, to work on the `engine_*` packages, or to fix a Blood compile error in this repository.
---

# Working with Blueblood

Blueblood is a small 3D engine: OpenGL 4.5 and SDL3, in the Blood language, on Linux. Blood is young and
changes often, so do not write it from memory. Copy what nearby code does and let the compiler check it.

In a game that has the engine as a submodule, the paths below are inside that submodule's folder.

## Work in this order

1. Read the nearest example: `demos/starter` (the least a game needs), `demos/gallery` (textures, lamps, fog,
   particles), `demos/marbles` (meshes, triggers, own shader, a camera the player flies), `demos/temple` (walking with
   collisions, a button on the screen, wind and water in shaders, many plants from a few meshes), `demos/cloth` (a
   few flags, curtains and a blanket, with light that comes through the cloth in `fabric.frag`). To start a game, follow `docs/new-project.md`.
2. Look names up instead of guessing:
   - `blood show engine_physics.Body --sig` for anything in the workspace, `blood map --sig engine_ecs` for a
     whole package
   - `blood guide` and `blood guide ownership|effects|testing|ffi|perf` for the language
3. Make the change, then run all three. Every one has to be clean before you call it done:

   ```sh
   blood check
   blood lint
   blood test
   ```

4. If it changes what one sees, render a picture and look at it. Tests cannot tell that a scene is black:

   ```sh
   SDL_VIDEODRIVER=offscreen blood run marbles.main -- --shot /tmp/shot.png
   ```

   `cloth`, `cube`, `gallery`, `marbles`, `temple` and `viewer` take `--shot`. `starter` does not.

Run programs from the folder with `workspace.blood`: shaders and textures are found from there. Run
`blood check` alone after an edit, before starting several `blood` commands at once. `blood test 'marbles.*'`
runs one package's tests.

## The packages

| Package | Holds | May use |
|---|---|---|
| `engine_math` | Frustums, shadow views, batch transforms | `math` |
| `engine_ecs` | `World`, `Entity`, `Transform` and the components | `math` |
| `engine_core` | `GameLoop`, `Input`, `Scene` | the two above |
| `engine_physics` | `Physics`, `Body`, `Shape`, events, ray casts, `Cloth` | `engine_ecs` |
| `engine_render` | `Stage`, `Assets`, `Material`, meshes, GLSL in `shaders/` | no OpenGL calls |
| `engine_platform` | SDL3 and OpenGL | the only package with `ffi` |

Keep foreign calls in `engine_platform`. Something new that the GPU has to do is a function of the `Renderer`
service in `engine_render/src/render.blood`, and it needs both backends: `engine_platform/src/desktop.blood`
and the headless one in `engine_render/src/headless.blood`.

If you change a struct that a shader reads, such as `FrameParams`, change its GLSL block in
`engine_render/shaders`, its `..._BYTES` in `engine_platform/src/gl.blood` and its size test together.

## Recipes

Distances are metres, angles radians, colours linear RGB, and up is +Y.

Something solid that falls. **A body ignores its entity's scale.** The meshes are 1 across, so scale by the full
size, but a `Shape` takes half sizes and radii:

```blood
pub fn add_crate(mut w: engine_ecs.World, mut p: engine_physics.Physics, mesh: engine_ecs.MeshHandle, look: engine_ecs.MaterialHandle, place: math.Vec3) -> engine_ecs.Entity fails { engine_ecs.EcsError, engine_physics.PhysicsError } {
    let e = w.spawn(engine_ecs.Transform { translation: place, scale: math.Vec3.splat(1.0) })?
    w.set_mesh(e, mesh, look)?
    let half = engine_physics.Length(0.5)
    p.set_body(w, e, engine_physics.Body { shape: engine_physics.Shape.Box { x: half, y: half, z: half }, mass: engine_physics.Mass(20.0), restitution: engine_ecs.Share(0.1) })?
    e
}
```

- Without a `mass` a body stays where the game puts it, and pushes what it meets when the game moves it.
- `Shape.Plane` and `Shape.Mesh` cannot have mass. A mesh is solid only from its front, where corners go round
  counter-clockwise.
- To kick a body, use `p.push(e, impulse, place)` or `p.set_speed(e, ..)`. Do not move a falling body with
  `set_transform` each step.

One fixed step. `begin_step` comes first, then the game's changes, then the physics, then its events:

```blood
pub fn step(mut w: engine_ecs.World, mut p: engine_physics.Physics, door: engine_ecs.Entity, seconds: f32) -> u32 fails { engine_ecs.EcsError } {
    w.begin_step()
    let t = w.transform(door)?
    w.set_transform(door, engine_ecs.Transform { translation: t.translation.add(math.Vec3.new(0.0, seconds, 0.0)), ..t })?
    p.step(mut w, seconds)?
    let gone: Vec<engine_ecs.Entity> = []
    for event in p.events() {
        match event {
            .Enter { b, trigger, .. } => { if trigger { gone.push(b) } }
            .Exit { .. } => {}
        }
    }
    for e in gone { w.despawn(e)? }
    gone.len().to_u32()
}
```

- In an event from a trigger, `a` is the trigger and `b` is what came in. Otherwise either may be first.
- Collect first and despawn after, as above: `w` and `p` cannot change while you read from them. Despawning is
  enough, and the physics forgets the body in the next step.
- Game rules go in the fixed step. Using the frame's own time makes the game depend on the frame rate.

Cloth is a grid of points in the world's own space. The physics moves them, and a mesh shows them:

```blood
pub fn hang_curtain(mut w: engine_ecs.World, mut assets: engine_render.Assets, look: engine_ecs.MaterialHandle, place: math.Vec3) -> (engine_physics.Cloth, engine_ecs.MeshHandle) needs { engine_render.Renderer } fails { engine_ecs.EcsError, engine_render.RenderError } {
    let weave = engine_physics.Weave { columns: engine_physics.Strands(25), rows: engine_physics.Strands(31), width: engine_physics.Length(1.6), height: engine_physics.Length(2.0) }
    let c = engine_physics.Cloth.new(weave, place, math.Quat.IDENTITY)
    for column in 0..c.columns() { let _ = c.pin_here(column, 0) }
    let mesh = assets.add_mesh(engine_render.sheet(c.points(), c.columns()))?
    w.set_mesh(w.spawn(engine_ecs.Transform {})?, mesh, look)?
    (c, mesh)
}
```

- Call `c.step(physics, wind, seconds)` after each `Physics.step`. In each frame `c.between(alpha, mut points)`,
  `data.bend_sheet(points, c.columns())` and `assets.update_mesh(mesh, data.vertices)` show it: see `show` in
  `demos/cloth/src/scene.blood`. Leave its entity's transform alone.
- `c.pin(column, row, place)` holds and moves a point, `c.unpin` lets go.
- Bodies push it, but it does not push them, and it passes through itself and through `Shape.Mesh`. Only its points
  collide, so keep them closer together than the smallest body.
- In a release build, a step takes about 1.6 ms for each 1000 points.
  Several cloths can step at the same time with `std.tasks.par_for_chunks_mut`, as `demos/cloth` does.

Keys and mouse buttons. A game names its own actions and never asks for a key in its rules:

```blood
@derive(Copy, Eq)
pub enum Action { Left, Right, Jump }

pub fn default_keys() -> engine_core.Bindings<Action> {
    engine_core.Bindings { all: [
        engine_core.Binding { action: Action.Left, button: engine_core.Button.A }
        engine_core.Binding { action: Action.Right, button: engine_core.Button.D }
        engine_core.Binding { action: Action.Jump, button: engine_core.Button.SPACE }
        engine_core.Binding { action: Action.Jump, button: engine_core.Button.MOUSE_RIGHT }
    ].to_vec() }
}

pub fn steer(mut p: engine_physics.Physics, hero: engine_ecs.Entity, keys: engine_core.Bindings<Action>, input: engine_core.Controls) fails { engine_physics.PhysicsError } {
    let .Some(speed) = p.speed(hero) else { return }
    speed.velocity.x = 4.0 * keys.axis(input, .Left, .Right)
    if keys.pressed(input, .Jump) { speed.velocity.y = 5.0 }
    p.set_speed(hero, speed)?
}
```

- The loop is `for _ in 0..frame.steps { game.input.begin_step(); ..step(game.input, ..) }`. Without `begin_step`
  no button is ever seen.
- `pressed` and `released` are true in one step, `held` for as long as the button is down.
- Mouse motion, `game.input.moved`, is per frame: read it once, before the steps, and turn the camera with
  `World.face`, which does not wait for the next step. `Input.lock_mouse(true)` hides the cursor. See `look` in
  `demos/marbles/src/player.blood`.
- Escape quits by itself. Set `game.input.escape_quits = false` while it has to do something else.
- `keys.rebind(action, button)` changes a button and refuses one that is taken.
- In tests, `engine_core.Controls.after([..events..])` is a step in which these just happened, and the layer
  `engine_core.Input.Script(frames)` plays events to a whole loop.

Aim a light or a camera. Both look along their own -Z:

```blood
pub fn add_sun(mut w: engine_ecs.World, to_sun: math.Vec3) fails { engine_ecs.EcsError } {
    let back = math.Vec3.new(0.0, 0.0, 1.0)
    let sun = w.spawn(engine_ecs.Transform { rotation: math.Quat.from_rotation_arc(back, to_sun.normalize_or_zero()) })?
    w.set_light(sun, engine_ecs.Light { color: math.Vec3.new(3.0, 2.7, 2.2), shadow_distance: engine_ecs.Distance(30.0) })?
}

pub fn add_camera(mut w: engine_ecs.World, place: math.Vec3, yaw: f32, pitch: f32) fails { engine_ecs.EcsError } {
    let turn = math.Quat.from_rotation_y(yaw).mul(math.Quat.from_rotation_x(pitch))
    let camera = w.spawn(engine_ecs.Transform { translation: place, rotation: turn })?
    w.set_camera(camera, engine_ecs.Camera { exposure: engine_ecs.Exposure(0.7), occlusion: engine_ecs.Reach(0.4), bloom: engine_ecs.Share(0.03), mirror: engine_ecs.Reach(8.0) })?
}
```

A surface with textures. Colour pictures are `.Color`. Normal maps (+Y up, as in glTF) and roughness in green with
metal in blue are `.Data`:

```blood
pub fn add_stone(mut stage: engine_render.Stage, folder: str) -> engine_ecs.MaterialHandle needs { engine_render.Renderer, std.sys.Fs } fails { engine_render.RenderError, std.sys.IoError } {
    let albedo = stage.assets.load_texture("$folder/stone.png", .Color)?
    let normal = stage.assets.load_texture("$folder/stone_normal.png", .Data)?
    stage.assets.add_material(engine_render.Material { shader: stage.surface, albedo, normal, roughness: engine_render.Unit(0.6) })
}
```

What is under a point, on the layers of `mask`:

```blood
pub fn ground_below(p: engine_physics.Physics, place: math.Vec3, mask: u32) -> Option<f32> {
    let .Some(hit) = p.raycast(math.Ray { origin: place, dir: math.Vec3.new(0.0, -1.0, 0.0) }, 100.0, mask) else { return .None }
    .Some(hit.place.y)
}
```

Ray casts and overlaps see things where the last `step` left them, so they find nothing before the first one.

Particles come from an entity with `w.set_particles(e, engine_ecs.Particles { .. })`. They stream, or all leave
once with `burst: .Some(now_ns)`, as `engine_render.Splashes` does. They only move if
`stage.draw` gets a clock that runs: `steps * step_ns`, plus `alpha` of a step. The `0` in `demos/starter` stands
still.

A shader of your own: `stage.assets.load_shader(vert, frag)`, with `surface.vert` and a fragment shader that
includes `surface.glsl` for the lights and shadows. `demos/marbles/shaders/glass.frag` is an example.
`frame.time` is in seconds, for what moves by itself. A vertex shader that moves things does not move their
shadows, which are drawn with `surface.vert`: `demos/temple/shaders/sway.vert` keeps the movement small. Shaders
may `#define SUN_STEPS` (shafts of light in fog, 4) and `OPEN_RAYS` (contact shadows, 32) before the include.

## Blood, where it differs from what you expect

- `let` can be changed. There is no `let mut`. Borrowing is `f(x)`, changing `f(mut x)` and giving away
  `f(move x)`, written at the call as well.
- `?` passes a failure on, `??` gives a default, and a function lists what it `fails` with and what it `needs`.
  Tests leave out `fails`.
- Literals take their type from where they go. Elsewhere write `0u32` or `1.0f32`.
- Types with limits are made by name: `engine_ecs.Share(0.5)`, `engine_physics.Mass(2.0)`. A constant outside the
  limits does not compile.
- `.Some(..)` and `.None` need a known type: `let x: Option<u32> = .None`.
- A `priv fn T.method` can only be called in its own file. A plain `priv fn` can be called in the whole package.
- A parameter cannot be shadowed by a local of the same name, and `move` cannot be a name.
- You cannot change a container while holding a view into it. Take the index or a copy first.
- A closure can be passed straight to a function but not kept in a `let`.
- GPU things are `linear`: each must end in its `destroy`, usually in a `defer` right after it is made.

## Testing

- Tests need no window or GPU. They `provide` a headless renderer, files in memory and a clock they control:

  ```blood
  test "a scene draws and frees everything" {
      let screen = engine_render.Size { width: 64, height: 48 }
      provide { std.sys.MemFs, engine_render.Renderer.Headless(screen, std.u64.MAX) } {
          std.sys.Fs.make_dir_all("s")?
          for name in engine_render.SHADER_FILES { std.sys.Fs.write("s/$name", b"glsl")? }
          let dark = engine_render.Sky { zenith: math.Vec3.ZERO, horizon: math.Vec3.ZERO, ground: math.Vec3.ZERO }
          {
              let stage = engine_render.Stage.new(dark, "s")?
              defer engine_render.Stage.destroy(move stage)
              let w = engine_ecs.World.new(8)
              add_camera(mut w, math.Vec3.ZERO, 0.0, 0.0)?
              let _ = stage.draw(w, 0, 1.0)?
          }
          assert engine_render.HeadlessStats.stats().live == 0
      }
  }
  ```

- The second argument of `Headless` is which upload fails. Loop over it to show that nothing leaks.
- The headless renderer does not run GLSL or OpenGL. After touching a shader or `engine_platform`, run a demo with
  `--shot` as well.
- A test that takes `(seed: u64, mut t: std.Tape)` runs in a slow interpreter with a limit on steps. For long
  simulations, write a plain test that loops over seeds with `std.tape.fresh(seed)`.
- Break the code on purpose once, to see that the new test fails.

## Detailed models

- `stage.assets.load_model("x.glb", stage.surface)` loads a binary glTF file, and `model.spawn(mut w, place)` puts it
  into the world. `blood run viewer.main -- x.glb --shot /tmp/x.png` shows how the engine draws it.
- Bloodshot (https://github.com/anomalyco/bloodshot) is the separate Blood tool for making such models from code.
  Read `skills/bloodshot/SKILL.md` before you make one: it has the whole way from there into a game, with an example.
- Without another tool, `carve` in `demos/temple/src/carving.blood` makes a mesh from a function that says how far a
  point is from the surface. `statues.blood` beside it has figures made that way. Carving one takes up to a second.

## What is missing

There is no gamepad input, sound, text, skeletal animation or joints, models do not move by themselves, and
resting bodies never sleep. Say so, rather than calling something that is not there.

Reflections show only what is on the screen. Transparent surfaces are not sorted or blended.
