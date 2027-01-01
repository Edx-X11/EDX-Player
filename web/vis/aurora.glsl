// Aurora: curtains of light over dark hills. Highs make them flicker, lows make them tall.
float h1(float n) { return fract(sin(n) * 43758.5453); } float ns(float x) { float i = floor(x), t = fract(x); t = t * t * (3. - 2. * t); return mix(h1(i), h1(i + 1.), t); }
float fb(float x) { return ns(x) * .55 + ns(x * 2.1) * .3 + ns(x * 4.3) * .15; }
void mainImage(out vec4 o, vec2 f) {
  vec2 u = f / iResolution.xy; float asp = iResolution.x / iResolution.y, x = u.x * asp; vec3 c = mix(iDeep * .5 + vec3(0., .01, .03), iDeep, u.y);
  float st = h1(dot(floor(f / 2.), vec2(12.99, 78.23))); c += step(.9975, st) * (.3 + .7 * ns(iTime * 2. + st * 90.)) * u.y;
  for (int i = 0; i < 4; i++) { float k = float(i), b = .38 + .09 * k + .16 * fb(x * 1.3 + iTime * .12 + k * 7.) - .05, tall = (.16 + .34 * iBass) * (.6 + .7 * fb(x * 3. + k * 3. - iTime * .2)), d = u.y - b; float v = d > 0. ? exp(-d / tall) : exp(d * 60.); float rays = .55 + .45 * fb(x * 26. + k * 11. + iTime * (.6 + iTreble)); c += v * rays * mix(mix(vec3(.3, .95, .65), iTint, .45 + .15 * k), iTint, clamp(d * 3., 0., 1.)) * (.26 + .5 * iSpectrum(.03 + .09 * k)); }
  float hill = .17 + .1 * fb(x * 1.7 + 3.) + .03 * fb(x * 9.); c = mix(c, iDeep * .35, smoothstep(.004, -.004, u.y - hill)); o = vec4(c, 1);
}
