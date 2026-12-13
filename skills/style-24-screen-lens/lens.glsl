#version 300 es
// 屏幕镜头着色器：把 flat 层当成一块实体屏幕去拍。
// 阶段顺序：行撕裂 → 透视 → 景深 → 调色板与色差 → 泛光 → LED 网格 → 曝光/暗角/闪烁/颗粒/淡出。
// 全部随机量来自整数哈希（像素坐标 + 帧号），不用实时随机，逐帧可复现。
precision highp float;

uniform sampler2D uTex;     // flat 层（屏幕内容）
uniform vec2  uRes;         // 输出分辨率（px）
uniform vec2  uTan;         // (tanHalfFov*aspect, tanHalfFov)
uniform vec3  uRot;         // 屏幕倾斜 (rx, ry, rz)，弧度
uniform vec3  uP0;          // 屏幕中心在世界里的位置
uniform vec2  uSize;        // 屏幕在世界里的宽高
uniform float uFocusD;      // 对焦距离（= 被跟踪目标的深度）
uniform float uAperture;    // 弥散圆系数（px / 单位深度差）
uniform float uMaxCoc;      // 弥散圆上限（px）
uniform float uAberr;       // 色差（uv 单位）
uniform float uBloom;       // 泛光强度
uniform vec2  uLedCells;    // LED 网格单元数（屏幕 uv 方向）
uniform float uLed;         // LED 网格强度 0..1
uniform float uTear;        // 行撕裂强度 0..1
uniform float uTearSeed;    // 撕裂种子
uniform float uExposure;    // 曝光（含切点跳变）
uniform float uVignette;    // 暗角
uniform float uFlicker;     // 闪烁
uniform float uGrain;       // 颗粒
uniform float uFade;        // 淡出 0..1
uniform float uFrame;       // 帧号（颗粒/闪烁种子）
uniform vec3  uPal[5];      // 调色板 5 个色标
uniform float uKeepRed;     // 保住纯红的强度 0..1

out vec4 o;

const float GOLD = 2.39996323;
const int TAPS = 36;
const int BLOOM_TAPS = 16;

uint hashu(uint x){ x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
float hash21(vec2 p){
  uvec2 q = uvec2(ivec2(floor(p)));
  return float(hashu(q.x ^ hashu(q.y + 0x9e3779b9U))) * (1.0 / 4294967296.0);
}
float hash31(vec3 p){
  uvec3 q = uvec3(ivec3(floor(p)));
  return float(hashu(q.x ^ hashu(q.y ^ hashu(q.z)))) * (1.0 / 4294967296.0);
}

// 先 Rx 再 Ry 再 Rz（= Rz·Ry·Rx）。JS 里的 project() 用同一组公式，两边必须一致。
vec3 rotApply(vec3 v, vec3 a){
  float cx = cos(a.x), sx = sin(a.x);
  float cy = cos(a.y), sy = sin(a.y);
  float cz = cos(a.z), sz = sin(a.z);
  v = vec3(v.x, cx * v.y - sx * v.z, sx * v.y + cx * v.z);
  v = vec3(cy * v.x + sy * v.z, v.y, -sy * v.x + cy * v.z);
  v = vec3(cz * v.x - sz * v.y, sz * v.x + cz * v.y, v.z);
  return v;
}

bool trace(vec3 ro, vec3 rd, vec3 n, vec3 ex, vec3 ey, vec3 p0, vec2 size, out vec2 uv, out float d){
  float den = dot(rd, n);
  if (abs(den) < 1e-5) return false;
  float t = dot(p0 - ro, n) / den;
  if (t <= 0.0) return false;
  vec3 p = ro + rd * t;
  vec2 q = vec2(dot(p - p0, ex), dot(p - p0, ey));
  uv = vec2(q.x / size.x + 0.5, 0.5 - q.y / size.y);
  d = t;
  return true;
}
bool inScreen(vec2 uv){ return uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0; }

vec3 palette(float l){
  float x = clamp(l, 0.0, 1.0) * 4.0;
  if (x < 1.0) return mix(uPal[0], uPal[1], x);
  if (x < 2.0) return mix(uPal[1], uPal[2], x - 1.0);
  if (x < 3.0) return mix(uPal[2], uPal[3], x - 2.0);
  return mix(uPal[3], uPal[4], x - 3.0);
}

void main(){
  vec2 fc  = gl_FragCoord.xy;
  vec2 ndc = (fc / uRes) * 2.0 - 1.0;

  // 1) 行撕裂：锁定帧与切点后两帧，整行横向滑移
  float band = floor(fc.y / 5.0);
  float hb   = hash21(vec2(band, uTearSeed));
  float on   = step(0.72, hash21(vec2(band + 17.0, uTearSeed)));
  ndc.x += (hb - 0.5) * 0.05 * uTear * on;

  // 2) 透视：屏幕是一块倾斜的平面，每个像素向它发射射线
  vec3 n  = rotApply(vec3(0.0, 0.0, -1.0), uRot);
  vec3 ex = rotApply(vec3(1.0, 0.0, 0.0), uRot);
  vec3 ey = rotApply(vec3(0.0, 1.0, 0.0), uRot);
  vec3 ro = vec3(0.0);

  vec2 uv0, uvX, uvY; float d0, dX, dY;
  bool ok0 = trace(ro, normalize(vec3(ndc * uTan, 1.0)), n, ex, ey, uP0, uSize, uv0, d0) && inScreen(uv0);
  vec2 e = 2.0 / uRes;
  bool okX = trace(ro, normalize(vec3((ndc + vec2(e.x, 0.0)) * uTan, 1.0)), n, ex, ey, uP0, uSize, uvX, dX);
  bool okY = trace(ro, normalize(vec3((ndc + vec2(0.0, e.y)) * uTan, 1.0)), n, ex, ey, uP0, uSize, uvY, dY);
  // 一个 LED 单元在输出里占多少像素：用两次差分求，不靠屏幕空间导数（分支后导数无定义）
  float cellPx = 1.0e6;
  if (okX && okY) {
    float gx = length((uvX - uv0) * uLedCells);
    float gy = length((uvY - uv0) * uLedCells);
    cellPx = 1.0 / max(max(gx, gy), 1.0e-6);
  }
  if (!ok0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }

  // 3) 景深：弥散圆来自与被跟踪目标的深度差；36 个黄金角采样，高光按散景加权
  float cocPx = clamp(abs(d0 - uFocusD) * uAperture, 0.0, uMaxCoc);
  float snap  = smoothstep(1.0, 2.0, cocPx / max(cellPx, 1.0));
  vec3 acc = vec3(0.0); float wsum = 0.0;
  for (int i = 0; i < TAPS; i++){
    float fi = float(i) + 0.5;
    float r  = sqrt(fi / float(TAPS));
    float a  = fi * GOLD;
    vec2 offPx = vec2(cos(a), sin(a)) * r * cocPx;
    vec2 sn    = (floor(offPx / max(cellPx, 1.0)) + 0.5) * max(cellPx, 1.0);
    offPx = mix(offPx, sn, snap);
    vec2 nb  = ndc + (offPx / uRes) * 2.0;
    vec3 rdb = normalize(vec3(nb * uTan, 1.0));
    vec2 uv; float d;
    if (!trace(ro, rdb, n, ex, ey, uP0, uSize, uv, d) || !inScreen(uv)) continue;
    vec3 c = texture(uTex, uv).rgb;
    float w = 1.0 + 2.0 * dot(c, vec3(0.3333));
    acc += c * w; wsum += w;
  }
  vec3 c = wsum > 0.0 ? acc / wsum : vec3(0.0);

  // 4) 色差：R/G/B 沿径向错位采样，锁定时错位加大
  vec2 dir = normalize(ndc + vec2(1e-5));
  vec2 sh  = dir * uAberr;
  vec3 ca  = vec3(texture(uTex, clamp(uv0 + sh, 0.0, 1.0)).r,
                  texture(uTex, clamp(uv0, 0.0, 1.0)).g,
                  texture(uTex, clamp(uv0 - sh, 0.0, 1.0)).b);
  c = mix(c, ca, 0.5);

  // 调色板：亮度映射到 5 个色标；纯红（锁定框）原样保留
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float keepRed = uKeepRed * smoothstep(0.45, 0.80, c.r - max(c.g, c.b));
  vec3 outc = mix(palette(l), c, keepRed);

  // 5) 泛光：一圈宽采样把亮字周围抬起来
  if (uBloom > 0.0){
    vec3 bl = vec3(0.0);
    for (int i = 0; i < BLOOM_TAPS; i++){
      float a  = (float(i) + 0.5) / float(BLOOM_TAPS) * 6.2831853;
      vec2 nb  = ndc + vec2(cos(a), sin(a)) * 0.085;
      vec3 rdb = normalize(vec3(nb * uTan, 1.0));
      vec2 uv; float d;
      if (!trace(ro, rdb, n, ex, ey, uP0, uSize, uv, d) || !inScreen(uv)) continue;
      vec3 s = texture(uTex, uv).rgb;
      bl += palette(dot(s, vec3(0.2126, 0.7152, 0.0722))) * smoothstep(0.35, 1.0, dot(s, vec3(0.3333)));
    }
    outc += bl / float(BLOOM_TAPS) * uBloom;
  }

  // 6) LED 网格：等面积 RGB 条纹（乘 3 保持平均亮度，不偏色）；失焦或单元太小时淡出
  if (uLed > 0.0){
    vec2 cp = fract(uv0 * uLedCells);
    vec3 mask = vec3(0.0);
    if (cp.x < 1.0 / 3.0) mask.r = 3.0; else if (cp.x < 2.0 / 3.0) mask.g = 3.0; else mask.b = 3.0;
    float fade = smoothstep(2.5, 5.0, cellPx) * (1.0 - smoothstep(0.5, 2.0, cocPx / max(cellPx, 1.0)));
    outc *= mix(vec3(1.0), mask, uLed * fade);
  }

  // 7) 曝光、暗角、闪烁、颗粒、淡出
  outc *= uExposure;
  vec2 vv = (fc / uRes) - 0.5;
  outc *= 1.0 - uVignette * dot(vv, vv) * 1.8;
  outc *= 1.0 + uFlicker * (hash21(vec2(uFrame, 7.0)) - 0.5);
  outc += (hash31(vec3(fc, uFrame)) - 0.5) * uGrain;
  outc *= uFade;
  o = vec4(clamp(outc, 0.0, 1.0), 1.0);
}
