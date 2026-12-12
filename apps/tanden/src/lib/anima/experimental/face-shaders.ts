import { EXPRESSION_SPLIT } from './face-geometry';

/** A personagem: malha deformada, recortada pela silhueta e reiluminada pela pose. */
export const vertexSource = `
attribute vec4 position;
attribute vec4 uv01, uv23, uv45, uv67, uv89, uvAB;
varying vec4 tex01, tex23, tex45, tex67, tex89, texAB;
varying vec2 surface;
void main() {
  tex01=uv01; tex23=uv23; tex45=uv45; tex67=uv67; tex89=uv89; texAB=uvAB;
  surface = vec2(position.w, position.z);
  gl_Position = vec4(position.xy, position.z * 2. - 1., 1.);
}`;

export const fragmentSource = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
// Gaussiana com expoente limitado: em mediump (fp16 em algumas GPUs) o
// quadrado de uma distância grande estoura e exp(-inf) vira lixo.
float bell(vec2 d) { return exp(-min(dot(d, d), 40.)); }
varying vec4 tex01, tex23, tex45, tex67, tex89, texAB;
varying vec2 surface;
uniform sampler2D atlas, articulation, matte;
uniform vec4 emotionsEyes, emotionsMouth, speechA, eyes, traits;
uniform vec2 speechB, lids, gaze, resolution, lidArc;
uniform vec4 lidCornersL, lidCornersR, lidShapeL, lidShapeR;
uniform float time, pupil, thinking, crying, motion, glow, atmosphere;
float maskAt(vec2 p, vec2 c, vec2 r) { return 1. - smoothstep(.55, 1.1, length((p-c)/r)); }
vec3 expression(vec2 p, vec2 tile) { return texture2D(atlas, (clamp(p, .001, .999)+tile)/vec2(3.,2.)).rgb; }
vec3 phoneme(vec2 p, vec2 tile) { return texture2D(articulation, (clamp(p,.001,.999)+tile)/vec2(3.,2.)).rgb; }
/**
 * Pálpebra que desce: entre o arco aberto de cima e a linha atual, mostra a pele
 * da arte de olhos fechados logo acima dos cílios (os cílios vão na borda); a de
 * baixo sobe do mesmo jeito. Com b = 1 as duas linhas se encontram nos cílios
 * fechados e o resultado é exatamente a arte de olhos fechados.
 * Devolve (cobertura, y para amostrar a arte fechada, sombra no globo ocular).
 */
vec3 eyelid(vec2 p, vec4 c, vec4 sh, float arc, float b) {
  float t = (p.x - c.x) / (c.z - c.x);
  if (b < .001 || t <= 0. || t >= 1.) return vec3(0.);
  float s = t * 2. - 1., bow = 1. - s * s;
  float mid = mix(c.y, c.w, t);
  float up = mid - sh.x * bow, low = mid + sh.y * bow;
  float lash = mix(sh.z, sh.w, t) - arc * bow;
  float upLine = mix(up, lash, b), lowLine = mix(low, lash, b);
  float f = .0016;
  float top = smoothstep(up - f, up + f, p.y) * (1. - smoothstep(upLine - f, upLine + f, p.y));
  float bottom = smoothstep(lowLine - f, lowLine + f, p.y) * (1. - smoothstep(low - f, low + f, p.y));
  float sampleY = top >= bottom ? lash - (upLine - p.y) : lash + (p.y - lowLine);
  // Sombra da pálpebra sobre o olho, logo abaixo da borda que desce.
  float below = (p.y - upLine) / .006;
  float shadow = below > 0. && p.y < lowLine ? exp(-below * below) * smoothstep(0., .2, b) : 0.;
  return vec3(max(top, bottom), sampleY, shadow);
}

void main() {
  vec2 uv = tex01.xy;
  float alpha = texture2D(matte, uv).r;
  if (alpha < .004) discard;
  float face = maskAt(uv,vec2(.51,.46),vec2(.25,.29));
  float mouth = maskAt(uv,vec2(.515,.572),vec2(.14,.115));
  float leftEye = maskAt(uv,eyes.xy,vec2(.052,.021));
  float rightEye = maskAt(uv,eyes.zw,vec2(.052,.021));
  vec2 center = uv.x < .52 ? eyes.xy : eyes.zw;
  vec2 offset = (gaze * vec2(.012,.006) + (uv-center)*(pupil-1.)*.23) * (leftEye*(1.-lids.x)+rightEye*(1.-lids.y));
  // Os olhos mudam antes da boca: cada metade do rosto tem seu tempo.
  float upper = 1. - smoothstep(${(EXPRESSION_SPLIT - .04).toFixed(4)}, ${(EXPRESSION_SPLIT + .04).toFixed(4)}, uv.y);
  float smirk = abs(traits.x)*.46*clamp(.5+(uv.x-.515)*sign(traits.x)*18.,0.,1.)*(1.-upper);
  vec4 e = max(mix(emotionsMouth, emotionsEyes, upper), 0.) + vec4(smirk,0.,0.,0.);
  e = e / max(1.,dot(e,vec4(1.))) * face;
  vec3 color = expression(tex01.xy-offset,vec2(0.,0.)) * (1.-dot(e,vec4(1.)))
    + expression(tex23.xy-offset,vec2(2.,0.))*e.x
    + expression(tex01.zw-offset,vec2(1.,0.))*e.y
    + expression(tex23.zw-offset,vec2(0.,1.))*e.z
    + expression(tex45.xy-offset,vec2(1.,1.))*e.w;
  vec3 lidL = eyelid(uv, lidCornersL, lidShapeL, lidArc.x, lids.x);
  vec3 lidR = eyelid(uv, lidCornersR, lidShapeR, lidArc.y, lids.y);
  vec3 lid = lidL.x >= lidR.x ? lidL : lidR;
  color = mix(color, expression(vec2(uv.x, lid.y), vec2(2.,1.)), lid.x);
  color *= 1. - max(lidL.z, lidR.z) * .38;
  // A pele em volta (dobra, sombra) só passa para a arte fechada no fim do gesto.
  float blink = max(maskAt(uv,eyes.xy,vec2(.095,.068))*smoothstep(.55,1.,lids.x),maskAt(uv,eyes.zw,vec2(.095,.068))*smoothstep(.55,1.,lids.y));
  color = mix(color,expression(uv,vec2(2.,1.)),blink*(1.-lid.x));
  blink = max(blink, lid.x);
  float total = dot(speechA,vec4(1.))+dot(speechB,vec2(1.));
  if (total > .001) {
    vec3 spoken = phoneme(tex67.xy,vec2(0.,0.))*speechA.x + phoneme(tex67.zw,vec2(1.,0.))*speechA.y
      + phoneme(tex89.xy,vec2(2.,0.))*speechA.z + phoneme(tex89.zw,vec2(0.,1.))*speechA.w
      + phoneme(texAB.xy,vec2(1.,1.))*speechB.x + phoneme(texAB.zw,vec2(2.,1.))*speechB.y;
    color = mix(color, spoken / total, mouth*clamp(total/.55,0.,1.));
  }
  // A luz pintada fica; só a mudança de orientação da superfície clareia ou
  // escurece (o lado que vira para a luz acende, o outro cai na sombra).
  float lightShift = clamp(surface.x, -.3, .3);
  color *= 1. + lightShift * (lightShift > 0. ? .5 : .95);
  // A cor das bochechas acompanha o calor da atuação.
  float cheeks = maskAt(uv,vec2(.385,.51),vec2(.075,.045)) + maskAt(uv,vec2(.645,.51),vec2(.075,.045));
  color = mix(color,color*vec3(1.16,.82,.86),cheeks*traits.z*.32);
  // Luz de recorte vinho na silhueta e sombra suave durante o olhar ameaçador.
  float edge = 1. - smoothstep(.35, 1., alpha);
  float depthOfRig = ((.5 - surface.y) / .8 - .07) / .62;
  float rim = pow(clamp(1.-depthOfRig,0.,1.),2.)*face + edge*.6;
  color += vec3(.12,.019,.045)*rim*(.25+glow)*atmosphere;
  color *= 1.-traits.w*.1*maskAt(uv,vec2(.5,.33),vec2(.26,.14));
  // Reflexo dos olhos e luz da íris acompanham a mira dentro da pálpebra.
  vec2 glint = center + gaze*vec2(.01,.005) + vec2(-.007,-.004);
  float sparkle = bell((uv-glint)/vec2(.0022,.002));
  color += vec3(.65,.7,.72)*sparkle*(1.-blink)*motion;
  float implant = bell((uv-eyes.zw-gaze*vec2(.01,.005))/.011);
  color += vec3(.3,.015,.055)*implant*(1.-lids.y)*(.3+thinking*.4+glow*.65);
  // x*x em vez de pow(x, 2.): pow com base negativa é indefinido em GLSL.
  float tearX = (uv.x-eyes.x+.012)*180.;
  float tear = bell(vec2(tearX, 0.)) * maskAt(uv,eyes.xy+vec2(-.012,.1),vec2(.03,.12));
  color *= 1.-tear*crying*.4;
  vec2 screen = gl_FragCoord.xy / max(resolution,vec2(1.));
  vec3 ambient = vec3(.12,.019,.05)*exp(-length((screen-vec2(.12,.68))/vec2(.22,.55)));
  ambient += vec3(.025,.045,.09)*exp(-length((screen-vec2(.91,.4))/vec2(.16,.5)));
  color += ambient*(.4+glow*.35)*atmosphere;
  gl_FragColor=vec4(color*alpha, alpha);
}`;

/** O fundo fica parado: é ele que denuncia que a personagem se move de verdade. */
export const backgroundVertex = `
attribute vec2 corner;
varying vec2 screen;
void main() { screen = corner * .5 + .5; gl_Position = vec4(corner, 0., 1.); }`;

export const backgroundFragment = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
// Gaussiana com expoente limitado: em mediump (fp16 em algumas GPUs) o
// quadrado de uma distância grande estoura e exp(-inf) vira lixo.
float bell(vec2 d) { return exp(-min(dot(d, d), 40.)); }
varying vec2 screen;
uniform sampler2D plate;
uniform float time, motion, glow, atmosphere;
uniform vec2 drift;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  // Mesmo enquadramento da malha (ampliação de 2,04 em torno do centro).
  vec2 cell = vec2(.5 + (screen.x * 2. - 1.) / 2.04, .5 - (screen.y * 2. - 1.) / 2.04);
  vec3 color = texture2D(plate, cell + drift).rgb;
  float clock = time * motion;
  // Poeira luminosa em profundidades diferentes, atrás da personagem.
  float dust = 0.;
  for (int i=0; i<11; i++) {
    float n = float(i);
    vec2 point = vec2(fract(n*.618+.09+sin(clock*.11+n*2.)*.035), fract(n*.381+clock*(.009+n*.0008)));
    point += drift * (1. + n * .12);
    vec2 delta = (screen-point)/(.002+n*.00035);
    dust += bell(delta)*(.4+.15*sin(clock*.6+n));
  }
  vec3 ambient = vec3(.12,.019,.05)*exp(-length((screen-vec2(.12,.68))/vec2(.22,.55)));
  ambient += vec3(.025,.045,.09)*exp(-length((screen-vec2(.91,.4))/vec2(.16,.5)));
  color += (ambient*(.65+glow*.5)+dust*vec3(.7,.32,.4))*atmosphere;
  // Granulação de filme bem leve, para o fundo limpo não parecer liso demais.
  color += (hash(gl_FragCoord.xy + floor(clock * 24.)) - .5) * .012;
  gl_FragColor = vec4(color, 1.);
}`;
