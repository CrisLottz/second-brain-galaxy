// GLSL for the three hand-made materials. Everything glows additively, so overlapping stars add up to
// brighter regions the way real star fields do, and the bloom pass spreads the brightest ones.

/** Notes as stars: size by importance, twinkle, a pulse for recent edits, hover and focus states. */
export const STAR_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aRecency;
  attribute float aState;   // 0 normal, 1 neighbor of the focused star, 2 focused
  attribute float aDim;     // 1 normal, lower for archived or outdated notes
  attribute vec3 aNormal;   // brain mode: the surface normal, to dim notes on the far side; zero elsewhere

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uScale;
  uniform float uFocus;     // 1 while a star is focused: the others fade
  uniform float uHalo;      // glow around each star: wide in the galaxy, tight in the brain

  varying vec3 vColor;
  varying float vAlpha;
  varying float vHalo;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.86 + 0.14 * sin(uTime * (0.7 + aPhase * 1.6) + aPhase * 40.0);
    float pulse = 1.0 + aRecency * 0.9 * (0.5 + 0.5 * sin(uTime * 2.4 + aPhase * 12.0));

    float size = aSize * pulse;
    float alpha = twinkle * aDim * (0.75 + aRecency * 0.5);
    if (dot(aNormal, aNormal) > 0.5) {
      float facing = dot(normalize(normalMatrix * aNormal), normalize(-mv.xyz));
      alpha *= mix(0.22, 1.0, smoothstep(-0.25, 0.25, facing));
    }
    if (aState > 1.5) { size *= 1.8; alpha = 1.5; }
    else if (aState > 0.5) { size *= 1.2; alpha = max(alpha, 1.0); }
    else if (uFocus > 0.5) { alpha *= 0.22; }

    vColor = aColor;
    vAlpha = alpha;
    vHalo = uHalo;
    // Perspective, but capped: zooming in separates stars instead of turning them into balloons.
    gl_PointSize = max(size * uScale * uPixelRatio * clamp(560.0 / -mv.z, 0.6, 5.0), 1.5);
    gl_Position = projectionMatrix * mv;
  }
`;

export const STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHalo;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 22.0);
    float halo = exp(-d * 4.0) * vHalo;
    vec3 color = mix(vColor, vec3(1.0), core * 0.7);
    gl_FragColor = vec4(color * (core + halo) * vAlpha, 1.0);
  }
`;

/** Decorative dust: tiny, dim, slowly shimmering points that give the arms their texture. */
export const DUST_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uFocus;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vColor = aColor;
    vAlpha = (0.55 + 0.45 * sin(uTime * 0.6 + aPhase * 30.0)) * (uFocus > 0.5 ? 0.35 : 1.0);
    gl_PointSize = clamp((0.7 + aPhase) * uPixelRatio * (300.0 / -mv.z), 0.8, 7.0 * uPixelRatio);
    gl_Position = projectionMatrix * mv;
  }
`;

export const DUST_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor * exp(-d * d * 5.0) * vAlpha * 0.45, 1.0);
  }
`;

/** Shared value noise + fBm, used by the haze and the sky. */
const NOISE = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i + vec3(0, 0, 0)), hash3(i + vec3(1, 0, 0)), f.x),
                   mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
                   mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise3(p);
      p *= 2.03;
      amplitude *= 0.5;
    }
    return value;
  }
`;

/** The milky glow of the disk: a bright core plus clouds that follow the spiral arms. */
export const HAZE_VERTEX = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const HAZE_FRAGMENT = /* glsl */ `
  ${NOISE}
  uniform float uRadius;
  uniform float uWinding;
  uniform float uArms;
  uniform float uTime;
  uniform vec3 uCoreColor;
  uniform vec3 uArmColor;
  varying vec2 vPos;

  void main() {
    // The plane is rotated into the disk, so its local y is the world -z.
    vec2 p = vec2(vPos.x, -vPos.y);
    float r = length(p) / uRadius;
    float phi = atan(p.y, p.x);
    float t = clamp((r - 0.1) / 0.9, 0.0, 1.0);
    float armPhase = uWinding * log(1.0 + 3.0 * t) / log(4.0);
    float sector = 6.2831853 / max(uArms, 1.0);
    float d = mod(phi - armPhase + sector * 0.5, sector) - sector * 0.5;
    float arms = uArms > 0.5 ? exp(-pow(d * r * 12.0, 2.0)) : 0.0;

    float clouds = fbm(vec3(p * 0.045, uTime * 0.015));
    float core = exp(-r * 11.0);
    float fade = smoothstep(1.2, 0.5, r);
    vec3 color = uCoreColor * core * 0.42
               + uArmColor * arms * fade * (0.015 + 0.09 * clouds * clouds) * smoothstep(0.03, 0.25, r)
               + uArmColor * fade * clouds * 0.012;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** Background sky: dark violet nebulae and faint distant stars, painted on the inside of a big sphere. */
export const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_FRAGMENT = /* glsl */ `
  ${NOISE}
  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    float n = fbm(dir * 2.6 + vec3(3.1, 0.0, 1.7));
    float n2 = fbm(dir * 5.0 - vec3(1.3, 4.0, 0.2));
    float clouds = smoothstep(0.45, 0.85, n) * 0.38 + smoothstep(0.58, 0.9, n2) * 0.16;
    vec3 base = vec3(0.006, 0.006, 0.014);
    vec3 nebula = mix(vec3(0.09, 0.055, 0.16), vec3(0.045, 0.06, 0.14), n2);
    vec3 color = base + nebula * clouds;

    // Distant stars: one candidate per cell of a fine grid on the sphere.
    vec3 scaled = dir * 420.0;
    vec3 cell = floor(scaled);
    float h = hash3(cell);
    if (h > 0.997) {
      float dist = length(scaled - (cell + 0.5));
      color += vec3(0.7, 0.76, 1.0) * exp(-dist * dist * 9.0) * (h - 0.997) * 160.0;
    }
    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Brain mode: the cortex, cerebellum and brainstem as a cloud of fine points. The far side fades out
 * (so the shell reads as a solid shape and the notes inside show through), the rim catches a little
 * light, and the sulci are darker than the crowns of the gyri.
 */
export const CORTEX_VERTEX = /* glsl */ `
  attribute vec3 aNormal;
  attribute float aShade;
  uniform float uPixelRatio;
  uniform float uFocus;
  varying float vAlpha;
  varying float vShade;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * aNormal);
    float facing = dot(n, normalize(-mv.xyz));
    float front = smoothstep(-0.12, 0.35, facing);
    float rim = pow(1.0 - abs(facing), 3.0);
    // A soft light from above and to the left of the camera gives the folds some volume.
    float light = 0.5 + 0.5 * max(dot(n, normalize(vec3(-0.35, 0.65, 0.7))), 0.0);
    vAlpha = ((0.04 + 0.96 * front) * (0.5 + 0.5 * aShade) * light + rim * 0.4 * front) * (uFocus > 0.5 ? 0.45 : 1.0);
    vShade = aShade;
    gl_PointSize = clamp(uPixelRatio * (0.9 + aShade) * (190.0 / -mv.z), 0.9 * uPixelRatio, 4.5 * uPixelRatio);
    gl_Position = projectionMatrix * mv;
  }
`;

export const CORTEX_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGain;
  varying float vAlpha;
  varying float vShade;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float a = exp(-d * d * 3.5);
    gl_FragColor = vec4(uColor * (0.3 + 0.7 * vShade) * a * vAlpha * uGain, 1.0);
  }
`;
