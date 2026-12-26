// The Fall Line pilot as one signed distance field. build.py meshes it, then
// asks shade() what every texel of the surface looks like.
// Metres, Y up, facing -Z, right hand at +X, pelvis at the origin. The arms
// are 42 degrees and the legs 7 degrees out, half way between hanging down
// and spread for flight, which is where skinning distorts least.
#include <math.h>
#include <stdlib.h>
#include <string.h>
typedef struct { float x, y, z; } V;
#define PI 3.14159265f
static inline V v(float x, float y, float z) { V r = {x, y, z}; return r; }
static inline V add(V a, V b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V sub(V a, V b) { return v(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V mul(V a, float s) { return v(a.x * s, a.y * s, a.z * s); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float len(V a) { return sqrtf(dot(a, a)); }
static inline V norm(V a) { float l = len(a); return mul(a, 1 / (l > 1e-12f ? l : 1)); }
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
static inline float ss(float a, float b, float x) { x = clampf((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
static inline float smin(float a, float b, float k) { float h = fmaxf(k - fabsf(a - b), 0) / k; return fminf(a, b) - h * h * k * .25f; }
static inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// ---- noise
static float hash3(int x, int y, int z) {
  unsigned h = (unsigned)x * 374761393u + (unsigned)y * 668265263u + (unsigned)z * 2147483647u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return ((h ^ (h >> 16)) & 0xffffff) / 16777215.f;
}
static float noise(V p) {
  int i = (int)floorf(p.x), j = (int)floorf(p.y), k = (int)floorf(p.z);
  float x = p.x - i, y = p.y - j, z = p.z - k;
  x = x * x * x * (x * (x * 6 - 15) + 10); y = y * y * y * (y * (y * 6 - 15) + 10); z = z * z * z * (z * (z * 6 - 15) + 10);
#define H(a, b, c) hash3(i + a, j + b, k + c)
  return mixf(mixf(mixf(H(0, 0, 0), H(1, 0, 0), x), mixf(H(0, 1, 0), H(1, 1, 0), x), y),
              mixf(mixf(H(0, 0, 1), H(1, 0, 1), x), mixf(H(0, 1, 1), H(1, 1, 1), x), y), z) * 2 - 1;
}

// ---- shapes
static inline float ellipsoid(V p, V c, V r) {
  p = sub(p, c);
  float k0 = len(v(p.x / r.x, p.y / r.y, p.z / r.z));
  float k1 = len(v(p.x / (r.x * r.x), p.y / (r.y * r.y), p.z / (r.z * r.z)));
  return k1 > 1e-6f ? k0 * (k0 - 1) / k1 : -fminf(r.x, fminf(r.y, r.z));
}
static inline float cone(V p, V a, V b, float ra, float rb) {
  V ab = sub(b, a), ap = sub(p, a);
  float t = clampf(dot(ap, ab) / dot(ab, ab), 0, 1);
  return len(sub(ap, mul(ab, t))) - mixf(ra, rb, t);
}
static inline float box(V p, V h, float r) {
  V q = v(fabsf(p.x) - h.x + r, fabsf(p.y) - h.y + r, fabsf(p.z) - h.z + r);
  return len(v(fmaxf(q.x, 0), fmaxf(q.y, 0), fmaxf(q.z, 0))) + fminf(fmaxf(q.x, fmaxf(q.y, q.z)), 0) - r;
}
// Catmull-Rom through uneven knots: t, then four values.
typedef struct { float t, a, b, c, d; } K;
static K knot(const K *k, int n, float t) {
  t = clampf(t, k[0].t, k[n - 1].t);
  int i = 0;
  while (i < n - 2 && t > k[i + 1].t) i++;
  float h = k[i + 1].t - k[i].t, s = (t - k[i].t) / h, s2 = s * s, s3 = s2 * s;
  float h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  K r = {t};
  const float *p0 = &k[i].a, *p1 = &k[i + 1].a, *pm = i ? &k[i - 1].a : p0, *pp = i < n - 2 ? &k[i + 2].a : p1;
  float dm = i ? k[i + 1].t - k[i - 1].t : h, dp = i < n - 2 ? k[i + 2].t - k[i].t : h;
  float *o = &r.a;
  for (int c = 0; c < 4; c++) o[c] = h00 * p0[c] + h10 * h * (p1[c] - pm[c]) / dm + h01 * p1[c] + h11 * h * (pp[c] - p0[c]) / dp;
  return r;
}
// An elliptical tube along t: half widths a (u) and b (w), centre c, d.
static float loft(const K *k, int n, float u, float w, float t) {
  K s = knot(k, n, t);
  float e = t - s.t, c = fminf(s.a, s.b), x = u - s.c, y = w - s.d;
  float k0 = sqrtf(x * x / (s.a * s.a) + y * y / (s.b * s.b) + e * e / (c * c));
  float a2 = s.a * s.a, b2 = s.b * s.b, c2 = c * c;
  float k1 = sqrtf(x * x / (a2 * a2) + y * y / (b2 * b2) + e * e / (c2 * c2));
  return k1 > 1e-6f ? k0 * (k0 - 1) / k1 : -c;
}

// ---- skeleton in the bind pose (right side)
#define SA .66913f
#define CA .74314f
#define SL .12187f
#define CL .99255f
static const V SH = {.176f, .446f, 0}, HIP = {.088f, -.026f, 0}, HEAD = {0, .581f, -.013f};
static const float ELBOW = .302f, WRIST = .569f, KNEE = .42f, ANKLE = .826f;
typedef struct { float u, w, t; } L; // outward, back, along
static inline L arm(V p) { p = sub(p, SH); L l = {p.x * CA + p.y * SA, p.z, p.x * SA - p.y * CA}; return l; }
static inline L leg(V p) { p = sub(p, HIP); L l = {p.x * CL + p.y * SL, p.z, p.x * SL - p.y * CL}; return l; }

static const K TORSO[] = {
  {-.115f, .116f, .080f, 0, .006f}, {-.060f, .141f, .099f, 0, .010f}, {-.005f, .147f, .102f, 0, .008f}, {.060f, .139f, .095f, 0, .004f},
  {.130f, .132f, .088f, 0, .000f},  {.210f, .140f, .094f, 0, .000f},  {.300f, .155f, .104f, 0, .002f},  {.375f, .160f, .105f, 0, .006f},
  {.430f, .146f, .094f, 0, .010f},  {.475f, .098f, .074f, 0, .010f},  {.515f, .062f, .062f, 0, .006f},  {.570f, .054f, .058f, 0, -.004f},
  {.625f, .054f, .058f, 0, -.010f}};
static const K LEG[] = {
  {-.03f, .080f, .092f, 0, .006f},    {.08f, .079f, .090f, 0, .002f},  {.18f, .073f, .081f, 0, -.002f}, {.30f, .062f, .068f, 0, -.004f},
  {.385f, .054f, .060f, 0, -.006f},   {.42f, .052f, .059f, 0, -.007f}, {.47f, .051f, .057f, 0, .002f},  {.55f, .051f, .059f, 0, .012f},
  {.63f, .047f, .053f, 0, .011f},     {.72f, .039f, .043f, 0, .006f},  {.80f, .036f, .041f, 0, .002f},  {.86f, .037f, .042f, 0, .000f}};
static const K ARM[] = {
  {-.03f, .046f, .053f, 0, .002f}, {.04f, .048f, .052f, .000f, .001f}, {.12f, .046f, .050f, 0, -.002f}, {.21f, .041f, .044f, 0, 0},
  {.285f, .037f, .040f, 0, .002f}, {.32f, .038f, .040f, 0, .001f},     {.375f, .039f, .040f, 0, 0},     {.45f, .034f, .034f, 0, 0},
  {.53f, .028f, .027f, 0, 0},      {.59f, .026f, .027f, 0, 0}};
#define N(a) (int)(sizeof(a) / sizeof(*a))

static float torsoOnly(V p) {
  float d = loft(TORSO, N(TORSO), p.x, p.z, p.y);
  d = smin(d, cone(p, v(.030f, .520f, .014f), v(.150f, .462f, .010f), .040f, .040f), .06f); // trapezius
  d = smin(d, ellipsoid(p, v(.074f, .378f, -.060f), v(.078f, .052f, .042f)), .05f);        // chest
  d = smin(d, ellipsoid(p, v(.112f, .290f, .034f), v(.046f, .115f, .060f)), .05f);         // back
  d = smin(d, ellipsoid(p, v(.068f, -.070f, .052f), v(.074f, .082f, .062f)), .045f);       // seat
  return d;
}
static float legOnly(V p) { L l = leg(p); return loft(LEG, N(LEG), l.u, l.w, l.t); }
static float armOnly(V p) {
  L l = arm(p);
  float d = loft(ARM, N(ARM), l.u, l.w, l.t);
  return smin(d, ellipsoid(p, add(SH, v(.003f, -.002f, .002f)), v(.050f, .055f, .054f)), .04f);
}

// ---- the suit
typedef struct { float d; int m; float h; } S; // distance, material, height for cavity tint
enum { SUIT, WEB, METAL, PACK, GLOVE, BOOT, SOLE, GRAB, NECK, SHELL, VENT };

// Cloth folds: ridges that wander, split and die out.
static float folds(V p, float fx, float fy, float warp, float seed) {
  V q = v(p.x * fx, p.y * fy, p.z * fx);
  float n = noise(v(q.x * .42f + seed, q.y * .30f, q.z * .42f - seed)) + .5f * noise(v(q.x * .9f - seed, q.y * .7f, q.z * .9f + seed));
  float s = .5f + .5f * sinf((q.y + warp * 1.7f * n) * PI);
  float keep = ss(-.35f, .45f, noise(v(q.x * .55f + seed * 3, q.y * .38f, q.z * .55f + 9)));
  return powf(s, 1.7f) * keep;
}
static float suitDetail(V p, V m, float dt, float da, float dl) {
  // m is mirrored to the right side; folds use the real side so that left and
  // right are not twins.
  float h = 0;
  float side = p.x < 0 ? 17.3f : 0;
  if (da < dt && da < dl) {
    L l = arm(m);
    V q = v(l.u, l.t, l.w);
    float bend = expf(-powf((l.t - ELBOW) / .055f, 2)), top = expf(-powf((l.t - .02f) / .055f, 2)), cuff = ss(.44f, .53f, l.t);
    h += .0034f * bend * folds(q, 16, 46, 1.3f, 3 + side) + .0036f * top * folds(q, 13, 30, 1.6f, 5 + side) + .0022f * cuff * folds(q, 18, 60, 1.1f, 7 + side);
    h += .0010f * folds(q, 11, 20, 2.2f, 11 + side);
    // Stretch ribs over the point of the elbow (the back of the arm).
    float pad = ss(.012f, .024f, l.w) * ss(.066f, .056f, fabsf(l.t - ELBOW));
    h = mixf(h, .0011f * (.5f + .5f * cosf(l.t * 2 * PI / .0105f)), pad);
    // Seams: shoulder, sleeve sides.
    h -= .0016f * expf(-powf((l.t - .052f - .02f * sinf(atan2f(l.w, l.u) * 2)) / .0016f, 2));
    h -= .0013f * expf(-powf((fabsf(l.w) - .0185f - .010f * ss(.1f, .5f, l.t)) / .0014f, 2)) * (l.u > 0) * ss(.05f, .08f, l.t);
  } else if (dl < dt) {
    L l = leg(m);
    V q = v(l.u, l.t, l.w);
    float knee = expf(-powf((l.t - KNEE) / .065f, 2)) * ss(-.02f, .03f, l.w), top = expf(-powf((l.t - .05f) / .07f, 2)), shin = ss(.68f, .80f, l.t);
    h += .0044f * knee * folds(q, 12, 36, 1.2f, 23 + side) + .0038f * top * folds(v(q.x, q.y - q.x * .8f, q.z), 9, 24, 1.8f, 29 + side) + .0040f * shin * folds(q, 12, 42, 1.4f, 31 + side);
    h += .0012f * folds(q, 8, 13, 2.4f, 37 + side);
    float pad = ss(-.012f, -.026f, l.w) * ss(.100f, .088f, fabsf(l.t - KNEE + .005f)) * ss(.047f, .040f, fabsf(l.u));
    h = mixf(h, .0012f + .0013f * (.5f + .5f * cosf(l.t * 2 * PI / .0135f)), pad);
    float edge = fmaxf(fabsf(l.t - KNEE + .005f) - .094f, (fabsf(l.u) - .043f));
    if (l.w < -.012f) h -= .0016f * expf(-powf(edge / .0015f, 2));
    h -= .0013f * expf(-powf((fabsf(l.w) - .024f) / .0014f, 2)) * (l.u > 0) * ss(.06f, .1f, l.t);
  } else {
    float waist = expf(-powf((p.y - .115f) / .06f, 2)), low = expf(-powf((p.y + .05f) / .05f, 2)), pit = ss(.10f, .15f, m.x) * ss(.24f, .38f, p.y);
    V q = v(p.x, p.y - .35f * m.x, p.z);
    h += .0030f * waist * folds(q, 9, 30, 1.7f, 41) + .0036f * low * folds(v(p.x, p.y + 1.1f * m.x, p.z), 9, 26, 1.6f, 43) + .0036f * pit * folds(v(p.x, p.y - m.x, p.z), 10, 26, 1.5f, 47);
    h += .0011f * folds(q, 7, 11, 2.5f, 53);
    // Front zip under a flap, side seams, and the yoke.
    if (p.z < 0) {
      float zip = fabsf(p.x + .004f);
      h += .0016f * ss(.0105f, .0085f, zip) - .0014f * ss(.0042f, .0030f, zip) + .0009f * ss(.0030f, .0022f, zip) * (sinf(p.y * 2 * PI / .0042f) > 0);
      h -= .0013f * expf(-powf((p.y - .405f + .55f * (m.x - .05f)) / .0014f, 2)) * ss(.012f, .02f, m.x);
    }
    h -= .0014f * expf(-powf((p.z - .012f) / .0015f, 2)) * ss(.07f, .1f, m.x);
    // Collar binding.
    h += .0022f * ss(.004f, .0025f, fabsf(p.y - .548f));
  }
  // Ripstop: a 5 mm grid you only notice in raking light.
  float g = fmaxf(ss(.0007f, .0003f, fabsf(remainderf(p.y, .0052f))), ss(.0007f, .0003f, fabsf(remainderf(p.x + p.z, .0052f))));
  return h + .00014f * g;
}
static S suit(V p, int fine) {
  V m = v(fabsf(p.x), p.y, p.z);
  float dt = torsoOnly(m), da = armOnly(m), dl = legOnly(m);
  float d = smin(smin(dt, dl, .035f), da, .030f);
  S s = {d, p.y > .548f && dt < da ? NECK : SUIT, 0};
  if (fine && d < .012f) { s.h = suitDetail(p, m, dt, da, dl); s.d -= s.h; }
  return s;
}

// ---- hands and feet, in limb coordinates
static float hand(L l) {
  float t = l.t - WRIST, u = l.u, w = l.w;
  V p = v(u, w, t);
  float d = box(sub(p, v(.000f, .000f, .050f)), v(.0145f, .0405f, .044f), .0135f);
  d = smin(d, cone(p, v(0, 0, -.02f), v(0, 0, .02f), .0255f, .0235f), .025f);
  static const float base[4] = {-.0315f, -.0105f, .0105f, .0305f}, lens[4] = {.072f, .080f, .074f, .058f};
  for (int i = 0; i < 4; i++) {
    float fan = base[i] * 1.6f, r = i == 3 ? .0078f : .0086f;
    V a = v(.002f, base[i], .084f), dir;
    float bend = .20f + .05f * i, f = lens[i];
    dir = norm(v(-sinf(bend), fan, cosf(bend)));
    V b = add(a, mul(dir, f * .46f));
    bend += .38f; dir = norm(v(-sinf(bend), fan, cosf(bend)));
    V c = add(b, mul(dir, f * .32f));
    bend += .34f; dir = norm(v(-sinf(bend), fan, cosf(bend)));
    V e = add(c, mul(dir, f * .24f));
    float q = smin(cone(p, a, b, r + .0008f, r), smin(cone(p, b, c, r, r - .0004f), cone(p, c, e, r - .0004f, r - .0012f), .004f), .004f);
    d = smin(d, q, .006f);
  }
  float th = smin(cone(p, v(-.002f, -.030f, .022f), v(-.012f, -.056f, .052f), .0145f, .0105f), cone(p, v(-.012f, -.056f, .052f), v(-.021f, -.066f, .082f), .0105f, .0088f), .006f);
  return smin(d, th, .014f);
}
static const K FOOT[] = { // along z; half width, top above the sole, centre
  {-.196f, .046f, .030f, -.005f, 0}, {-.180f, .046f, .044f, -.005f, 0}, {-.155f, .046f, .054f, -.004f, 0}, {-.110f, .045f, .068f, -.001f, 0},
  {-.060f, .041f, .092f, .002f, 0},  {-.015f, .036f, .120f, .001f, 0},  {.030f, .035f, .118f, 0, 0},       {.054f, .035f, .100f, 0, 0},
  {.070f, .035f, .070f, 0, 0}};
static K last(float z) { // the foot's outline, rounded at toe and heel
  K k = knot(FOOT, N(FOOT), z);
  float a = clampf((-.145f - z) / .053f, 0, .9985f), b = clampf((z - .026f) / .044f, 0, .9985f);
  k.a *= powf(1 - powf(a, 2.3f), .47f) * powf(1 - powf(b, 2.4f), .47f);
  return k;
}
static float footUpper(float u, float z, float h) {
  K k = last(z);
  float e = fmaxf(fmaxf(z - .070f, -.198f - z), 0), b = k.b * .5f, y = h - b, x = (u - k.c) / k.a;
  return (powf(powf(fabsf(y / b), 2.5f) + powf(fabsf(x), 2.5f), .4f) - 1) * fminf(k.a, b) + e;
}
static float footSole(float u, float z, float h, int fine) {
  K k = last(z);
  float e = fmaxf(fmaxf(z - .070f, -.198f - z), 0), x = fabsf(u - k.c) - k.a;
  float out = (x > 0 ? hypotf(x, e) : fmaxf(e, fmaxf(x, -.02f))) - .0040f;
  float top = .021f + .008f * ss(-.03f, .05f, z) + .012f * ss(-.15f, -.20f, z), bottom = .007f * ss(-.13f, -.20f, z);
  if (fine) bottom += .0045f * ss(.25f, .5f, fabsf(sinf((z + .25f * fabsf(u)) * PI / .0145f))) * ss(.045f, .03f, fabsf(z + .055f));
  return smax(out, fmaxf(h - top, bottom - h), .006f);
}

// ---- harness and container
static float webX(float y) { return .094f + .010f * ss(.30f, .47f, y) - .010f * ss(.15f, .0f, y); }
static float band(float body, float across, float half, float lift) { return smax(body - lift, fabsf(across) - half, .0035f); }
static S harness(V p, V m, float body, int fine) {
  S s = {1, WEB, 0};
  float d = 1;
  // Main lift web: hip to shoulder, over the top and into the container.
  float over = p.z < .02f ? 1 : ss(.40f, .44f, p.y);
  if (p.y > -.045f && p.y < .53f && over > 0) {
    float w = band(body, m.x - webX(p.y), .0205f, .0058f);
    d = fminf(d, fmaxf(w, -.045f - p.y + .02f));
    if (p.z > .02f) d = fmaxf(d, (.42f - p.y) * .7f);
  }
  L l = leg(m);
  if (l.t > -.10f && l.t < .22f) {
    float c = l.t - .082f + .62f * l.u - .10f * l.w;
    d = fminf(d, band(legOnly(m), c * .85f, .0215f, .0066f));
  }
  // Hip lateral, running back under the container.
  if (m.x > webX(.02f)) d = fminf(d, band(body, p.y - .030f - .22f * (p.z + .02f), .0170f, .0050f));
  // Chest strap.
  if (p.z < 0 && m.x < .11f) d = fminf(d, band(body, p.y - .322f, .0115f, .0070f));
  s.d = d;
  if (fine) {
    // Weave, and a row of bar tacks where webbing crosses webbing.
    s.h = .00035f * sinf(p.y * 2 * PI / .0032f) * (fabsf(sinf((p.x + p.z) * 2 * PI / .0064f)) - .4f);
    s.d -= s.h;
  }
  // Hardware.
  float h = 1;
  float x = m.x - webX(p.y);
  if (p.z < 0 && fine) {
    float z = body - .0078f; // height above the webbing
    float ys[3] = {.402f, .4335f, .4555f}, rs[3] = {.0185f, .0125f, .0085f}, ts[3] = {.0034f, .0027f, .0022f};
    for (int i = 0; i < 3; i++) {
      float q = sqrtf(x * x + powf(p.y - ys[i], 2)) - rs[i];
      h = fminf(h, sqrtf(q * q + z * z) - ts[i]);
    }
    // Chest strap friction buckle.
    float bx = fabsf(m.x - .063f), by = fabsf(p.y - .322f);
    float frame = fmaxf(fmaxf(bx - .0125f, by - .0175f), -fmaxf(bx - .0075f, by - .0125f));
    h = fminf(h, smax(frame, fabsf(body - .0095f) - .0022f, .002f));
    h = fminf(h, sqrtf(bx * bx + powf(body - .0095f, 2)) - .0026f + (by > .013f ? 1 : 0));
  }
  if (fine && l.t > 0 && l.w < 0) { // leg strap buckle, on the front of the thigh
    float b = legOnly(m), c = fabsf((l.t - .082f + .62f * l.u - .10f * l.w) * .85f), a = fabsf(l.u - .012f);
    float frame = fmaxf(fmaxf(a - .0145f, c - .028f), -fmaxf(a - .0085f, c - .0222f));
    h = fminf(h, smax(frame, fabsf(b - .0088f) - .0024f, .002f));
  }
  if (h < s.d) { s.d = h; s.m = METAL; s.h = 0; }
  // Cutaway pillow on the right, reserve handle on the left.
  if (p.z < 0) {
    float g = smax(smax(fabsf(m.x - webX(p.y)) - .0165f, fabsf(p.y - .205f) - .042f, .008f), body - .0190f, .010f);
    g = smax(g, .0045f - body, .003f);
    if (g < s.d) { s.d = g; s.m = GRAB; s.h = 0; }
  }
  return s;
}
static const K TRAY[] = { // y; half width, half depth, centre z
  {-.010f, .094f, .030f, .104f, 0}, {.060f, .108f, .040f, .114f, 0}, {.150f, .119f, .044f, .122f, 0}, {.230f, .123f, .045f, .131f, 0},
  {.320f, .124f, .043f, .139f, 0},  {.400f, .118f, .038f, .137f, 0}, {.470f, .102f, .030f, .124f, 0}};
static float seg(float x, float y, float ax, float ay, float bx, float by) {
  float dx = bx - ax, dy = by - ay, t = clampf(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return hypotf(x - ax - t * dx, y - ay - t * dy);
}
static float flaps(V m) { // signed cut lines of the flaps, as a distance
  float a = m.x, y = m.y;
  float d = fabsf(y - .236f + .10f * a);                      // reserve tray above, main tray below
  d = fminf(d, seg(a, y, .046f, .48f, .060f, .372f));         // riser covers
  d = fminf(d, seg(a, y, .060f, .372f, .130f, .318f));
  d = fminf(d, seg(a, y, .056f, .226f, .073f, .052f));        // main side flaps
  d = fminf(d, seg(a, y, .073f, .052f, .110f, .030f));
  return d;
}
static S container(V p, V m, int fine) {
  K k = knot(TRAY, N(TRAY), p.y);
  float qx = m.x - k.a, qz = fabsf(p.z - k.c) - k.b, qy = fmaxf(p.y - .488f, -.018f - p.y);
  float r = .030f;
  V q = v(fmaxf(qx + r, 0), fmaxf(qy + r, 0), fmaxf(qz + r, 0));
  float d = len(q) + fminf(fmaxf(qx, fmaxf(qy, qz)) + r, 0) - r;
  float back = p.z - k.c;
  if (back > 0) {
    // Packed fabric swells between the flaps; the grooves are pulled tight.
    d -= .0050f * ss(.012f, .035f, flaps(m)) * ss(.0f, .02f, back);
    // Pin cover, held shut by a tuck tab.
    float pin = fmaxf(fabsf(p.y - .420f) - .046f, m.x - .030f - .12f * (.46f - p.y));
    d -= .0042f * ss(.0015f, -.0015f, pin);
    // Main flap: a long shield that tucks in at the bottom.
    float main = fmaxf(fmaxf(p.y - .205f, .060f - p.y), m.x - .050f - .07f * (.21f - p.y));
    d -= .0040f * ss(.0015f, -.0015f, main);
  }
  S s = {d, PACK, 0};
  if (fine) {
    s.h -= .0022f * ss(.0022f, .0004f, back > -.01f ? flaps(m) : 1);
    s.h += .0011f * ss(.0045f, .0032f, fabsf(qx + r * .29f - (qz + r * .29f)) + (qx < -r || qz < -r ? 1 : 0)); // corner piping
    s.h += .0011f * folds(v(p.x, p.y, p.z), 14, 14, 2.0f, 61) * ss(.01f, .03f, flaps(m));
    float w = remainderf(p.x + p.y, .0022f), w2 = remainderf(p.x - p.y, .0022f);
    s.h += .00012f * (fabsf(w) + fabsf(w2)) / .0011f;
    s.d -= s.h;
  }
  // Deployment handle at the bottom right, in its pouch.
  float g = cone(p, v(.026f, .004f, .144f), v(.082f, .010f, .138f), .0092f, .0092f);
  g = fminf(g, cone(p, v(.054f, .007f, .141f), v(.054f, .022f, .136f), .0050f, .0060f));
  if (g < s.d) { s.d = g; s.m = GRAB; s.h = 0; }
  return s;
}
static S body(V p, int fine) {
  V m = v(fabsf(p.x), p.y, p.z);
  S s = suit(p, fine);
  float skin = smin(torsoOnly(m), legOnly(m), .035f);
  L a = arm(m), l = leg(m);
  if (s.d < .06f) { S h = harness(p, m, skin, fine); if (h.d < s.d) s = h; }
  { S c = container(p, m, fine); if (c.d < s.d) s = c; }
  if (a.t > .49f) {
    float d = hand(a), cuff = fabsf(a.t - .556f);
    // Gauntlet over the sleeve with a wrap-round closure.
    float g = smax(loft(ARM, N(ARM), a.u, a.w, a.t) - .0052f, cuff - .034f, .004f);
    d = smin(d, g, .008f);
    float h = 0;
    if (fine) {
      h += .0014f * ss(.0088f, .0076f, fabsf(a.t - .548f)) + .0009f * folds(v(a.u, a.t, a.w), 24, 60, 1.2f, 71) * ss(.56f, .60f, a.t);
      if (a.u > 0) { // knuckle guard and finger ribs on the back of the hand
        float t = a.t - WRIST;
        h += .0022f * ss(.0125f, .0095f, fabsf(t - .076f)) * ss(.039f, .034f, fabsf(a.w)) * (.65f + .35f * fabsf(cosf(a.w * PI / .021f)));
        h += .0010f * (.5f + .5f * cosf(t * 2 * PI / .0085f)) * ss(.095f, .100f, t) * ss(.150f, .140f, t);
        h -= .0011f * expf(-powf((fabsf(a.w) - .018f) / .0012f, 2)) * ss(.02f, .025f, t) * ss(.066f, .06f, t);
      }
      d -= h;
    }
    if (d < s.d) { s.d = d; s.m = GLOVE; s.h = h; }
  }
  if (l.t > .70f) {
    float h = .934f - l.t, z = l.w; // height above the sole
    float d = footUpper(l.u, z, h);
    d = smin(d, loft(LEG, N(LEG), l.u, l.w, l.t) - .0042f + (h > .175f ? (h - .175f) * .6f : 0), .022f);
    if (h > .186f) d = fmaxf(d, h - .186f);
    float e = 0;
    if (fine) {
      float lace = ss(.016f, .013f, fabsf(l.u - .001f)) * ss(-.120f, -.108f, z) * ss(.180f, .170f, h) * (z < -.01f);
      e += .0017f * lace;
      e -= .0013f * expf(-powf((h - .070f - .30f * (z + .02f)) / .0014f, 2)) * (z > -.10f);
      e += .0020f * ss(.0062f, .0045f, fabsf(h - .176f));
      e += .0014f * ss(.034f, .030f, h) * ss(-.13f, -.15f, z);
      d -= e;
    }
    if (d < s.d) { s.d = d; s.m = BOOT; s.h = e; }
    float o = footSole(l.u, z, h, fine);
    if (o < s.d) { s.d = o; s.m = SOLE; s.h = 0; }
  }
  return s;
}

// ---- helmet, in head coordinates
static const V EYE = {0, .118f, -.004f};
static float shellOnly(V p) {
  V m = v(fabsf(p.x), p.y, p.z);
  float d = ellipsoid(m, v(0, .128f, .006f), v(.1050f, .1180f, .1290f));
  d = smin(d, ellipsoid(m, v(0, .122f, .060f), v(.0780f, .0860f, .1000f)), .07f);  // tapered back
  d = smin(d, ellipsoid(m, v(0, .056f, -.066f), v(.0690f, .0440f, .0780f)), .055f); // chin bar
  d = smin(d, ellipsoid(m, v(.046f, .080f, .000f), v(.0500f, .0600f, .0800f)), .04f); // jaw
  return d;
}
static int SNOW;
static void goggleEdge(float az, float *lo, float *hi);
void visorEdge(float az, float *lo, float *hi) {
  if (SNOW) { goggleEdge(az, lo, hi); return; }
  float a = fabsf(az) / 1.36f;
  a = clampf(a, 0, 1);
  *hi = .455f - .20f * powf(a, 1.7f) - .13f * powf(a, 8);
  *lo = -.40f + .30f * powf(a, 1.8f) + .13f * powf(a, 7);
}
static float visorMask(V p) { // metres outside the visor outline, roughly
  V q = sub(p, EYE);
  float r = len(q), az = atan2f(q.x, -q.z), el = asinf(clampf(q.y / r, -1, 1)), lo, hi;
  visorEdge(az, &lo, &hi);
  return fmaxf(fmaxf(lo - el, el - hi), (fabsf(az) - 1.36f) * .9f) * r;
}
// The helmet is drawn a little large and high, then set down on the collar.
#define SCALE 1.035f
static const V SEAT = {0, .581f - .040f, -.010f};
static S helmet(V p, int fine) {
  p = mul(sub(p, SEAT), SCALE);
  V m = v(fabsf(p.x), p.y, p.z);
  float d = shellOnly(p), out = visorMask(p), base = d;
  // The visor sits in a shallow recess, framed by a gasket.
  if (fine) d += .0040f * ss(.0012f, -.0012f, out);
  // Open underneath for the neck.
  d = smax(d, -ellipsoid(p, v(0, .000f, .018f), v(.071f, .062f, .086f)), .008f);
  d = smax(d, .010f + .10f * fmaxf(p.z, 0) - p.y, .010f);
  S s = {d, SHELL, 0};
  // Raised spine that runs off the back like a fin.
  float spine = ss(.017f, .013f, m.x - .010f * ss(.05f, .16f, p.z)) * ss(-.035f, .02f, p.z) * ss(.075f, .10f, p.y);
  s.d -= .0032f * spine;
  if (fine) {
    s.h -= .0030f * expf(-powf((out - .0026f) / .0011f, 2));
    s.h -= .0016f * expf(-powf((m.x - .0165f - .010f * ss(.05f, .16f, p.z)) / .0009f, 2)) * ss(-.030f, .02f, p.z) * ss(.075f, .10f, p.y);
    // Chin vents: three slanted slots a side. Brow intakes. Rear exhaust.
    for (int i = 0; i < 3; i++) {
      float x = m.x - .020f - .0125f * i, y = p.y - .050f - .003f * i;
      float a = x * .82f - y * .57f, b = x * .57f + y * .82f;
      float slot = smax(fabsf(a) - .0024f, fabsf(b) - .0110f + .0012f * i, .002f);
      if (p.z < -.08f) { s.h -= .0060f * ss(.0008f, -.0012f, slot); if (slot < 0) s.m = VENT; }
    }
    float brow = smax(fabsf(p.y - .200f - .16f * m.x) - .0024f, fabsf(m.x - .040f) - .0125f, .002f);
    if (p.z < -.02f) { s.h -= .0050f * ss(.0008f, -.0012f, brow); if (brow < 0) s.m = VENT; }
    float rear = smax(fabsf(p.y - .092f - .3f * m.x) - .0026f, fabsf(m.x - .030f) - .0120f, .002f);
    if (p.z > .08f) { s.h -= .0050f * ss(.0008f, -.0012f, rear); if (rear < 0) s.m = VENT; }
    // Visor hinge.
    float hinge = hypotf(p.y - .128f, p.z + .013f);
    if (m.x > .06f) {
      s.h += .0022f * ss(.0145f, .0130f, hinge) - .0014f * ss(.0095f, .0085f, hinge) + .0010f * ss(.0075f, .0065f, hinge) * (hinge < .0075f);
      if (hinge < .0128f && hinge > .0092f) s.m = METAL;
    }
    s.h += .0016f * ss(.0060f, .0045f, fabsf(p.y - .016f - .10f * fmaxf(p.z, 0))) * (base > -.01f); // rubber edge
    s.d -= s.h;
  }
  s.d /= SCALE;
  return s;
}
// The word on his chest is needed by both outfits.
static const float *TEXT; static int TW, TH;
void setText(const float *t, int w, int h) { TEXT = t; TW = w; TH = h; }
static float text(float x, float y) { // 0..1 across the word, 0..1 down
  if (x <= 0 || x >= 1 || y <= 0 || y >= 1) return 0;
  float fx = x * (TW - 1), fy = y * (TH - 1);
  int i = (int)fx, j = (int)fy, a = i + 1 < TW ? i + 1 : i, b = j + 1 < TH ? j + 1 : j;
  fx -= i; fy -= j;
  return mixf(mixf(TEXT[j * TW + i], TEXT[j * TW + a], fx), mixf(TEXT[b * TW + i], TEXT[b * TW + a], fx), fy);
}
static V lerp(V a, V b, float t) { return add(a, mul(sub(b, a), t)); }
typedef struct { V c; float rough, metal; } P;
#include "snow.h"
static int SNOW = 0;
void setOutfit(int snow) { SNOW = snow; }
static S form(V p, int part, int fine) {
  if (SNOW) return part ? snowHelmet(p, fine) : snowBody(p, fine);
  return part ? helmet(p, fine) : body(p, fine);
}
static float field(V p, int part, int fine) { return form(p, part, fine).d; }
static V grad(V p, int part, int fine, float e) {
  return norm(v(field(v(p.x + e, p.y, p.z), part, fine) - field(v(p.x - e, p.y, p.z), part, fine),
                field(v(p.x, p.y + e, p.z), part, fine) - field(v(p.x, p.y - e, p.z), part, fine),
                field(v(p.x, p.y, p.z + e), part, fine) - field(v(p.x, p.y, p.z - e), part, fine)));
}

// ---- artwork
static float terrain(V p) {
  V q = mul(p, 2.7f);
  return noise(add(q, v(5.3f, 2.2f, 8.1f))) + .45f * noise(add(mul(q, 2.1f), v(9, 2, 5))) + .18f * noise(add(mul(q, 4.3f), v(1, 8, 3)));
}
// Contour lines of constant width, whatever the slope. Every fifth is bold.
static float contour(V p, float wide) {
  const float gap = .155f, e = .002f;
  float h = terrain(p);
  V g = v((terrain(v(p.x + e, p.y, p.z)) - h) / e, (terrain(v(p.x, p.y + e, p.z)) - h) / e, (terrain(v(p.x, p.y, p.z + e)) - h) / e);
  float slope = len(g), k = roundf(h / gap), d = fabsf(h - k * gap) / fmaxf(slope, .6f);
  float w = ((int)k % 5 == 0 ? 1.5f : 1.f) * wide;
  return ss(w + .0005f, w - .0003f, d) * ss(1.6f, 3.1f, slope);
}
static P paint(V p, V n, int part, S s) {
  if (SNOW) return snowPaint(p, n, part, s);
  const V black = {.0105f, .0115f, .0140f}, coal = {.0225f, .0250f, .0300f}, ice = {.165f, .545f, .905f}, pale = {.42f, .76f, .98f}, white = {.80f, .90f, .97f};
  V m = v(fabsf(p.x), p.y, p.z);
  P o = {black, .72f, 0};
  switch (s.m) {
  case SUIT: {
    float dt = torsoOnly(m), da = armOnly(m), dl = legOnly(m);
    float line = 0, solid = 0, trim = 0, stretch = 0;
    if (da < dt && da < dl) {
      L l = arm(m);
      // A blade along the leading edge that carries on into the wing.
      float w = .0185f + .010f * ss(.1f, .5f, l.t);
      if (l.u > 0) {
        solid = ss(.0006f, -.0006f, fabsf(l.w) - (w - .0022f) * ss(.075f, .36f, l.t)) * (l.t > .075f && l.t < .512f);
        trim = ss(.0011f, .0005f, fabsf(fabsf(l.w) - w)) * ss(.05f, .08f, l.t);
      }
      line = .55f * ss(.05f, -.02f, l.t) * (p.x > 0);
      stretch = ss(.012f, .024f, l.w) * ss(.066f, .056f, fabsf(l.t - ELBOW));
    } else if (dl < dt) {
      L l = leg(m);
      float w = .024f;
      if (l.u > 0) {
        solid = ss(.0006f, -.0006f, fabsf(l.w - .004f) - (w - .0026f) * ss(.66f, .20f, l.t)) * (l.t > .125f && l.t < .665f);
        trim = ss(.0011f, .0005f, fabsf(fabsf(l.w) - w)) * ss(.06f, .1f, l.t);
      }
      line = p.x < 0 ? ss(.10f, .30f, l.t) * ss(.80f, .62f, l.t) : .75f * ss(.42f, .55f, l.t);
      float edge = fmaxf(fabsf(l.t - KNEE + .005f) - .094f, fabsf(l.u) - .043f);
      stretch = l.w < -.012f ? ss(.0f, -.002f, edge) : 0;
      if (l.w < -.012f) trim = fmaxf(trim, .9f * ss(.0012f, .0006f, fabsf(edge - .0022f)));
      line *= 1 - stretch;
    } else {
      line = ss(-.30f, .22f, p.x * 1.5f + (p.y - .20f)) * .85f;
      if (p.z < 0) {
        float zip = fabsf(p.x + .004f);
        trim = .85f * ss(.0015f, .0008f, fabsf(zip - .0112f));
        if (zip < .0042f) stretch = 1;
      }
      float side = ss(.010f, .014f, fabsf(p.z - .012f)) < .5f && m.x > .08f;
      if (side) { stretch = 1; line = 0; }
      line *= ss(.500f, .455f, p.y + (p.z < 0 ? -.05f : 0));
      if (p.y > .5435f || (p.z < 0 && p.x < -.006f && p.x > -.082f && fabsf(p.y - .381f) < .015f)) line = 0;
      trim = fmaxf(trim, ss(.0040f, .0032f, fabsf(p.y - .548f)));
    }
    o.c = lerp(black, coal, .5f + .5f * noise(mul(p, 6)));
    o.c = lerp(o.c, coal, stretch * .7f);
    o.rough = mixf(.66f, .86f, stretch);
    o.c = lerp(o.c, ice, line * .78f * contour(p, .0018f));
    o.c = lerp(o.c, ice, solid);
    // Tone on tone: the same contours, one step darker, inside the blue.
    o.c = lerp(o.c, mul(ice, .62f), solid * .8f * contour(p, .0015f));
    o.c = lerp(o.c, pale, trim);
    o.rough = mixf(o.rough, .58f, fmaxf(solid, trim));
    if (p.z < 0 && dt < da) { // name on the left of the chest
      float t = text((-.0145f - p.x) / .0600f, (.3885f - p.y) / .0145f);
      o.c = lerp(o.c, white, t);
      o.rough = mixf(o.rough, .5f, t);
    }
    break;
  }
  case NECK: o.c = lerp(black, coal, .5f + .5f * sinf(p.y * 2 * PI / .006f)); o.rough = .88f; break;
  case WEB: {
    o.c = mul(coal, 1.05f); o.rough = .78f;
    float x = m.x - webX(p.y), stitch = ss(.0011f, .0005f, fabsf(fabsf(x) - .0150f)) * (sinf(p.y * 2 * PI / .0068f) > -.2f) * (p.z < 0 && p.y > .02f && p.y < .47f);
    o.c = lerp(o.c, mul(ice, .8f), stitch * .9f);
    break;
  }
  case METAL: o.c = v(.42f, .44f, .47f); o.rough = .30f; o.metal = 1; break;
  case GRAB: o.c = ice; o.rough = .55f;
    if (p.z < 0 && fabsf(p.y - .205f) > .034f) o.c = coal;
    break;
  case PACK: {
    K k = knot(TRAY, N(TRAY), p.y);
    float back = p.z - k.c, r = .030f, qx = m.x - k.a, qz = fabsf(back) - k.b;
    o.c = lerp(black, coal, .35f + .3f * noise(mul(p, 9))); o.rough = .74f;
    float pipe = ss(.0036f, .0028f, fabsf(qx - qz) + (qx < -r || qz < -r ? 1 : 0));
    float pin = fmaxf(fabsf(p.y - .420f) - .046f, m.x - .030f - .12f * (.46f - p.y));
    float flap = fmaxf(fmaxf(p.y - .205f, .060f - p.y), m.x - .050f - .07f * (.21f - p.y));
    if (back > 0) {
      // Contours across the reserve tray, a slash across the main tray.
      if (p.y > .236f - .10f * m.x && pin > .002f) o.c = lerp(o.c, ice, .62f * contour(p, .0017f) * ss(.17f, .30f, p.y + .25f * p.x + .06f));
      float s1 = p.y - .098f - .52f * p.x, s2 = p.y - .078f - .44f * p.x;
      float slash = ss(.0006f, -.0006f, fmaxf(s1 - .010f * (1 + 3 * p.x), -s2 - .010f));
      if (flap > .0022f && p.y < .230f - .10f * m.x) o.c = lerp(o.c, ice, slash);
      if (flap < .0022f && flap > -.0022f) o.c = lerp(o.c, ice, .0f);
      o.c = lerp(o.c, pale, .9f * ss(.0011f, .0006f, fabsf(pin + .0050f)) * (pin < .001f));
      if (flap < 0) {
        o.c = lerp(o.c, coal, .8f);
        float t = text((p.x + .0420f) / .0840f, (.1580f - p.y) / .0205f);
        o.c = lerp(o.c, white, t); o.rough = mixf(o.rough, .5f, t);
        o.c = lerp(o.c, ice, ss(.0011f, .0005f, fabsf(p.y - .1285f)) * (m.x < .042f));
      }
      float st = ss(.0009f, .0004f, fabsf(flaps(m) - .0052f)) * (sinf((p.y + p.x) * 2 * PI / .0062f) > -.1f);
      o.c = lerp(o.c, mul(ice, .55f), st * .8f);
    }
    o.c = lerp(o.c, ice, pipe);
    break;
  }
  case GLOVE: {
    L l = arm(m); float t = l.t - WRIST;
    o.c = lerp(black, coal, .4f); o.rough = l.u > 0 ? .62f : .55f;
    if (l.u > 0 && fabsf(t - .076f) < .0115f && fabsf(l.w) < .037f) { o.c = coal; o.rough = .42f; }
    float strap = ss(.0088f, .0080f, fabsf(l.t - .548f));
    o.c = lerp(o.c, coal, strap);
    o.c = lerp(o.c, ice, strap * ss(.0f, .002f, l.w - .004f) * (l.u > 0 ? 1 : 0));
    o.c = lerp(o.c, pale, ss(.0013f, .0008f, fabsf(l.t - .5235f)));
    break;
  }
  case BOOT: {
    L l = leg(m); float h = .934f - l.t, z = l.w;
    o.c = lerp(black, coal, .5f); o.rough = .60f;
    if (h < .070f + .30f * (z + .02f) && z > -.10f) { o.c = coal; o.rough = .48f; }
    float lace = ss(.016f, .013f, fabsf(l.u - .001f)) * (z > -.115f && z < -.01f && h < .176f);
    o.c = lerp(o.c, coal, lace);
    o.c = lerp(o.c, ice, ss(.0011f, .0006f, fabsf(fabsf(l.u - .001f) - .0140f)) * (z > -.112f && z < -.01f && h < .172f));
    o.c = lerp(o.c, ice, ss(.0024f, .0018f, fabsf(h - .176f)));
    float side = fabsf(z - .035f + .55f * (h - .06f)) - .0060f; // a slash on the heel
    if (fabsf(l.u) > .02f) o.c = lerp(o.c, ice, ss(.0005f, -.0005f, side) * (h > .034f && h < .098f));
    break;
  }
  case SOLE: {
    L l = leg(m); float h = .934f - l.t;
    o.c = mul(coal, .8f); o.rough = .85f;
    if (n.x * (p.x < 0 ? -SL : SL) - n.y * CL < .5f) o.c = lerp(o.c, ice, ss(-.176f, -.160f, l.w) * ss(.0005f, -.0005f, fabsf(h - .0165f - .003f * ss(-.03f, .05f, l.w)) - .0028f) * (h > .009f));
    break;
  }
  case SHELL: {
    V q = mul(sub(p, SEAT), SCALE);
    o.c = v(.0085f, .0090f, .0105f); o.rough = .16f;
    float out = visorMask(q), a = fabsf(q.x);
    // One light line that leaves the visor and sweeps round the back.
    float y = .150f + .30f * (q.z + .02f) - 1.15f * (q.z + .02f) * (q.z + .02f);
    float taper = ss(.185f, .02f, q.z);
    o.c = lerp(o.c, ice, ss(.0005f, -.0004f, fabsf(q.y - y) - .0030f * taper) * (q.z > .004f && a > .012f));
    o.c = lerp(o.c, ice, .9f * ss(.0005f, -.0004f, fabsf(q.y - y + .0085f) - .0011f * taper) * (q.z > .022f && a > .012f));
    if (out > .0010f && out < .0046f) { o.c = v(.012f, .012f, .013f); o.rough = .7f; }
    if (q.y < .024f + .10f * fmaxf(q.z, 0)) { o.c = v(.014f, .014f, .016f); o.rough = .8f; }
    // Contours again, gloss on satin, only there when the light catches them.
    if (q.z > .01f && out > .01f) o.rough = mixf(.16f, .42f, contour(p, .0010f) * ss(.02f, .06f, q.z));
    break;
  }
  case VENT: o.c = v(.004f, .004f, .005f); o.rough = .9f; break;
  }
  return o;
}

// ---- what build.py calls
void distances(const float *p, int n, int part, int fine, float *out) {
#pragma omp parallel for schedule(static, 4096)
  for (int i = 0; i < n; i++) out[i] = field(v(p[3 * i], p[3 * i + 1], p[3 * i + 2]), part, fine);
}
// A block of the marching cubes grid. Empty space is skipped eight at a time.
void grid(float x0, float y0, float z0, float h, int nx, int ny, int nz, int part, float *out) {
  const int B = 8;
#pragma omp parallel for collapse(2) schedule(dynamic)
  for (int bx = 0; bx < nx; bx += B)
    for (int by = 0; by < ny; by += B)
      for (int bz = 0; bz < nz; bz += B) {
        float c = field(v(x0 + (bx + 3.5f) * h, y0 + (by + 3.5f) * h, z0 + (bz + 3.5f) * h), part, 0);
        int far = fabsf(c) > 7.2f * h * 2.2f;
        for (int i = bx; i < bx + B && i < nx; i++)
          for (int j = by; j < by + B && j < ny; j++)
            for (int k = bz; k < bz + B && k < nz; k++)
              out[((long)i * ny + j) * nz + k] = far ? c : field(v(x0 + i * h, y0 + j * h, z0 + k * h), part, 0);
      }
}
void normals(const float *p, int n, int part, float e, float *out) {
#pragma omp parallel for schedule(static, 1024)
  for (int i = 0; i < n; i++) { V g = grad(v(p[3 * i], p[3 * i + 1], p[3 * i + 2]), part, 0, e); out[3 * i] = g.x; out[3 * i + 1] = g.y; out[3 * i + 2] = g.z; }
}
// For every texel: position on the low surface and its normal in; colour,
// roughness, metal, detailed normal and occlusion out.
void shade(const float *p, const float *nn, int n, int part, float reach, float *out) {
#pragma omp parallel for schedule(dynamic, 512)
  for (int i = 0; i < n; i++) {
    V q = v(p[3 * i], p[3 * i + 1], p[3 * i + 2]), m = v(nn[3 * i], nn[3 * i + 1], nn[3 * i + 2]);
    // Look down on the detailed surface from just above.
    float t = reach;
    for (int k = 0; k < 28; k++) { float d = field(add(q, mul(m, t)), part, 1); t -= d * .8f; if (fabsf(d) < .00005f || t < -.009f) break; }
    if (t < -.009f || t > reach + .002f) t = 0;
    V hit = add(q, mul(m, t));
    S s = form(hit, part, 1);
    V g = grad(hit, part, 1, .00055f);
    if (dot(g, m) < .15f) g = norm(add(g, mul(m, .4f)));
    P c = paint(hit, g, part, s);
    float ao = 0, w = 1, total = 0;
    static const float hs[6] = {.0015f, .004f, .009f, .02f, .042f, .085f};
    V a = norm(add(g, m));
    for (int k = 0; k < 6; k++) { float d = field(add(hit, mul(a, hs[k])), part, k < 3); ao += w * clampf(d / hs[k], 0, 1); total += w; w *= k < 2 ? 1 : .85f; }
    ao /= total;
    float *o = out + 9 * i;
    float cavity = 1 - .35f * ss(0, -.002f, s.h);
    o[0] = c.c.x * cavity; o[1] = c.c.y * cavity; o[2] = c.c.z * cavity; o[3] = c.rough; o[4] = c.metal;
    o[5] = g.x; o[6] = g.y; o[7] = g.z; o[8] = ao;
  }
}
// Joint weights: how far a point belongs to a limb rather than the torso, then
// how far along that limb it lies. Order matches JOINTS in build.py.
void weights(const float *pp, int n, float *out) {
#pragma omp parallel for schedule(static, 1024)
  for (int i = 0; i < n; i++) {
    V p = v(pp[3 * i], pp[3 * i + 1], pp[3 * i + 2]), m = v(fabsf(p.x), p.y, p.z);
    float *o = out + 16 * i;
    memset(o, 0, 16 * sizeof(float));
    int r = p.x > 0;
    float dt = torsoOnly(m), da = armOnly(m), dl = legOnly(m);
    L a = arm(m), l = leg(m);
    float A = ss(-.030f, .034f, fmaxf(dt, 0) - fmaxf(da, 0) + .45f * a.t - .010f) * (p.y > .05f || a.t > .3f);
    float G = ss(-.045f, .055f, fmaxf(dt, 0) - fmaxf(dl, 0) + .55f * (l.t - .045f)) * (p.y < .12f);
    if (a.t > .25f && da < dl) { A = 1; G = 0; } // hands hang beside the hips
    // Between the legs neither thigh may pull on the other.
    G *= mixf(ss(-.004f, .046f, m.x), 1, ss(.17f, .32f, l.t));
    S s = form(p, 0, 0);
    float pack = s.m == PACK || s.m == RUCK || (s.m == GRAB && p.z > .05f) ? 1 : 0;
    // The skirt of a jacket only half follows the thighs.
    if (s.m == JACKET && p.y < .05f && a.t < .25f) G *= .45f;
    if (pack) { A = G = 0; }
    float lower = ss(-.036f, .036f, a.t - ELBOW), glove = ss(-.018f, .014f, a.t - WRIST);
    float shin = ss(-.050f, .046f, l.t - KNEE), boot = ss(-.050f, .020f, l.t - ANKLE);
    float rest = (1 - A) * (1 - G);
    float torso = ss(-.040f, .110f, p.y - .035f);
    o[0] = rest * (1 - torso); o[1] = rest * torso * (1 - pack); o[3] = rest * torso * pack;
    if (pack) { o[0] = 0; o[1] = 0; o[3] = 1; }
    int u = r ? 10 : 4;
    float arms = (1 - G) * A, legs = G;
    o[u] = arms * (1 - lower); o[u + 1] = arms * lower * (1 - glove); o[u + 2] = arms * lower * glove;
    o[u + 3] = legs * (1 - shin); o[u + 4] = legs * shin * (1 - boot); o[u + 5] = legs * shin * boot;
  }
}
void visor(float az, float el, float lift, float *out) { // a point on the visor
  V d = v(sinf(az) * cosf(el), sinf(el), -cosf(az) * cosf(el));
  float t = .02f;
  for (int k = 0; k < 60; k++) t -= SNOW ? goggleShell(add(EYE, mul(d, t))) * .7f : shellOnly(add(EYE, mul(d, t))) * .7f;
  V p = add(EYE, mul(d, t)), e = {0};
  const float h = .003f;
#define LENS(q) (SNOW ? goggleShell(q) : shellOnly(q))
  e = norm(v(LENS(v(p.x + h, p.y, p.z)) - LENS(v(p.x - h, p.y, p.z)), LENS(v(p.x, p.y + h, p.z)) - LENS(v(p.x, p.y - h, p.z)), LENS(v(p.x, p.y, p.z + h)) - LENS(v(p.x, p.y, p.z - h))));
  p = add(mul(add(p, mul(e, lift)), 1 / SCALE), sub(SEAT, HEAD));
  out[0] = p.x; out[1] = p.y; out[2] = p.z; out[3] = e.x; out[4] = e.y; out[5] = e.z;
}
