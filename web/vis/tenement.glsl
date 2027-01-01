// Tenement lights: a tower block where each window is a piece of the spectrum, in the rain.
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void mainImage(out vec4 o, vec2 f) {
  vec2 u = f / iResolution.xy; float asp = iResolution.x / iResolution.y; vec3 c = mix(iDeep * 1.6 + iTint * .06, iDeep * .6, u.y) + iTint * .1 * iBass * (1. - u.y);
  for (int L = 0; L < 3; L++) { float l = float(L), sc = 5. - l * 1.1; vec2 q = vec2(u.x * asp * sc + l * 3.7 + iTime * .015 * (l + 1.), u.y * sc); float b = floor(q.x), top = (1.3 + 2.4 * h2(vec2(b, l))) * (1. - .12 * l); float w = fract(q.x);
    if (q.y < top && w > .04 && w < .96) { vec3 wall = iDeep * (.75 - .2 * l); vec2 g = vec2(w * 7., q.y * 8.), id = floor(g), e = fract(g); float s = iSpectrum(.01 + .5 * fract((id.x + b * 7.) / 23.)), on = step(1. - clamp(s * 1.25 - .1, 0., .96), h2(id + b * 13. + l)); float win = step(.22, e.x) * step(e.x, .8) * step(.25, e.y) * step(e.y, .78); vec3 lamp = mix(iTint, vec3(1., .78, .45), h2(id * 1.7 + b)); c = wall + win * (lamp * on * (.55 + .5 * s) + .015) ; } }
  for (int i = 0; i < 2; i++) { float k = float(i); vec2 r = vec2(u.x * asp * (38. + 20. * k) + u.y * 2., u.y * (2. + k) + iTime * (2.4 + k)); float d = h2(floor(r)); c += step(.93, d) * smoothstep(.06, 0., abs(fract(r.x) - .5)) * fract(r.y) * .09 * (1. + iTreble); } o = vec4(c, 1);
}
