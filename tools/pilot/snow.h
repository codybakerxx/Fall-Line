// What he wears on snow: a loose shell jacket and trousers, boots, gloves, a
// small rucksack, an open helmet and goggles. Same bones and same pose as the
// wingsuit in sculpt.c, which includes this file.
enum { JACKET = 20, PANTS, RUCK, STRAP, MITT, BOOTS, TREAD, DOME, FACE, FRAME, BELT, SLOT, ZIP, BUCKLE };

static const K JT[] = { // y; half width, half depth, centre
  {-.175f, .203f, .150f, 0, .010f}, {-.135f, .205f, .151f, 0, .010f}, {-.060f, .196f, .143f, 0, .009f}, {.020f, .177f, .128f, 0, .006f},
  {.120f, .159f, .116f, 0, .002f},  {.220f, .166f, .121f, 0, .000f},  {.320f, .174f, .127f, 0, .002f},  {.390f, .172f, .122f, 0, .006f},
  {.440f, .152f, .110f, 0, .010f},  {.480f, .112f, .096f, 0, .010f},  {.515f, .091f, .088f, 0, .004f},  {.560f, .087f, .086f, 0, -.004f},
  {.590f, .086f, .085f, 0, -.008f}};
static const K JS[] = { // the sleeve, along the arm
  {-.03f, .064f, .072f, 0, .002f}, {.04f, .067f, .072f, 0, .001f}, {.12f, .064f, .068f, 0, -.001f}, {.21f, .060f, .062f, 0, 0},
  {.285f, .056f, .059f, 0, .003f}, {.33f, .057f, .058f, 0, .002f}, {.42f, .053f, .053f, 0, 0},      {.50f, .046f, .046f, 0, 0},
  {.540f, .040f, .041f, 0, 0},     {.566f, .039f, .040f, 0, 0}};
static const K PL[] = { // the trouser leg
  {-.04f, .092f, .106f, 0, .006f}, {.08f, .095f, .107f, 0, .003f}, {.18f, .094f, .104f, 0, -.001f}, {.30f, .088f, .095f, 0, -.003f},
  {.40f, .083f, .090f, 0, -.004f}, {.47f, .080f, .086f, 0, .001f}, {.56f, .080f, .086f, 0, .007f},  {.66f, .080f, .085f, 0, .005f},
  {.74f, .080f, .086f, 0, .001f},  {.80f, .080f, .088f, 0, -.004f}, {.83f, .078f, .088f, 0, -.006f}};

static float cloth(V p, V m, float dt, float da, float dl, int fine, int pants) {
  // Big soft folds are part of the shape, the small ones only of the picture.
  float side = p.x < 0 ? 13.7f : 0, h = 0;
  if (pants) {
    L l = leg(m); V q = v(l.u, l.t, l.w);
    float knee = expf(-powf((l.t - KNEE) / .09f, 2)), stack = ss(.62f, .80f, l.t), top = expf(-powf((l.t - .04f) / .08f, 2));
    h += .0085f * knee * folds(q, 7, 17, 1.5f, 81 + side) + .0100f * stack * folds(q, 7, 22, 1.4f, 83 + side) + .0070f * top * folds(v(q.x, q.y - q.x * .8f, q.z), 6, 14, 1.7f, 85 + side);
    h += .0040f * folds(q, 5, 7, 2.2f, 87 + side);
    if (fine) h += .0016f * folds(q, 14, 34, 1.8f, 89 + side);
  } else if (da < dt) {
    L l = arm(m); V q = v(l.u, l.t, l.w);
    float bend = expf(-powf((l.t - ELBOW) / .08f, 2)), top = expf(-powf((l.t - .03f) / .07f, 2)), cuff = ss(.40f, .51f, l.t);
    h += .0080f * bend * folds(q, 9, 24, 1.4f, 91 + side) + .0066f * top * folds(q, 8, 17, 1.6f, 93 + side) + .0060f * cuff * folds(q, 10, 34, 1.2f, 95 + side);
    h += .0030f * folds(q, 6, 9, 2.2f, 97 + side);
    if (fine) h += .0014f * folds(q, 17, 40, 1.8f, 99 + side);
  } else {
    float waist = expf(-powf((p.y - .06f) / .09f, 2)), hem = ss(-.04f, -.13f, p.y), pit = ss(.10f, .16f, m.x) * ss(.20f, .36f, p.y) * ss(.46f, .40f, p.y);
    h += .0085f * waist * folds(v(p.x, p.y - .3f * m.x, p.z), 5, 15, 1.8f, 71) + .0060f * hem * folds(v(p.x, p.y * .6f + m.x, p.z), 8, 11, 1.6f, 73) + .0070f * pit * folds(v(p.x, p.y - m.x, p.z), 7, 16, 1.5f, 75);
    h += .0036f * folds(v(p.x, p.y, p.z), 4.5f, 6.5f, 2.4f, 77);
    if (fine) h += .0014f * folds(v(p.x, p.y + .4f * m.x, p.z), 13, 27, 2.0f, 79);
  }
  return h;
}
static float jacketBody(V m) {
  float d = loft(JT, N(JT), m.x, m.z, m.y);
  d = smin(d, cone(m, v(.040f, .500f, .012f), v(.150f, .452f, .008f), .056f, .062f), .06f);
  return smax(d, -.168f - m.y, .012f);
}
static float jacketArm(V m) {
  L l = arm(m);
  float d = loft(JS, N(JS), l.u, l.w, l.t);
  d = smin(d, ellipsoid(m, add(SH, v(.004f, -.004f, .002f)), v(.070f, .074f, .073f)), .05f);
  return smax(d, l.t - .562f, .006f);
}
static float hood(V m) { // lying on his shoulders, rolled round the collar
  float a = atan2f(m.x, m.z - .010f), r = hypotf(m.x, m.z - .010f), back = ss(2.5f, .7f, fabsf(a));
  float tube = hypotf((r - mixf(.096f, .112f, back)) , (m.y - mixf(.548f, .512f, back)) * .82f) - mixf(.012f, .036f, back);
  float bag = ellipsoid(m, v(0, .470f, .125f), v(.098f, .066f, .036f));
  return smin(tube, bag, .035f);
}
static float bootAt(L l, int sole, int fine) {
  float h = .934f - l.t, z = l.w; // height over the sole
  if (sole) return footSole(l.u / 1.20f, (z + .010f) / 1.13f, h / 1.35f, fine) * 1.12f;
  float d = footUpper(l.u / 1.22f, (z + .010f) / 1.12f, h / 1.18f) * 1.1f;
  float s = loft(LEG, N(LEG), l.u, l.w - .002f, l.t) - .020f;
  s = smax(s, h - .270f, .010f);
  return smin(d, s, .035f);
}
static S snowBody(V p, int fine) {
  V m = v(fabsf(p.x), p.y, p.z);
  L a = arm(m), l = leg(m);
  float jb = jacketBody(m), ja = jacketArm(m), lg = loft(PL, N(PL), l.u, l.w, l.t);
  lg = smax(lg, l.t - .826f, .008f);
  float seat = smin(lg, loft(TORSO, N(TORSO), m.x, m.z, m.y) - .012f, .07f);
  S s = {seat, PANTS, 0};
  if (seat < .03f) { s.h = cloth(p, m, 1, 1, 0, fine, 1); }
  if (fine && seat < .02f) {
    // Cargo pocket on the thigh, seams, a gaiter hem.
    float px = fmaxf(fabsf(l.t - .235f) - .078f, fabsf(l.w - .002f) - .052f);
    if (l.u > 0) s.h += .0042f * ss(.002f, -.002f, px) + .0024f * ss(.002f, -.001f, fmaxf(px, l.t - .188f)) - .0014f * expf(-powf(px / .0014f, 2));
    if (l.u > 0) s.h -= .0015f * expf(-powf((l.w - .058f) / .0015f, 2)) * ss(.05f, .08f, l.t);
    float knee = fmaxf(fabsf(l.t - KNEE) - .095f, fabsf(l.u) - .058f);
    if (l.w < -.02f) s.h -= .0018f * expf(-powf(knee / .0016f, 2));
    s.h += .0024f * ss(.0135f, .012f, fabsf(l.t - .812f));
  }
  s.d -= s.h;
  float j = smin(jb, ja, .045f);
  { S q = {j, JACKET, 0};
    float hd = hood(m);
    if (j < .03f) q.h = cloth(p, m, jb, ja, 1, fine, 0) * ss(.545f, .50f, p.y);
    if (fine && j < .02f) {
      if (ja > jb && p.z < 0) {
        float zip = fabsf(p.x);
        q.h += .0026f * ss(.0165f, .0140f, zip) - .0024f * ss(.0052f, .0036f, zip) + .0012f * ss(.0032f, .0022f, zip) * (sinf(p.y * 2 * PI / .0052f) > 0);
        // Chest and hand pockets, closed by a welded zip.
        float c = fabsf((m.x - .092f) * .94f + (p.y - .315f) * .34f), along = fabsf(p.y - .315f);
        q.h -= .0032f * ss(.0042f, .0020f, c) * ss(.064f, .058f, along);
        c = fabsf((m.x - .118f) * .86f + (p.y - .005f) * .50f); along = fabsf(p.y - .005f);
        q.h -= .0034f * ss(.0046f, .0022f, c) * ss(.074f, .068f, along);
      }
      if (ja > jb) {
        // Yoke, side panels, a drawn hem.
        float yoke = p.y - .400f + .10f * (p.z > 0 ? 1 : -1) * .3f;
        q.h -= .0017f * expf(-powf(yoke / .0016f, 2)) * ss(.02f, .03f, m.x);
        q.h -= .0015f * expf(-powf((p.z - .020f) / .0016f, 2)) * ss(.09f, .12f, m.x) * ss(.38f, .34f, p.y);
        q.h -= .0016f * expf(-powf((p.y + .142f) / .0016f, 2));
        q.h += .0016f * ss(.0060f, .0045f, fabsf(p.y - .588f));
      } else {
        q.h -= .0015f * expf(-powf((a.t - .070f - .020f * sinf(atan2f(a.w, a.u) * 2)) / .0016f, 2));
        float tab = fabsf(a.t - .530f);
        q.h += .0026f * ss(.0145f, .0130f, tab) * (a.u > .0f) + .0012f * ss(.003f, .001f, fabsf(tab - .012f));
        if (a.u > 0 && p.x < 0) q.h -= .0026f * ss(.0036f, .0018f, fabsf(a.w - .010f)) * ss(.052f, .046f, fabsf(a.t - .165f));
      }
    }
    q.d -= q.h;
    if (hd < q.d + .02f) {
      float f = hd < .03f ? .0055f * folds(v(p.x, p.y, p.z), 8, 14, 1.8f, 61) + (fine ? .0016f * folds(v(p.x, p.y, p.z), 18, 32, 1.4f, 63) : 0) : 0;
      float u = smin(q.d, hd - f, .010f);
      if (hd < q.d) q.h = f;
      q.d = u;
    }
    if (q.d < s.d) s = q;
  }
  // Rucksack: a tall soft box with a lid, a pocket and side straps.
  if (p.z > .02f || p.y > .1f) {
    float w = .122f - .020f * ss(.36f, .50f, p.y) - .012f * ss(.12f, .02f, p.y), deep = .058f - .012f * ss(.34f, .48f, p.y);
    V c = v(0, .262f, .132f + deep);
    float d = box(sub(p, c), v(w, .208f, deep), .040f), out = p.z - c.z, h = 0;
    d -= .010f * ss(.10f, .0f, fabsf(p.y - .22f)) * ss(.10f, .02f, m.x) * ss(0, .04f, out);
    if (d < .03f) {
      h += .0050f * folds(v(p.x, p.y, p.z), 6, 9, 2.0f, 51) * ss(.0f, .03f, d + .03f);
      float lid = p.y - .388f + .22f * (out - .03f), pocket = fmaxf(fabsf(p.y - .190f) - .092f, m.x - .086f);
      h += .0060f * ss(-.003f, .003f, lid) + .0050f * ss(.003f, -.003f, pocket) * (out > 0);
      if (fine) {
        h -= .0024f * expf(-powf(pocket / .0018f, 2)) * (out > 0) + .0028f * ss(.0030f, .0014f, fabsf(p.y - .268f)) * ss(.080f, .074f, m.x) * (out > 0);
        for (int i = 0; i < 2; i++) h += .0030f * ss(.0105f, .0090f, fabsf(p.y - (i ? .315f : .130f) - .10f * (m.x - .12f))) * ss(.086f, .092f, m.x);
        h += .0012f * folds(v(p.x, p.y, p.z), 16, 24, 1.8f, 53);
      }
      d -= h;
    }
    if (d < s.d) { s.d = d; s.m = RUCK; s.h = h; }
  }
  // Its shoulder straps, padded, with a thin one across the chest.
  if (p.y > .10f && ja > jb - .02f) {
    float x = .084f + .028f * ss(.42f, .14f, p.y);
    float d = smax(jb - .0135f, fabsf(m.x - x) - .024f, .008f);
    d = fmaxf(fmaxf(d, .150f - p.y), (p.y - .512f) * .8f);
    // From its lower end a thin strap runs back under the arm.
    if (m.x > .10f) d = fminf(d, smax(jb - .0080f, fabsf(p.y - .152f + .16f * p.z) - .0095f, .003f));
    if (p.z > .06f) d = fmaxf(d, .34f - p.y);
    if (p.z < 0) d = fminf(d, smax(jb - .0085f, fabsf(p.y - .345f) - .0085f, .003f) + (m.x > .1f ? 1 : 0));
    float h = fine ? .0014f * ss(.0195f, .0180f, fabsf(m.x - x)) - .0010f * expf(-powf((fabsf(m.x - x) - .0130f) / .0010f, 2)) : 0;
    d -= h;
    if (d < s.d) { s.d = d; s.m = STRAP; s.h = h; }
    if (p.z < 0 && fine) {
      float b = smax(fmaxf(m.x - .019f, fabsf(p.y - .345f) - .0130f), fabsf(jb - .0100f) - .0040f, .002f);
      if (b < s.d) { s.d = b; s.m = BUCKLE; s.h = 0; }
    }
  }
  if (a.t > .47f) {
    float d = smin(hand(a) - .0068f, cone(p.x < 0 ? m : m, add(SH, v(0, 0, 0)), add(SH, v(0, -.001f, 0)), .001f, .001f), .001f);
    float g = smax(sqrtf(a.u * a.u + a.w * a.w) - .0355f, fabsf(a.t - .572f) - .036f, .006f);
    d = smin(d, g, .016f);
    float h = 0;
    if (d < .02f) {
      h += .0020f * folds(v(a.u, a.t, a.w), 14, 34, 1.3f, 45) * ss(.56f, .60f, a.t);
      if (fine) {
        float t = a.t - WRIST;
        if (a.u > 0) h += .0030f * ss(.0165f, .0135f, fabsf(t - .062f)) * ss(.042f, .036f, fabsf(a.w)) - .0014f * expf(-powf((fabsf(a.w) - .0200f) / .0014f, 2)) * ss(.02f, .03f, t);
        h += .0020f * ss(.0100f, .0085f, fabsf(a.t - .585f));
      }
      d -= h;
    }
    if (d < s.d) { s.d = d; s.m = MITT; s.h = h; }
  }
  if (l.t > .60f) {
    float h = .934f - l.t, z = l.w, d = bootAt(l, 0, 0), e = 0;
    if (fine && d < .015f) {
      float tongue = ss(.026f, .021f, fabsf(l.u)) * (z < -.01f);
      e += .0022f * tongue - .0020f * expf(-powf((fabsf(l.u) - .0265f) / .0015f, 2)) * (z < 0) * (h > .05f);
      e += .0028f * tongue * ss(.0034f, .0020f, fabsf(remainderf(h + .5f * z, .026f))) * (h > .06f);
      e -= .0020f * expf(-powf((h - .088f - .30f * (z + .02f)) / .0016f, 2)) * (z > -.12f);
      e += .0030f * ss(.0100f, .0080f, fabsf(h - .150f)) * (z < .02f);
    }
    d -= e;
    if (d < s.d) { s.d = d; s.m = BOOTS; s.h = e; }
    float o = bootAt(l, 1, fine);
    if (o < s.d) { s.d = o; s.m = TREAD; s.h = 0; }
  }
  return s;
}

// ---- helmet and goggles, in head coordinates
static float faceOnly(V m) {
  float d = ellipsoid(m, v(0, .118f, .002f), v(.0800f, .1050f, .0980f));
  d = smin(d, ellipsoid(m, v(0, .050f, -.034f), v(.0600f, .0520f, .0640f)), .05f);
  d = smin(d, ellipsoid(m, v(0, .076f, -.086f), v(.0190f, .0240f, .0240f)), .03f); // the nose, under cloth
  return smin(d, cone(m, v(0, .050f, .004f), v(0, -.030f, .008f), .066f, .078f), .04f);
}
static float goggleShell(V p) {
  V m = v(fabsf(p.x), p.y, p.z);
  return ellipsoid(m, v(0, .118f, -.024f), v(.0950f, .0760f, .0940f));
}
static void goggleEdge(float az, float *lo, float *hi) {
  float a = clampf(fabsf(az) / 1.02f, 0, 1), nose = expf(-powf(az / .19f, 2));
  *hi = .335f - .06f * powf(a, 2) - .20f * powf(a, 9);
  *lo = -.375f + .06f * powf(a, 2) + .25f * powf(a, 7) + .170f * nose;
}
static float goggleMask(V p) {
  V q = sub(p, EYE);
  float r = len(q), az = atan2f(q.x, -q.z), el = asinf(clampf(q.y / r, -1, 1)), lo, hi;
  goggleEdge(az, &lo, &hi);
  return fmaxf(fmaxf(lo - el, el - hi), (fabsf(az) - 1.02f) * .9f) * r;
}
static S snowHelmet(V p, int fine) {
  p = mul(sub(p, SEAT), SCALE);
  V m = v(fabsf(p.x), p.y, p.z);
  S s = {faceOnly(m), FACE, 0};
  if (fine) { s.h = .0022f * folds(v(p.x, p.y, p.z), 10, 30, 1.4f, 33) * ss(.07f, .03f, p.y) - .0014f * expf(-powf((p.y - .058f - .5f * fmaxf(p.z + .05f, 0)) / .0014f, 2)); s.d -= s.h; }
  // The dome, cut high over the brow, low over the ears.
  float d = ellipsoid(m, v(0, .150f, .012f), v(.1110f, .1080f, .1330f));
  d = smin(d, ellipsoid(m, v(.052f, .088f, .022f), v(.0520f, .0520f, .0620f)), .05f); // ears
  float edge = mixf(.052f, .160f, ss(-.030f, -.092f, p.z)) + .020f * ss(.05f, .13f, p.z);
  d = smax(d, edge - p.y, .010f);
  d = smin(d, ellipsoid(m, v(0, .172f, -.104f), v(.0720f, .0110f, .0330f)), .018f); // a short peak
  float h = 0;
  if (d < .02f) {
    float rail = ss(.013f, .009f, fabsf(m.x - .044f - .010f * ss(-.05f, .10f, p.z))) * ss(.16f, .19f, p.y);
    h += .0040f * rail;
    if (fine) {
      for (int i = 0; i < 3; i++) for (int k = 0; k < 2; k++) {
        float x = m.x - (k ? .071f : .018f), z = p.z - (-.050f + .056f * i + .012f * k);
        float slot = smax(fabsf(x) - .0052f, fabsf(z) - .0190f, .004f);
        if (p.y > .19f) { h -= .0085f * ss(.0010f, -.0016f, slot); if (slot < 0) s.m = s.m; }
      }
      h -= .0022f * expf(-powf((p.y - edge - .014f) / .0014f, 2)) * (p.y > .02f);
      h -= .0016f * expf(-powf((p.y - .128f - .10f * p.z) / .0013f, 2)) * ss(-.02f, .02f, p.z);
    }
    d -= h;
  }
  if (d < s.d) { s.d = d; s.m = DOME; s.h = h; }
  if (fine && s.m == DOME) for (int i = 0; i < 3; i++) for (int k = 0; k < 2; k++) {
    float slot = smax(fabsf(m.x - (k ? .071f : .018f)) - .0044f, fabsf(p.z - (-.050f + .056f * i + .012f * k)) - .0182f, .004f);
    if (p.y > .19f && slot < 0) s.m = SLOT;
  }
  // Goggles: a frame round the lens and a wide strap over the shell.
  float g = goggleShell(p), out = goggleMask(p);
  float frame = smax(g - .0030f, out - .0105f, .004f);
  if (fine) frame += .0052f * ss(.0012f, -.0012f, out);
  frame = smax(frame, -(g + .030f), .004f);
  frame = fmaxf(frame, p.z - .020f);
  if (frame < s.d) { s.d = frame; s.m = FRAME; s.h = out < 0 ? -.003f : 0; }
  if (p.z > -.045f) {
    float hug = fminf(ellipsoid(m, v(0, .150f, .012f), v(.1110f, .1080f, .1330f)), smin(ellipsoid(m, v(0, .150f, .012f), v(.1110f, .1080f, .1330f)), ellipsoid(m, v(.052f, .088f, .022f), v(.0520f, .0520f, .0620f)), .05f));
    float b = smax(hug - .0038f, fabsf(p.y - .128f - .10f * p.z) - .0190f, .003f);
    if (fine) b -= .0008f * (fabsf(sinf(p.y * PI / .0030f)) - .4f) * ss(.017f, .015f, fabsf(p.y - .128f - .10f * p.z));
    if (b < s.d) { s.d = b; s.m = BELT; s.h = 0; }
  }
  s.d = smax(s.d, -.034f - p.y, .006f);
  s.d /= SCALE;
  return s;
}
// Colours are linear. A deep, dark, matt cobalt, black trousers, a helmet to match.
static P snowPaint(V p, V n, int part, S s) {
  const V black = {.0120f, .0125f, .0140f}, coal = {.0260f, .0275f, .0310f}, cobalt = {.0042f, .0155f, .0900f}, light = {.0180f, .0700f, .3300f}, white = {.62f, .68f, .74f};
  V m = v(fabsf(p.x), p.y, p.z);
  P o = {black, .82f, 0};
  switch (s.m) {
  case JACKET: {
    float jb = jacketBody(m), ja = jacketArm(m);
    L a = arm(m);
    o.c = cobalt; o.rough = .90f;
    o.c = mul(o.c, .93f + .14f * noise(mul(p, 9)) + .05f * noise(mul(p, 60)));
    if (ja > jb) {
      if (p.z < 0) {
        float zip = fabsf(p.x);
        if (zip < .0050f) { o.c = coal; o.rough = .45f; }
        float c = fabsf((m.x - .092f) * .94f + (p.y - .315f) * .34f), along = fabsf(p.y - .315f);
        if (c < .0032f && along < .060f) { o.c = black; o.rough = .5f; }
        c = fabsf((m.x - .118f) * .86f + (p.y - .005f) * .50f); along = fabsf(p.y - .005f);
        if (c < .0034f && along < .070f) { o.c = black; o.rough = .5f; }
        // His name, small, on the heart side.
        float w = .062f, t = text((p.x + .128f) / w * 1.f, (.276f - p.y) / (w * TH / TW));
        t = text(1 - (p.x + .130f) / w, (.268f - p.y) / (w * TH / TW));
        o.c = lerp(o.c, white, .85f * t * (p.x < -.04f));
      }
      if (p.y < -.142f) o.c = mul(o.c, .72f);
      if (p.y > .575f) { o.c = black; }
    } else {
      if (a.t > .516f && a.t < .545f && a.u > 0) { o.c = black; o.rough = .7f; }
      if (a.u > 0 && p.x < 0 && fabsf(a.w - .010f) < .0028f && fabsf(a.t - .165f) < .048f) { o.c = black; o.rough = .5f; }
    }
    break;
  }
  case PANTS: {
    L l = leg(m);
    o.c = black; o.rough = .86f;
    o.c = mul(o.c, 1.f + .16f * noise(mul(p, 11)));
    float knee = fmaxf(fabsf(l.t - KNEE) - .095f, fabsf(l.u) - .058f);
    if (l.w < -.02f && knee < 0) { o.c = mul(coal, .75f); o.rough = .72f; }
    if (l.t > .800f) { o.c = mul(coal, .8f); o.rough = .6f; }
    break;
  }
  case RUCK: {
    o.c = mul(coal, .72f); o.rough = .78f;
    float w = remainderf(p.x + p.y, .0040f), w2 = remainderf(p.x - p.y, .0040f);
    o.c = mul(o.c, 1.f + .10f * (fabsf(w) + fabsf(w2)) / .0040f);
    float pocket = fmaxf(fabsf(p.y - .190f) - .092f, m.x - .086f);
    if (p.z > .19f && fabsf(p.y - .268f) < .0022f && m.x < .078f) { o.c = cobalt; o.rough = .5f; }
    for (int i = 0; i < 2; i++) if (fabsf(p.y - (i ? .315f : .130f) - .10f * (m.x - .12f)) < .0090f && m.x > .090f) { o.c = black; o.rough = .55f; }
    float wide = .100f, t = text((p.x + wide / 2) / wide, (.338f - p.y) / (wide * TH / TW));
    if (p.z > .19f && pocket > .002f) o.c = lerp(o.c, white, .75f * t);
    break;
  }
  case STRAP: o.c = mul(coal, .85f); o.rough = .75f; break;
  case BUCKLE: o.c = v(.03f, .032f, .036f); o.rough = .35f; break;
  case MITT: {
    L a = arm(m); float t = a.t - WRIST;
    o.c = black; o.rough = a.u > 0 ? .72f : .52f;
    if (a.u > 0 && fabsf(t - .062f) < .0150f && fabsf(a.w) < .039f) { o.c = coal; o.rough = .5f; }
    if (fabsf(a.t - .585f) < .0090f) o.c = mul(cobalt, .9f);
    break;
  }
  case BOOTS: {
    L l = leg(m); float h = .934f - l.t, z = l.w;
    o.c = mul(coal, .7f); o.rough = .62f;
    if (h < .088f + .30f * (z + .02f) && z > -.12f) { o.c = black; o.rough = .5f; }
    if (fabsf(l.u) < .024f && z < -.01f && h > .06f && fabsf(remainderf(h + .5f * z, .026f)) < .0026f) { o.c = v(.10f, .11f, .12f); o.rough = .6f; }
    break;
  }
  case TREAD: o.c = mul(coal, .8f); o.rough = .9f; break;
  case DOME: {
    V q = mul(sub(p, SEAT), SCALE);
    o.c = mul(cobalt, 1.02f); o.rough = .62f;
    float edge = mixf(.052f, .160f, ss(-.030f, -.092f, q.z)) + .020f * ss(.05f, .13f, q.z);
    if (q.y < edge + .0135f) { o.c = black; o.rough = .75f; }
    float a = fabsf(q.x);
    if (q.y > .19f && a < .034f) o.c = mul(o.c, .80f);
    break;
  }
  case SLOT: o.c = v(.004f, .004f, .005f); o.rough = .95f; break;
  case FACE: o.c = mul(black, .9f); o.rough = .92f; break;
  case FRAME: o.c = v(.010f, .011f, .013f); o.rough = .40f; break;
  case BELT: {
    V q = mul(sub(p, SEAT), SCALE);
    float y = q.y - .128f - .10f * q.z;
    o.c = black; o.rough = .72f;
    if (fabsf(fabsf(y) - .0135f) < .0016f) o.c = mul(light, .8f);
    float side = atan2f(q.x, q.z), w = .62f;
    o.c = lerp(o.c, white, .8f * text((side + w / 2) / w, (.0085f - y) / .017f));
    break;
  }
  }
  return o;
}
