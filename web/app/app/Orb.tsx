"use client";

import { useEffect, useRef, type RefObject } from "react";
import { parseColor } from "@/lib/call";

// A smoky, slowly flowing sphere drawn with one small WebGL shader (domain-warped noise).
// Colours come from the card's --orb-a/b/c/d CSS variables, so the state colours and their
// transitions stay in globals.css. If WebGL fails, the canvas stays empty and the CSS orb
// underneath shows instead.

const VERTEX = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time;
uniform vec3 colorA; // dark base
uniform vec3 colorB; // mid tone
uniform vec3 colorC; // light bands
uniform vec3 colorD; // edge glints

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  mat2 turn = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 3; i++) {
    value += amplitude * noise(p);
    p = turn * p;
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  vec2 uv = gl_FragCoord.xy / size * 2.0 - 1.0;
  float r = length(uv);
  // Turned and stretched along a diagonal, so the clouds smear into long, soft bands.
  vec2 d = mat2(0.87, 0.5, -0.5, 0.87) * uv;
  vec2 p = vec2(d.x * 0.6, d.y * 1.25);
  vec2 q = vec2(fbm(p + vec2(0.0, time * 0.06)), fbm(p + vec2(5.2, 1.3) - time * 0.05));
  vec2 s = vec2(fbm(p + 1.6 * q + vec2(1.7, 9.2) + time * 0.08),
                fbm(p + 1.6 * q + vec2(8.3, 2.8) - time * 0.06));
  float f = fbm(p + 1.8 * s);

  vec3 color = mix(colorA, colorB, smoothstep(0.1, 0.45, f));
  color = mix(color, colorC, smoothstep(0.3, 0.7, f + 0.2 * q.y) * 0.9);
  color = mix(color, colorD, smoothstep(0.62, 0.85, s.x) * 0.45);
  // A matte sphere: darker towards the rim, with a thin coloured edge.
  color *= mix(1.0, 0.5, smoothstep(0.7, 1.0, r));
  color = mix(color, colorD * 0.9, smoothstep(0.88, 1.0, r) * smoothstep(0.4, 0.7, s.y) * 0.6);
  gl_FragColor = vec4(color, 1.0);
}
`;

const NAMES = ["colorA", "colorB", "colorC", "colorD"] as const;
const VARS = ["--orb-a", "--orb-b", "--orb-c", "--orb-d"];

/** `level` is the call volume (0..1): louder sound makes the clouds flow faster. */
export default function Orb({ level }: { level: RefObject<number> }) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current!;
    const card = box.closest<HTMLElement>(".voice-card");
    // A fresh canvas per mount: a context freed on cleanup can't be used again.
    const canvas = document.createElement("canvas");
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    } catch {
      gl = null;
    }
    if (!gl) return;
    const context = gl;

    function shader(type: number, source: string) {
      const s = context.createShader(type)!;
      context.shaderSource(s, source);
      context.compileShader(s);
      return context.getShaderParameter(s, context.COMPILE_STATUS) ? s : null;
    }
    const vertex = shader(context.VERTEX_SHADER, VERTEX);
    const fragment = shader(context.FRAGMENT_SHADER, FRAGMENT);
    const program = context.createProgram();
    if (!vertex || !fragment || !program) return;
    context.attachShader(program, vertex);
    context.attachShader(program, fragment);
    context.linkProgram(program);
    if (!context.getProgramParameter(program, context.LINK_STATUS)) return;
    context.useProgram(program);
    box.append(canvas);

    // One triangle that covers the whole canvas; the CSS circle clips it.
    context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer());
    context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW);
    const position = context.getAttribLocation(program, "position");
    context.enableVertexAttribArray(position);
    context.vertexAttribPointer(position, 2, context.FLOAT, false, 0, 0);
    const sizeAt = context.getUniformLocation(program, "size");
    const timeAt = context.getUniformLocation(program, "time");
    const colorAt = NAMES.map(name => context.getUniformLocation(program, name));
    const colors: [number, number, number][] = [[0.04, 0.12, 0.23], [0.12, 0.26, 0.45], [0.18, 0.44, 0.84], [0.17, 0.43, 0.45]];

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let time = Math.random() * 100; // a different pattern each call
    let last = performance.now();
    let frame = 0;

    function draw(now: number) {
      const width = Math.round(box.clientWidth * Math.min(devicePixelRatio, 2));
      if (canvas.width !== width) {
        canvas.width = width;
        canvas.height = width;
      }
      const style = getComputedStyle(box);
      VARS.forEach((name, i) => {
        colors[i] = parseColor(style.getPropertyValue(name)) ?? colors[i];
      });
      const state = card?.dataset.state;
      const still = motion.matches || state === "error" || state === "ended";
      if (!still) time += Math.min(now - last, 100) / 1000 * (1 + 4 * (level.current ?? 0));
      last = now;

      context.viewport(0, 0, canvas.width, canvas.height);
      context.uniform2f(sizeAt, canvas.width, canvas.height);
      context.uniform1f(timeAt, time);
      colors.forEach((color, i) => context.uniform3f(colorAt[i], color[0], color[1], color[2]));
      context.drawArrays(context.TRIANGLES, 0, 3);
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      canvas.remove();
      context.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [level]);

  return <div ref={boxRef} className="voice-orb-canvas" />;
}
