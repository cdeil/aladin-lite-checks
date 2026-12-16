// AIT (Hammer) clip coordinates use the unit disc. Mesh entries are
// (clip.x, clip.y, direction.x, direction.y, direction.z).
// For the alternative use the analytic Hammer inverse directly, without
// a longitude angle. With h = 1 - r² and k = x * sqrt(2 - r²), h and k
// are cos(latitude) times cos/sin of half the longitude.
function asVertex(analytic) {
  if (analytic) return "vec4(clip, 0.0, 1.0)";
  return "camera.rotation * vec4(ray, 0.0)";
}

const glCode = `
vec3 project(vec2 p) {
    float h = 1.0 - dot(p, p);
    if (h < 0.0) discard;
    float s = sqrt(1.0 + h);
    float k = p.x * s;
    float c = max(length(vec2(h,k)), 1.0e-12);
    return vec3(-2.0*h*k/c, p.y*s, (h*h-k*k)/c);
}

// HEALPix order zero, with the two face axes in HiPS image order.
// u,v are continuous face-local coordinates. See the workload in METHOD.md.
vec3 coords(vec3 d) {
    float turn = atan(d.x, d.z) * 0.6366197723675814;
    float t = turn < 0.0 ? turn + 4.0 : turn;
    float z = d.y;
    if (abs(z) > 2.0 / 3.0) {
        float s = length(d.xz) * sqrt(3.0 / (1.0 + abs(z)));
        vec2 a = s * vec2(fract(t),1.0 - fract(t));
        vec2 uv = z > 0.0 ? vec2(1.0) - a : a.yx;
        return vec3(uv, mod(floor(t),4.0) + (z > 0.0 ? 0.0 : 8.0));
    }
    vec2 line = vec2(t + 0.5) + 0.75 * vec2(-z, z);
    vec2 cell = floor(line);
    float face = cell.x < cell.y ? mod(cell.x,4.0) :
        (cell.x > cell.y ? 8.0 + mod(cell.y,4.0) : 4.0 + mod(cell.x,4.0));
    return vec3(1.0-fract(line.x), fract(line.y), face);
}`;

const wgCode = `
fn project(p: vec2f) -> vec3f {
    let h = 1.0 - dot(p,p);
    if (h < 0.0) { discard; }
    let s = sqrt(1.0 + h);
    let k = p.x * s;
    let c = max(length(vec2f(h,k)), 1.0e-12);
    return vec3f(-2.0*h*k/c, p.y*s, (h*h-k*k)/c);
}

fn coords(d: vec3f) -> vec3f {
    let turn = atan2(d.x, d.z) * 0.6366197723675814;
    let t = select(turn, turn+4.0, turn < 0.0);
    let z = d.y;
    if (abs(z) > 2.0 / 3.0) {
        let s = length(d.xz) * sqrt(3.0 / (1.0 + abs(z)));
        let a = s * vec2f(fract(t),1.0 - fract(t));
        let uv = select(a.yx, vec2f(1.0) - a, z > 0.0);
        return vec3f(uv, floor(t) % 4.0 + select(8.0, 0.0, z > 0.0));
    }
    let line = vec2f(t + 0.5) + 0.75 * vec2f(-z, z);
    let cell = floor(line);
    let eq = select(4.0 + cell.x % 4.0, 8.0 + cell.y % 4.0, cell.x > cell.y);
    let face = select(eq, cell.x % 4.0, cell.x < cell.y);
    return vec3f(1.0-fract(line.x), fract(line.y), face);
}`;

// For four co-registered, fully opaque texture arrays, source-over blending
// with layer opacities 1, 1/2, 1/3 and 1/4 yields the arithmetic mean.
// Round only at the end in this variant.
const glFusion = `
    vec3 address = coords(d);
    vec3 sum = textureLod(tiles, address, 0.0).rgb;
    sum += textureLod(secondFace, address, 0.0).rgb;
    sum += textureLod(thirdFace, address, 0.0).rgb;
    sum += textureLod(fourthFace, address, 0.0).rgb;
    color = vec4(sum * 0.25, 1.0);`;
const wgFusion = `
    let uvw = coords(d);
    let uv = uvw.xy;
    let face = i32(uvw.z);
    var sum = textureSampleLevel(tiles, faceSampler, uv, face, 0.0).rgb;
    sum += textureSampleLevel(secondFace, faceSampler, uv, face, 0.0).rgb;
    sum += textureSampleLevel(thirdFace, faceSampler, uv, face, 0.0).rgb;
    sum += textureSampleLevel(fourthFace, faceSampler, uv, face, 0.0).rgb;
    return vec4f(sum * 0.25, 1.0);`;

export function glsl(analytic, diagnostic, fused = false) {
  const header = `#version 300 es
precision highp float;
precision highp int;
layout(std140) uniform Camera { mat4 rotation; vec4 alpha; } camera;
`;
  const vertex =
    header +
    `
layout(location=0) in vec2 clip;
layout(location=1) in vec3 ray;
out vec3 interpolated;
void main() {
    gl_Position = vec4(clip,0.0,1.0);
    interpolated = (${asVertex(analytic)}).xyz;
}`;
  const direction = analytic
    ? "(camera.rotation * vec4(project(interpolated.xy),0.0)).xyz"
    : "normalize(interpolated)";
  const fragment =
    header +
    `
uniform highp sampler2DArray tiles;
${fused ? "uniform highp sampler2DArray secondFace, thirdFace, fourthFace;" : ""}
in vec3 interpolated;
out vec4 color;
${glCode}
void main() {
    vec3 d = ${direction};
    ${
      diagnostic
        ? "color = vec4(d,1.0);"
        : fused
          ? glFusion
          : `vec4 src = textureLod(tiles, coords(d), 0.0);
    color = vec4(src.rgb, camera.alpha.x * src.a);`
    }
}`;
  return { vertex, fragment };
}

export function wgsl(analytic, diagnostic, fused = false) {
  const direction = analytic
    ? "(camera.rotation * vec4f(project(in.interpolated.xy),0.0)).xyz"
    : "normalize(in.interpolated)";
  return `
struct Camera { rotation: mat4x4f, alpha: vec4f }
struct Out { @builtin(position) position: vec4f, @location(0) interpolated: vec3f }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var tiles: texture_2d_array<f32>;
@group(0) @binding(2) var faceSampler: sampler;
${
  fused
    ? `
@group(1) @binding(0) var secondFace: texture_2d_array<f32>;
@group(1) @binding(1) var thirdFace: texture_2d_array<f32>;
@group(1) @binding(2) var fourthFace: texture_2d_array<f32>;`
    : ""
}
@vertex fn vertex(@location(0) clip: vec2f, @location(1) ray: vec3f) -> Out {
    return Out(vec4f(clip,0.0,1.0), (${asVertex(analytic).replace("vec4(", "vec4f(")}).xyz);
}
${wgCode}
@fragment fn fragment(in: Out) -> @location(0) vec4f {
    let d = ${direction};
    ${
      diagnostic
        ? "return vec4f(d,1.0);"
        : fused
          ? wgFusion
          : `let uvw = coords(d);
    let src = textureSampleLevel(tiles, faceSampler, uvw.xy, i32(uvw.z), 0.0);
    return vec4f(src.rgb, camera.alpha.x * src.a);`
    }
}`;
}
