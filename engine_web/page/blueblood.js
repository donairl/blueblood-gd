// What `engine_web.Page` asks of a browser: WebGL2, WebAudio, and the keyboard, mouse and gamepads.
//
//     import { start } from "./blueblood.js";
//     await start({ canvas, wasm: "game.wasm", files: ["engine_render/shaders/pbr.frag", ..] });
//
// The game exports `game_start() -> u64`, which gives a number for its state or 0 if it failed, and
// `game_frame(u64) -> bool`, which is called for every picture until it returns false.
import { translate } from "./glsl.js";

const RATE = 48000;
const DEPTH_CLAMP = 0x864f;
const SPARE_UNIT = 15; // for changing textures without touching what shaders see
const OBJECT = 1;
const PARTICLES = 5;
const BLOCK_BYTES = [224, 96, 1312, 1040, 160, 160];
const RING_BYTES = 1 << 19;

// `KeyboardEvent.code` to the numbers of the USB keyboard table.
const KEYS = new Map();
for (let i = 0; i < 26; i++) KEYS.set("Key" + String.fromCharCode(65 + i), 4 + i);
for (let i = 0; i < 9; i++) KEYS.set("Digit" + (i + 1), 30 + i);
for (let i = 0; i < 12; i++) KEYS.set("F" + (i + 1), 58 + i);
for (let i = 0; i < 9; i++) KEYS.set("Numpad" + (i + 1), 89 + i);
for (const [code, name] of Object.entries({
    39: "Digit0", 40: "Enter", 41: "Escape", 42: "Backspace", 43: "Tab", 44: "Space", 45: "Minus", 46: "Equal",
    47: "BracketLeft", 48: "BracketRight", 49: "Backslash", 51: "Semicolon", 52: "Quote", 53: "Backquote",
    54: "Comma", 55: "Period", 56: "Slash", 57: "CapsLock", 73: "Insert", 74: "Home", 75: "PageUp", 76: "Delete",
    77: "End", 78: "PageDown", 79: "ArrowRight", 80: "ArrowLeft", 81: "ArrowDown", 82: "ArrowUp",
    84: "NumpadDivide", 85: "NumpadMultiply", 86: "NumpadSubtract", 87: "NumpadAdd", 88: "NumpadEnter",
    98: "Numpad0", 99: "NumpadDecimal", 100: "IntlBackslash", 224: "ControlLeft", 225: "ShiftLeft",
    226: "AltLeft", 227: "MetaLeft", 228: "ControlRight", 229: "ShiftRight", 230: "AltRight", 231: "MetaRight",
})) KEYS.set(name, Number(code));

// The "standard" gamepad's buttons by SDL's numbers. 6 and 7 are the triggers, which are axes.
const PAD_BUTTONS = [0, 1, 2, 3, 9, 10, -1, -1, 4, 6, 7, 8, 11, 12, 13, 14, 5];
const [DOWN, UP, MOVED, SCROLLED, TILTED, UNFOCUSED] = [1, 2, 3, 4, 5, 6];
const [TOUCHED, DRAGGED, LIFTED] = [8, 9, 10];
const EVENT_NUMBERS = 4;
const MOUSE_LEFT = 513;

/// What the player does, as events of `EVENT_NUMBERS`.
function listen(canvas, sound) {
    let events = [];
    const [cursor, pads] = [[0, 0], new Map()];
    let wanted = false; // whether the game wants the mouse
    const put = (kind, a = 0, b = 0, c = 0) => events.push([kind, a, b, c]);
    const share = (e) => {
        const r = canvas.getBoundingClientRect();
        return [(e.clientX - r.left) / Math.max(r.width, 1), (e.clientY - r.top) / Math.max(r.height, 1)];
    };
    const locked = () => document.pointerLockElement === canvas;
    const lock = () => {
        try {
            // Browsers refuse it until the player clicks. Older ones return no promise.
            canvas.requestPointerLock()?.catch?.(() => {});
        } catch {}
    };
    canvas.tabIndex = 0;
    canvas.style.outline = "none";

    const key = (kind) => (e) => {
        const code = KEYS.get(e.code);
        // Shortcuts stay the browser's, but every key that went down must come up.
        const own = code !== undefined && !e.metaKey && !/^F\d+$/.test(e.code);
        if (own) e.preventDefault();
        if (code !== undefined && !e.repeat) put(kind, code);
        sound.wake();
    };
    canvas.addEventListener("keydown", key(DOWN));
    canvas.addEventListener("keyup", key(UP));
    canvas.addEventListener("blur", () => put(UNFOCUSED));
    canvas.addEventListener("mousedown", (e) => {
        canvas.focus();
        if (wanted && !locked()) lock();
        put(DOWN, MOUSE_LEFT + e.button);
        sound.wake();
        e.preventDefault();
    });
    // The button may come up outside the canvas.
    window.addEventListener("mouseup", (e) => put(UP, MOUSE_LEFT + e.button));
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("mousemove", (e) => {
        if (!locked()) {
            [cursor[0], cursor[1]] = share(e);
            if (e.target !== canvas) return;
        }
        put(MOVED, e.movementX, e.movementY);
    });
    canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        put(SCROLLED, -e.deltaY / [100, 3, 1][e.deltaMode]);
    }, { passive: false });
    // Escape takes the mouse away without telling of the key.
    document.addEventListener("pointerlockchange", () => {
        if (locked() || !wanted) return;
        put(DOWN, KEYS.get("Escape"));
        put(UP, KEYS.get("Escape"));
    });

    // Fingers by the browser's names, which can be too long for a game: each gets the lowest free number. The first
    // to come down is also the left mouse button, so that a game for the mouse needs no more.
    const fingers = new Map();
    let pointer = null;
    canvas.style.touchAction = "none";
    const touch = (type, handle) => canvas.addEventListener(type, (e) => {
        // Or the browser makes mouse events of its own, later, and scrolls.
        if (e.cancelable) e.preventDefault();
        for (const t of e.changedTouches) handle(t);
        sound.wake();
    }, { passive: false });
    touch("touchstart", (t) => {
        canvas.focus({ preventScroll: true });
        let finger = 0;
        while ([...fingers.values()].some((f) => f.finger === finger)) finger++;
        const at = share(t);
        fingers.set(t.identifier, { finger, x: t.clientX, y: t.clientY });
        put(TOUCHED, finger, ...at);
        if (pointer !== null || fingers.size > 1) return;
        pointer = t.identifier;
        [cursor[0], cursor[1]] = at;
        put(DOWN, MOUSE_LEFT);
    });
    touch("touchmove", (t) => {
        const f = fingers.get(t.identifier);
        if (!f) return;
        const at = share(t);
        put(DRAGGED, f.finger, ...at);
        if (t.identifier === pointer) {
            [cursor[0], cursor[1]] = at;
            put(MOVED, t.clientX - f.x, t.clientY - f.y);
        }
        [f.x, f.y] = [t.clientX, t.clientY];
    });
    const lift = (t) => {
        const f = fingers.get(t.identifier);
        if (!f) return;
        fingers.delete(t.identifier);
        put(LIFTED, f.finger);
        if (t.identifier !== pointer) return;
        pointer = null;
        put(UP, MOUSE_LEFT);
    };
    touch("touchend", lift);
    touch("touchcancel", lift);

    const read_pads = () => {
        const there = new Set();
        for (const pad of navigator.getGamepads?.() ?? []) {
            if (!pad || pad.mapping !== "standard") continue;
            there.add(pad.index);
            const was = pads.get(pad.index) ?? { buttons: [], tilts: [0, 0, 0, 0, 0, 0] };
            pads.set(pad.index, was);
            PAD_BUTTONS.forEach((to, i) => {
                const now = pad.buttons[i]?.pressed ?? false;
                if (to >= 0 && now !== (was.buttons[i] ?? false)) put(now ? DOWN : UP, 1024 + to);
                was.buttons[i] = now;
            });
            const tilts = [...pad.axes.slice(0, 4), pad.buttons[6]?.value ?? 0, pad.buttons[7]?.value ?? 0];
            tilts.forEach((to, axis) => {
                if (to !== was.tilts[axis]) put(TILTED, axis, to);
                was.tilts[axis] = to;
            });
        }
        for (const index of pads.keys()) {
            if (there.has(index)) continue;
            // Whatever was held on it is let go.
            pads.delete(index);
            for (let axis = 0; axis < 6; axis++) put(TILTED, axis, 0);
            put(UNFOCUSED);
        }
    };
    return {
        cursor,
        take(out) {
            read_pads();
            const n = Math.min(events.length, Math.floor(out.length / EVENT_NUMBERS));
            for (let i = 0; i < n; i++) out.set(events[i], i * EVENT_NUMBERS);
            events = events.slice(n);
            return n;
        },
        lock_mouse(on) {
            wanted = on;
            if (on && !locked()) lock();
            if (!on && locked()) document.exitPointerLock();
        },
    };
}

/// Plays frames one after the other. Browsers want a key or a click first.
function speakers() {
    let context = null;
    let until = 0; // in seconds, on the context's clock, or on the page's while that stands still
    let heard = false;
    const now = () => {
        const running = context?.state === "running";
        if (running !== heard) {
            heard = running;
            until = 0;
        }
        return running ? context.currentTime : performance.now() / 1000;
    };
    return {
        wake() {
            if (typeof AudioContext === "undefined") return;
            context ??= new AudioContext({ sampleRate: RATE });
            if (context.state !== "running") context.resume().catch(() => {});
        },
        queued: () => Math.max(0, until - now()) * RATE,
        play(frames) {
            const count = frames.length / 2;
            if (count < 1) return;
            const at = Math.max(until, now());
            until = at + count / RATE;
            if (!heard) return;
            const buffer = context.createBuffer(2, count, RATE);
            for (const side of [0, 1]) {
                const to = buffer.getChannelData(side);
                for (let i = 0; i < count; i++) to[i] = frames[i * 2 + side];
            }
            const source = context.createBufferSource();
            source.buffer = buffer;
            source.connect(context.destination);
            source.start(at);
        },
    };
}

/// `engine_render.Renderer` in WebGL2. `options.depthClamp: false` goes without that extension, for tests.
function renderer(canvas, options) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("This browser cannot show WebGL2.");
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) {
        throw new Error("This graphics card cannot draw to pictures with more light than white.");
    }
    const clamps = options.depthClamp !== false && gl.getExtension("EXT_depth_clamp") !== null;
    gl.hint(gl.FRAGMENT_SHADER_DERIVATIVE_HINT, gl.NICEST);
    const samples = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0] ?? 0);
    const objects = new Map();
    let [last, log, framebuffer, error] = [0, "", null, 0];
    const keep = (object) => {
        objects.set(++last, object);
        return last;
    };
    const get = (id) => objects.get(id);
    const bind_framebuffer = (to) => gl.bindFramebuffer(gl.FRAMEBUFFER, (framebuffer = to));

    const blocks = BLOCK_BYTES.map((bytes, place) => {
        const buffer = gl.createBuffer();
        gl.bindBufferBase(gl.UNIFORM_BUFFER, place, buffer);
        gl.bufferData(gl.UNIFORM_BUFFER, bytes, gl.DYNAMIC_DRAW);
        return buffer;
    });
    // What changes for every draw goes to a new place each time, so that no draw waits for the one before it.
    const step = Math.max(gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT), 1);
    const ring = gl.createBuffer();
    let ring_at = RING_BYTES;
    const no_vertices = gl.createVertexArray();

    /// Gives `object` a name if the GPU had no objection to what it was made with.
    const checked = (object) => {
        error = gl.getError();
        if (error === 0) return keep(object);
        object.free();
        return 0;
    };
    const new_texture = (kind, levels, format, w, h, layers) => {
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + SPARE_UNIT);
        gl.bindTexture(kind, texture);
        if (layers) gl.texStorage3D(kind, levels, format, w, h, layers);
        else gl.texStorage2D(kind, levels, format, w, h);
        return texture;
    };
    const clamp_to_edge = (kind) => {
        gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    const textured = (kind, texture) => ({ kind, texture, free: () => gl.deleteTexture(texture) });
    const compile = (stage, label, text) => {
        const shader = gl.createShader(stage);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
        log = `${label}: ${gl.getShaderInfoLog(shader)}`;
        gl.deleteShader(shader);
        return null;
    };
    const resolve = (t) => {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.draw);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.smooth);
        gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    };
    const attach_level = (t, level) =>
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, level);
    const bind = (unit, id) => {
        const { kind, texture } = get(id);
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(kind, texture);
    };
    const three_corners = (shader, count = 3) => {
        gl.frontFace(gl.CCW);
        gl.useProgram(get(shader).program);
        gl.bindVertexArray(no_vertices);
        gl.drawArrays(gl.TRIANGLES, 0, count);
    };
    const mix_covered = () => {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    };

    return {
        gl,
        error() {
            const code = error || gl.getError();
            error = 0;
            return code;
        },
        log: () => log,
        create_mesh(vertices, indices) {
            const [array, points, corners] = [gl.createVertexArray(), gl.createBuffer(), gl.createBuffer()];
            gl.bindVertexArray(array);
            gl.bindBuffer(gl.ARRAY_BUFFER, points);
            gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, corners);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
            // Position, normal and colour, then UV.
            for (let i = 0; i < 4; i++) {
                gl.enableVertexAttribArray(i);
                gl.vertexAttribPointer(i, i < 3 ? 3 : 2, gl.FLOAT, false, 44, i * 12);
            }
            gl.bindVertexArray(null);
            const free = () => {
                gl.deleteVertexArray(array);
                gl.deleteBuffer(points);
                gl.deleteBuffer(corners);
            };
            return checked({ array, points, count: indices.length, free });
        },
        update_mesh(id, vertices) {
            gl.bindBuffer(gl.ARRAY_BUFFER, get(id).points);
            // All of it anew: pictures that are not done yet keep the old one.
            gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
        },
        create_shader(vert, frag) {
            const es = translate(vert, frag, !clamps);
            const v = compile(gl.VERTEX_SHADER, "vertex", es.vert);
            const f = v && compile(gl.FRAGMENT_SHADER, "fragment", es.frag);
            if (!f) {
                gl.deleteShader(v);
                return 0;
            }
            const program = gl.createProgram();
            gl.attachShader(program, v);
            gl.attachShader(program, f);
            gl.linkProgram(program);
            gl.deleteShader(v);
            gl.deleteShader(f);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                log = `link: ${gl.getProgramInfoLog(program)}`;
                gl.deleteProgram(program);
                return 0;
            }
            gl.useProgram(program);
            for (const [name, unit] of es.samplers) gl.uniform1i(gl.getUniformLocation(program, name), unit);
            for (const [name, place] of es.blocks) {
                const index = gl.getUniformBlockIndex(program, name);
                if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, index, place);
            }
            return keep({ program, free: () => gl.deleteProgram(program) });
        },
        create_texture(w, h, rgba, is_color) {
            const texture = new_texture(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), is_color ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            return checked(textured(gl.TEXTURE_2D, texture));
        },
        create_cube_map(side, levels, texels) {
            const texture = new_texture(gl.TEXTURE_CUBE_MAP, levels, gl.RGBA16F, side, side);
            let at = 0;
            for (let level = 0; level < levels; level++) {
                const n = side >> level;
                // RGB has no place among the formats WebGL2 can store here, so each gets a fourth number.
                for (let face = 0; face < 6; face++) {
                    const full = new Float32Array(n * n * 4).fill(1);
                    for (let i = 0; i < n * n; i++) full.set(texels.subarray(at + i * 3, at + i * 3 + 3), i * 4);
                    gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, level, 0, 0, n, n, gl.RGBA, gl.FLOAT, full);
                    at += n * n * 3;
                }
            }
            gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            return checked(textured(gl.TEXTURE_CUBE_MAP, texture));
        },
        create_target(w, h, levels) {
            const [draw, smooth, color, depth] = [gl.createFramebuffer(), gl.createFramebuffer(), gl.createRenderbuffer(), gl.createRenderbuffer()];
            const texture = new_texture(gl.TEXTURE_2D, levels, gl.RGBA16F, w, h);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            clamp_to_edge(gl.TEXTURE_2D);
            const t = {
                ...textured(gl.TEXTURE_2D, texture), draw, smooth, w, h, levels,
                free() {
                    for (const f of [draw, smooth]) gl.deleteFramebuffer(f);
                    for (const r of [color, depth]) gl.deleteRenderbuffer(r);
                    gl.deleteTexture(texture);
                },
            };
            const before = framebuffer;
            bind_framebuffer(draw);
            for (const [buffer, format, place] of [[color, gl.RGBA16F, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
                gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
                gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
            }
            const first = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
            bind_framebuffer(smooth);
            attach_level(t, 0);
            const second = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
            bind_framebuffer(before);
            return whole(t, [first, second]);
        },
        create_shadow_map(side, layers) {
            const kind = gl.TEXTURE_2D_ARRAY;
            const [buffer, texture] = [gl.createFramebuffer(), new_texture(kind, 1, gl.DEPTH_COMPONENT32F, side, side, layers)];
            gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            clamp_to_edge(kind);
            gl.texParameteri(kind, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
            gl.texParameteri(kind, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
            const before = framebuffer;
            bind_framebuffer(buffer);
            gl.drawBuffers([gl.NONE]);
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, texture, 0, 0);
            const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
            bind_framebuffer(before);
            const free = () => {
                gl.deleteFramebuffer(buffer);
                gl.deleteTexture(texture);
            };
            return whole({ kind, texture, buffer, side, free }, [status]);
        },
        destroy(id) {
            get(id)?.free();
            objects.delete(id);
        },
        begin_pass(id, r, g, b) {
            const t = id === 0 ? null : get(id);
            bind_framebuffer(t && t.draw);
            gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
            gl.enable(gl.DEPTH_TEST);
            gl.enable(gl.CULL_FACE);
            if (clamps) gl.disable(DEPTH_CLAMP);
            gl.clearColor(r, g, b, 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        },
        begin_shadow_pass(id, layer) {
            const m = get(id);
            bind_framebuffer(m.buffer);
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, m.texture, 0, layer);
            gl.viewport(0, 0, m.side, m.side);
            gl.enable(gl.DEPTH_TEST);
            gl.enable(gl.CULL_FACE);
            if (clamps) gl.enable(DEPTH_CLAMP);
            gl.clear(gl.DEPTH_BUFFER_BIT);
        },
        bind,
        write_block(place, bytes) {
            if (place !== OBJECT && place !== PARTICLES) {
                gl.bindBuffer(gl.UNIFORM_BUFFER, blocks[place]);
                gl.bufferSubData(gl.UNIFORM_BUFFER, 0, bytes);
                return;
            }
            gl.bindBuffer(gl.UNIFORM_BUFFER, ring);
            if (ring_at + bytes.length > RING_BYTES) {
                gl.bufferData(gl.UNIFORM_BUFFER, RING_BYTES, gl.DYNAMIC_DRAW);
                ring_at = 0;
            }
            gl.bufferSubData(gl.UNIFORM_BUFFER, ring_at, bytes);
            gl.bindBufferRange(gl.UNIFORM_BUFFER, place, ring, ring_at, bytes.length);
            ring_at += Math.ceil(bytes.length / step) * step;
        },
        draw_mesh(id, shader, mode, mirrored, share) {
            const mesh = get(id);
            if (mode === 1) {
                // See `draw_mixed` in engine_platform for why.
                gl.enable(gl.BLEND);
                gl.blendColor(0, 0, 0, share);
                gl.blendFuncSeparate(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA, gl.ZERO, gl.ONE);
                gl.depthMask(false);
            } else if (mode === 2) {
                gl.disable(gl.DEPTH_TEST);
                mix_covered();
            }
            gl.frontFace(mirrored ? gl.CW : gl.CCW);
            gl.useProgram(get(shader).program);
            gl.bindVertexArray(mesh.array);
            gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
            gl.bindVertexArray(null);
            if (mode === 0) return;
            gl.disable(gl.BLEND);
            gl.depthMask(true);
            gl.enable(gl.DEPTH_TEST);
        },
        draw_fullscreen(shader, source) {
            resolve(get(source));
            gl.disable(gl.DEPTH_TEST);
            bind(0, source);
            three_corners(shader);
            gl.enable(gl.DEPTH_TEST);
        },
        draw_background(shader) {
            // The far plane is as deep as a cleared pixel, which the usual test would refuse.
            gl.depthFunc(gl.LEQUAL);
            three_corners(shader);
            gl.depthFunc(gl.LESS);
        },
        draw_particles(shader, count) {
            mix_covered();
            gl.depthMask(false);
            three_corners(shader, count * 3);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
        },
        shrink(id, shader) {
            const t = get(id);
            resolve(t);
            gl.disable(gl.DEPTH_TEST);
            const before = framebuffer;
            bind_framebuffer(t.smooth);
            bind(0, id);
            // Each level is drawn while only the one before it can be read.
            for (let level = 1; level < t.levels; level++) {
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, level - 1);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, level - 1);
                attach_level(t, level);
                gl.viewport(0, 0, t.w >> level, t.h >> level);
                three_corners(shader);
            }
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, t.levels - 1);
            attach_level(t, 0);
            bind_framebuffer(before);
            gl.enable(gl.DEPTH_TEST);
        },
        read_pixels(out) {
            bind_framebuffer(null);
            gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
        },
    };

    /// As `checked`, and its framebuffers must be ready to draw to.
    function whole(object, states) {
        const bad = states.find((s) => s !== gl.FRAMEBUFFER_COMPLETE);
        if (bad === undefined) return checked(object);
        object.free();
        error = bad;
        return 0;
    }
}

async function fetch_all(files, base) {
    return Promise.all(files.map(async (path) => {
        const answer = await fetch(new URL(path, base));
        if (!answer.ok) throw new Error(`${path}: ${answer.status} ${answer.statusText}`);
        return { path: new TextEncoder().encode(path), bytes: new Uint8Array(await answer.arrayBuffer()) };
    }));
}

/// Loads a game and runs it in `canvas`. It is done once the game has started, and fails if it cannot.
///
/// - `files`: the paths, from `base`, of everything that the game reads.
/// - `scale`: how many pixels to draw for each of the page's, or the screen's own number.
/// - `say(text)`: shows what the game reports.
/// - `ended(error)`: the game is over; `error` is there if it broke.
export async function start({ canvas, wasm, files = [], base = document.baseURI, scale, say = () => {}, ended = () => {}, ...options }) {
    const fetched = await fetch_all(files, base);
    const [sound, draw] = [speakers(), renderer(canvas, options)];
    const input = listen(canvas, sound);
    const text = new TextDecoder();
    let memory;
    const u8 = (at, n) => new Uint8Array(memory.buffer, at >>> 0, n >>> 0);
    const u32 = (at, n) => new Uint32Array(memory.buffer, at >>> 0, n >>> 0);
    const f32 = (at, n) => new Float32Array(memory.buffer, at >>> 0, n >>> 0);
    const copy = (from, at, n) => {
        u8(at, n).set(from.subarray(0, n >>> 0));
        return from.length;
    };
    const fit = () => {
        const s = scale ?? window.devicePixelRatio ?? 1;
        const [w, h] = [canvas.clientWidth, canvas.clientHeight].map((n) => Math.max(1, Math.round(n * s)));
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
    };
    const env = {
        web_now: () => performance.now(),
        web_log: (at, n) => {
            const said = text.decode(u8(at, n));
            console.log(said);
            say(said);
        },
        web_file_count: () => fetched.length,
        web_file_path: (i, at, n) => copy(fetched[i].path, at, n),
        web_file_size: (i) => fetched[i].bytes.length,
        web_file_read: (i, at, n) => void copy(fetched[i].bytes, at, n),
        web_events: (at, n) => input.take(f32(at, n)),
        web_lock_mouse: (on) => input.lock_mouse(!!on),
        web_cursor: (x, y) => {
            f32(x, 1)[0] = input.cursor[0];
            f32(y, 1)[0] = input.cursor[1];
        },
        web_sound_queued: () => sound.queued(),
        web_sound_play: (at, n) => sound.play(f32(at, n)),
        web_width: () => canvas.width,
        web_height: () => canvas.height,
        web_gl_error: draw.error,
        web_shader_log: (at, n) => copy(new TextEncoder().encode(draw.log()), at, n),
        web_create_mesh: (v, vn, i, n) => draw.create_mesh(f32(v, vn), u32(i, n)),
        web_update_mesh: (id, v, n) => draw.update_mesh(id, f32(v, n)),
        web_create_shader: (v, vn, f, n) => draw.create_shader(text.decode(u8(v, vn)), text.decode(u8(f, n))),
        web_create_texture: (w, h, at, n, is_color) => draw.create_texture(w, h, u8(at, n), !!is_color),
        web_create_cube_map: (side, levels, at, n) => draw.create_cube_map(side, levels, f32(at, n)),
        web_create_target: draw.create_target,
        web_create_shadow_map: draw.create_shadow_map,
        web_destroy: draw.destroy,
        web_begin_pass: draw.begin_pass,
        web_begin_shadow_pass: draw.begin_shadow_pass,
        web_bind: draw.bind,
        web_write_block: (place, bytes, at) => draw.write_block(place, u8(at, bytes)),
        web_draw_mesh: (mesh, shader, mode, mirrored, share) => draw.draw_mesh(mesh, shader, mode, !!mirrored, share),
        web_draw_fullscreen: draw.draw_fullscreen,
        web_draw_background: draw.draw_background,
        web_draw_particles: draw.draw_particles,
        web_shrink: draw.shrink,
        web_read_pixels: (at, n) => draw.read_pixels(u8(at, n)),
    };
    const answer = await fetch(new URL(wasm, base));
    if (!answer.ok) throw new Error(`${wasm}: ${answer.status} ${answer.statusText}`);
    const { instance } = await WebAssembly.instantiate(await answer.arrayBuffer(), { env });
    const game = instance.exports;
    memory = game.memory;
    fit();
    game.__wasm_call_ctors?.();
    const state = game.game_start();
    fetched.length = 0;
    if (state === 0n) throw new Error("The game could not start.");
    canvas.focus({ preventScroll: true });

    let over = false;
    const end = (error) => {
        over = true;
        input.lock_mouse(false);
        ended(error);
    };
    canvas.addEventListener("webglcontextlost", () => end(new Error("The browser took the graphics card away. Reload the page.")));
    const frame = () => {
        if (over) return;
        try {
            fit();
            if (!game.game_frame(state)) return end();
        } catch (error) {
            // After a trap nothing in there can be relied on.
            return end(error);
        }
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
}
