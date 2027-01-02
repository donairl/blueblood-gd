# A game in the browser

`engine_web` is a second backend beside `engine_platform`: the same `Stage`, physics, input and sound, drawn with
WebGL2. A game for the desktop is not changed by it.

```sh
blood run web_build.main -- web_starter build/web --serve     # then open http://localhost:8000
```

`build/web` is all there is to put on a web server: a page, two scripts, `game.wasm` and the files that the game
reads. It takes Blood and `wasm-ld` (from LLVM's lld), nothing else. Name what else your game reads after the folder, by the
paths it uses, such as `demos/mygame/models`.

The two scripts are JavaScript because a browser gives WebGL, sound and input to nothing else: WebAssembly has to
ask for them through it. A game needs none of its own.

Where the engine is a submodule, the workspace also has to name `engine_audio`, `engine_web` and `web_build`.

## What differs from the desktop

Start from `demos/web_starter`. Three things are not as in `demos/starter`:

- **The browser calls the game.** A page that waits in a loop stands still, so there is no `main`. The game exports
  `game_start`, which makes its state and keeps it with `std.hot.try_box_new`, and `game_frame`, which draws one picture
  and returns false when it is over. `GameLoop.next` is the same, and is asked once in each `game_frame`.
- **Files are fetched before the game starts.** `engine_web.unpack_files` puts them into `std.sys.MemFs` in
  `game_start`. Load everything there: `game_frame` has no files.
- **The layers** are `engine_web.Page`, `WebClock`, `Web` (`Renderer` and `Input`) and `WebSpeakers`. They keep nothing
  themselves, so each call provides them anew.

Keep the rules of the game in a file of their own, and the same package can be tested with `blood test`, without a
browser.

To put the game into a page of yours, see `start` in `engine_web/page/blueblood.js`. Its `scale` sets how many pixels
are drawn for each of the page's: a phone may need fewer than its screen has.

## What a browser does not allow

- The mouse can only be locked after a click, and sound begins with the first key or click. The engine asks again by
  itself.
- Esc frees a locked mouse, and the game hears of it as a press of Esc.
- There is one thread, and nothing can be saved: `std.sys.Fs` is only in memory.
- A gamepad has to be one that the browser knows the layout of.
- `std.sys.Clock.wall` does not know the date.

## Fingers

The first finger is the left mouse button and the cursor too, so a game for the mouse can be tapped as it is. For
more, `input.touches` has every finger. Give each thing a part of the screen; places go from 0 to 1, from the top
left corner:

```
let left = math.Vec2.new(0.5, 1.0)
if g.time.input.touch_from(math.Vec2 {}, left) is .Some(t) { walk(t.stick(0.12, aspect)) }
if g.time.input.tapped(math.Vec2.new(0.5, 0.0), math.Vec2.new(1.0, 1.0)) { jump() }
```

`stick` is pushed all the way when the finger is 0.12 of the window's height from where it came down; `aspect` is the
window's width by its height. `tapped` is for `step`, like `pressed`. `moved` of a finger is how far it went in this
frame, to turn a camera with. Leave `MOUSE_LEFT` out of the bindings of such a game, or the finger that walks presses
it. All this works on a computer with a touch screen as well.

## Shaders

One set serves both backends. `engine_web/page/glsl.js` turns GLSL 4.50 into the GLSL ES 3.00 of WebGL2 as they are
loaded. Keep to what both have:

- ES does not turn an `int` into a `float` by itself: write `float(level)`.
- The stages of a shader find each other's values by name, not by `location`, so call them the same in both.
- There are no compute shaders, storage buffers or images.
- `gl_SampleMask` becomes all or nothing, and `dFdxFine` may be as coarse as `dFdx`.

Check yours without a browser, with glslang's `glslangValidator` installed:

```sh
node --test engine_web/page/
```

## Tried with

Chromium and Firefox on Linux with an RTX 2050, and Chromium drawing in software. Safari, Windows and phones have not
been tried. WebGL2 has to be able to draw to half-float pictures (`EXT_color_buffer_float` or
`EXT_color_buffer_half_float`); without that the page says so.
