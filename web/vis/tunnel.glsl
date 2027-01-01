// Tunnel: the waveform wrapped round the walls of a tube.
void mainImage(out vec4 o, vec2 f) {
  vec2 p = (2. * f - iResolution.xy) / iResolution.y; p += .18 * vec2(sin(iTime * .4), cos(iTime * .31)); float r = length(p) + .001, a = atan(p.y, p.x) / 6.2831 + .5;
  float z = .45 / r + iTime * (.5 + .2 * iLevel), w = iWave(fract(a * 2.)) * .5; float s = iSpectrum(abs(fract(a * 2. + .25) * 2. - 1.) * .6);
  float ring = smoothstep(.12 + .2 * s, .0, abs(fract(z * 2. + w) - .5) - .02), rib = smoothstep(.06, .0, abs(fract(a * 16.) - .5) - .01);
  vec3 c = mix(iDeep, iTint, ring * (.35 + .9 * s)) + rib * iTint * .3 * iMid + vec3(1., .9, .85) * iBeat * .25 * ring; o = vec4(c * smoothstep(.0, .55, r) * (1.1 + .5 * iBass), 1);
}
