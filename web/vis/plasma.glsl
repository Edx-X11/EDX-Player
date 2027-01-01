// Copper bars: the demo-scene classic, with a bar for each octave.
void mainImage(out vec4 o, vec2 f) {
  vec2 u = f / iResolution.xy; vec3 c = iDeep * (.6 + .4 * u.y);
  for (int i = 0; i < 9; i++) { float k = float(i), s = iSpectrum(.01 * exp2(k * .62)), y = .5 + .38 * sin(iTime * (.5 + .05 * k) + k * .62 + u.x * .5 * iMid) , h = .018 + .05 * s, d = (u.y - y) / h; if (abs(d) < 1.) { float m = sqrt(1. - d * d); vec3 b = .5 + .5 * cos(6.283 * (k / 9. + vec3(0., .12, .24)) + iTime * .1); c = mix(iTint, b, .35) * m * (.5 + s) + pow(m, 24.) * .6; } }
  float q = iWave(u.x) * .2; c += iTint * .004 / (abs(u.y - .5 - q) + .003) * .6; o = vec4(c * (.94 + .06 * sin(f.y * 3.1416)), 1);
}
