// Bloom: a rose that opens with the bass. Each petal follows its own part of the spectrum.
void mainImage(out vec4 o, vec2 f) {
  vec2 p = (2. * f - iResolution.xy) / iResolution.y; float a = atan(p.y, p.x), r = length(p); vec3 c = iDeep * (1. - .4 * r);
  for (int i = 0; i < 7; i++) {
    float k = float(i), n = 3. + k, s = iSpectrum(.02 + k * .07), sp = a + iTime * (.05 + .02 * k) * (mod(k, 2.) * 2. - 1.);
    float e = (.16 + k * .11) * (1. + .55 * s + .12 * iBeat) * (1. + .22 * cos(n * sp + sin(iTime * .3 + k)));
    float d = abs(r - e); c += mix(iTint, vec3(1., .93, .9), k / 9.) * (.0055 + .012 * s) / (d + .006) * (.45 + .1 * k);
  }
  c += iTint * .35 * iBeat * exp(-r * 5.); o = vec4(1. - exp(-c * 1.15), 1);
}
