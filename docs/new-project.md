# Start a game of your own

[`demos/starter`](../demos/starter/src/starter.blood) is the smallest program that uses the whole engine:
a window, a camera, the sun, and a ball on a floor that jumps when you press Space. Copy it and change it.

You need what the [readme](../README.md#requirements) lists. Check that `blood run starter.main` opens a
window before you go on.

## The quick way: inside this repository

Good for trying things. From the root of the repository:

```sh
cp -r demos/starter demos/mygame
mv demos/mygame/src/starter.blood demos/mygame/src/mygame.blood
sed -i 's/starter/mygame/' demos/mygame/package.blood demos/mygame/src/mygame.blood
blood run mygame.main
```

The workspace takes in everything under `demos`, so there is nothing to register.

## In a repository of its own

Your game and the engine share one workspace, with the engine as a Git submodule:

```sh
mkdir mygame && cd mygame && git init
git submodule add https://github.com/donairl/blueblood-gd.git blueblood
cp -r blueblood/demos/starter game
mv game/src/starter.blood game/src/game.blood
sed -i 's/starter/game/' game/package.blood game/src/game.blood
```

1. Create `workspace.blood` next to `game`. It has to name each package: a pattern like `engine_*` does not
   work.

   ```
   Workspace {
       members: [
           "game"
           "blueblood/engine_math", "blueblood/engine_ecs", "blueblood/engine_core"
           "blueblood/engine_physics", "blueblood/engine_render", "blueblood/engine_platform"
       ]
       toolchain: "0.0.29"
   }
   ```

2. In `game/src/game.blood`, tell the engine where its shaders are now. In `main`, change
   `run(engine_render.SHADERS)?` to:

   ```
   run("blueblood/engine_render/shaders")?
   ```

3. Fetch Blood's own packages once, then run:

   ```sh
   blood pkg lock
   blood run game.main
   ```

To get a newer engine later: `git submodule update --remote blueblood`, then `blood check`. The API still
changes, so expect to adjust your code.

## With an AI agent

[`skills/blueblood/SKILL.md`](../skills/blueblood/SKILL.md) teaches an agent the engine, with
examples that compile. Claude Code finds it by itself in this repository. In a repository of your own, copy it:

```sh
mkdir -p .claude/skills && cp -r blueblood/skills/* .claude/skills/
```

Other agents can be told to read that file. The one beside it, `skills/bloodshot`, is about making 3D models.

## Where things go

| To do this | Look at |
|---|---|
| Put something in the world | `Game.new`: `world.spawn`, then `set_mesh`, `set_lamp`, `set_particles` and so on |
| Read a key or a mouse button | An `Action` of your own, its button in `Game.new`, and `g.keys.pressed(input, ..)` or `held` in `Game.step` |
| Turn a camera with the mouse | `input.moved`, once per frame, and `Input.lock_mouse(true)`, as `demos/marbles/src/player.blood` does |
| Move something or add a rule | `Game.step`, between `world.begin_step()` and `physics.step(..)` |
| Make something fall and collide | `physics.set_body` with a `mass`; without one it stays where you put it |
| Know what touched what | `physics.events()`, after `physics.step(..)` |
| Find what is in front of something | `physics.raycast(..)` and `physics.overlap(..)` |
| Use pictures on a surface | `stage.assets.load_texture(..)`, then `albedo`, `normal` and `metal_rough` in a `Material` |
| Show a model from a `.glb` file | `stage.assets.load_model(..)`, then `model.spawn(..)`, as `demos/viewer` does |
| Change the sky, fog or bloom | The `Sky` given to `Stage.new`, `world.set_fog`, and `bloom` in `Camera` |
| Make smooth things reflect each other | `mirror` in `Camera`: how many metres away they look |
| Give a surface a shader of its own | `stage.assets.load_shader(..)`, as `demos/marbles` does for glass |

[`demos/gallery`](../demos/gallery/src/scene.blood) shows textures, lamps, fog and particles, and
[`demos/temple`](../demos/temple/src/scene.blood) a large scene that one can walk in.
[`demos/marbles`](../demos/marbles/src/scene.blood) shows triangle meshes, triggers, taking things away, a shader of its own and
a camera the player flies.

Change things in `Game.step`, not in the drawing loop. It always runs 60 times per second of game time, so
the game plays the same on slow and fast computers, and the engine smooths the motion between steps.

## What is missing

There is no gamepad input yet, and no sound or text. Models from files do not move by themselves. The engine
does not save changed buttons to a file: `bindings.all` has what to write there.

## If it does not start

| Message | What to do |
|---|---|
| `needs blood pkg lock` | Run `blood pkg lock` in the workspace's folder |
| `surface.vert: ...` not found | Run from the folder with `workspace.blood`, and check the path from step 2 |
| `member ... is not a directory` | A name in `workspace.blood` is wrong, or the submodule is empty: run `git submodule update --init` |
