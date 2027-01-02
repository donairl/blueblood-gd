---
name: bloodshot
description: Make detailed 3D models in code with Bloodshot and put them into a Blueblood game. Use it when a game needs a prop, a building part, a statue or any shape better than cubes and spheres, when a `.glb` file has to be loaded with `Assets.load_model`, or when a model comes out black, too large, or refused.
---

# Models from Bloodshot for Blueblood

[Bloodshot](https://github.com/anomalyco/bloodshot) is a separate tool, also in Blood, that builds models and
renders films of them. Here it is the workshop: a model is written in code there, exported as a `.glb` file, and
loaded here with `Assets.load_model`. The game never needs Bloodshot itself.

For the engine, read `skills/blueblood/SKILL.md` too. In a game that has Blueblood as a submodule, the paths
below are inside that submodule's folder.

`examples/barrel.blood` beside this file is the complete source of that barrel, and
`demos/viewer/models/barrel.glb` is what came out. Start from it.

## Set it up once

Keep Bloodshot in a folder of its own, **outside** this workspace. It brings its own, newer Blood compiler in
`.toolchain/`, and the two must not mix: run `blood` here, and only `./scripts/bloodshot` there.

It is a large download, and on Linux it needs more than this engine does: wgpu-native 29, `glslc`, FFmpeg and some
headers. Ask before you install packages. `docs/setup.md` there, under "Linux", lists them.

```sh
git clone https://github.com/anomalyco/bloodshot ../bloodshot && cd ../bloodshot
export WGPU_HOME=~/.local/opt/wgpu-29    # where wgpu-linux-x86_64-release.zip was extracted
./scripts/bloodshot setup
```

`setup` says what is missing. This skill was tried with Bloodshot 0.1.0, commit `1109fe7`.

## Make a model

1. Copy `skills/bloodshot/examples/barrel.blood` to `src/examples/flagship/<name>.blood` in Bloodshot, and change
   its namespace to `bloodshot.<name>`.
2. Write the shape. Bloodshot has a skill of its own, `skills/bloodshot/SKILL.md` in its folder. Read
   `references/geometry.md` there for shapes and `references/materials.md` for surfaces, and look names up with
   `./scripts/bloodshot catalog "Mesh3D.lathe" --limit 3 --json`.
3. Build it, and look at it before you export it:

   ```sh
   ./scripts/bloodshot verify barrel    # builds it, and should say CLEAN
   ./target/barrel --still target/barrel.png --at f0 --size 960x540
   ```

4. Export it, without the floor:

   ```sh
   ./target/barrel --set floor=false --export-glb ../blueblood/demos/mygame/models/barrel.glb --at f0
   ```

It prints how many triangles and textures it wrote. The file holds **everything** that is shown in that frame, so
a studio floor or backdrop comes along unless the film can leave it out. The `floor` switch in the example does
that. Lights and the camera are not exported.

Build a model for a game like this:

- One unit is a metre, and up is +Y. Bloodshot's own films often use other units.
- Put the origin where the thing stands: the middle of its bottom.
- Use few materials. Each one is a draw call for every copy of the model, and as much again for each shadow.
- Keep triangles for the outline, and put grooves and grain into a normal map. The barrel has 2,088 triangles. A
  prop rarely needs more than 10,000. `mesh.decimated(..)` takes some away.
- Give textures UVs. A map that is projected from three sides (triplanar) has none, and comes out wrong.

What arrives in the game:

| Arrives | Does not |
|---|---|
| Triangles, normals, UVs, vertex colours | Hair, fur and clouds of spheres |
| Base colour, metallic, roughness, with their textures | Clear coat, glass, sheen, subsurface light |
| Normal maps | Their `normal_strength`, and ambient occlusion maps |
| One glowing colour for a whole material | Textures that glow: that surface stays dark |
| Surfaces that are seen from both sides, at twice the triangles | Transparency: it is drawn solid |
| One moment of a film | Movement and bones |

## A model that moves

An export has no bones, so a model that walks gets them afterwards. `examples/robot.blood` beside this file is the
robot of `demos/robot`, and shows one way:

- Build each piece where it is when the model stands at rest, and keep the pieces of one bone and one material in a
  mesh of their own.
- Name each of them after you draw it, with `stage.scene3d.set_instance_name("b$bone m$look")`. The name arrives in
  the file as the name of a node.
- Make the left side only, and put it in twice: `push_mesh` with `Transform3D {}.scaled(-1.0, 1.0, 1.0)` mirrors it
  and turns its triangles round.
- `demos/robot/models/make_robot.sh`, whose work is done in `make_assets/src/robot.blood`, reads
  that file, puts every point of a piece on the bone in its name, lets the waist bend by giving its points to the bones of their own height, and writes the bones and the clips.

A piece that is whole on one bone does not stretch, which suits a machine. Every point is moved on the CPU in each
picture, so count points and not only triangles: the robot has 48,000, and that costs 2 ms.

A shape from distances (`sdf_mesh`) gives armour its rounded plates, flat cuts and gaps, but in far too many
triangles. Weld it and bring it down with `welded(..).decimated(..)`, and raise `max_tris` in `SdfGrid3D` when it
says `sdf: mesh exceeds max_tris`. A gap must be wider than two cells of the grid, or it closes.

Do not keep a `.blood` file for Bloodshot inside a package of this workspace, such as `demos/<name>/models/`:
`blood` takes it for a part of that package and fails to build it.

## Show it

Look at any `.glb` file as the engine draws it, in a window or as a picture:

```sh
blood run viewer.main -- path/to/model.glb
SDL_VIDEODRIVER=offscreen blood run viewer.main -- path/to/model.glb --shot /tmp/model.png
```

Look at that picture, and compare it with the still from Bloodshot, before you call the model done. It stands on
its lowest point, and the camera always fits it, so check its size in the game.

In a game, load a model once and put it into the world as often as you like:

```blood
pub fn add_barrels(mut stage: engine_render.Stage, mut w: engine_ecs.World) -> engine_render.Model needs { engine_render.Renderer, std.sys.Fs } fails { engine_render.RenderError, engine_ecs.EcsError, std.sys.IoError } {
    let barrel = stage.assets.load_model("demos/viewer/models/barrel.glb", stage.surface)?
    for x in [-1.0f32, 0.0f32, 1.0f32] { let _ = barrel.spawn(mut w, engine_ecs.Transform { translation: math.Vec3.new(x, 0.0, 0.0) })? }
    barrel
}
```

`spawn` gives one entity for the whole model, with a child for each material. Move or despawn that one, and the
children follow.

To make it solid, give it a simple shape. `model.low` and `model.high` are the corners of the box around it. A
body's shape has its middle at the entity, and the model's origin is at its bottom, so let the model hang from the
body:

```blood
pub fn drop_model(mut w: engine_ecs.World, mut p: engine_physics.Physics, model: engine_render.Model, middle: math.Vec3, mass: engine_physics.Mass) -> engine_ecs.Entity fails { engine_ecs.EcsError, engine_physics.PhysicsError } {
    let half = model.high.sub(model.low).scale(0.5)
    let body = w.spawn(engine_ecs.Transform { translation: middle })?
    let look = model.spawn(mut w, engine_ecs.Transform { translation: model.low.add(half).neg() })?
    w.set_parent(look, .Some(body))?
    p.set_body(w, body, engine_physics.Body { shape: engine_physics.Shape.Box { x: side(half.x), y: side(half.y), z: side(half.z) }, mass })?
    body
}

priv fn side(x: f32) -> engine_physics.Length { engine_physics.Length.check(x) ?? engine_physics.Length(0.01) }
```

- A `World` has a fixed number of places, and a model takes one more than it has materials.
- A body ignores its entity's scale, so make the model the right size in Bloodshot.
- For something that stays put and that one walks through, such as an arch, use several boxes.

## When it goes wrong

| What you see | Why |
|---|---|
| `it needs KHR_..., which is not supported` | The file is compressed or uses something that changes its shape. Export it without that. Files from Bloodshot do not |
| `a texture has places of its own` | The texture uses a second UV map or a transform. Put it into the mesh's own UVs |
| `picture .. is not inside the file` | The `.glb` points to files beside it. Embed them |
| `there is nothing to draw in it` | That frame shows no meshes, or the file has no scene. Try another `--at` |
| Parts are missing from one side | Triangles go round the wrong way, and the engine does not draw backs. Turn them with `mesh_flip_winding`, or give a thin sheet a thickness with `m.solidified(..)` |
| A metal is almost black | It has only the sky to reflect. Raise its roughness or its colour, and see that the `Sky` is not dark |
| It is huge or tiny | The film was not in metres |
| `mesh .. uses unsupported groom ..` from Bloodshot | Hair and fur cannot be exported. Model it as cards or as a solid shape |

Files from Blender and other tools load as well, if they are glTF 2.0 in one `.glb` file. Only load files you
trust to be as large as they should be: a damaged file is refused, but a huge one is read whole.

## Licences

Bloodshot is under the MIT licence. Models you write yourself are yours. If you copy one of its example films, keep
its copyright notice.
