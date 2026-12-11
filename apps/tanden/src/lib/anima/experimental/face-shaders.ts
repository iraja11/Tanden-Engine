export const vertexSource = `
attribute vec3 position, normal;
attribute vec4 uv01, uv23, uv45, uv67, uv89, uvAB;
varying vec4 tex01, tex23, tex45, tex67, tex89, texAB, surface;
void main() {
  tex01=uv01; tex23=uv23; tex45=uv45; tex67=uv67; tex89=uv89; texAB=uvAB;
  float light = dot(normalize(normal + vec3(0.,0.,.00001)), normalize(vec3(-.35,.45,1.)));
  surface = vec4(uv01.xy, light, position.z);
  gl_Position = vec4(position.xy, -position.z * .5, 1.);
}`;

export const fragmentSource = `
precision mediump float;
varying vec4 tex01, tex23, tex45, tex67, tex89, texAB, surface;
uniform sampler2D atlas, articulation;
uniform vec4 emotions, speechA, eyes;
uniform vec2 speechB, lids, gaze;
uniform float time, pupil, thinking, crying, motion;
float maskAt(vec2 p, vec2 c, vec2 r) { return 1. - smoothstep(.55, 1.1, length((p-c)/r)); }
vec3 expression(vec2 p, vec2 tile) { return texture2D(atlas, (clamp(p, .001, .999)+tile)/vec2(3.,2.)).rgb; }
vec3 phoneme(vec2 p, vec2 tile) { return texture2D(articulation, (clamp(p,.001,.999)+tile)/vec2(3.,2.)).rgb; }
void main() {
  vec2 uv = surface.xy;
  float face = maskAt(uv,vec2(.51,.46),vec2(.25,.29));
  float mouth = maskAt(uv,vec2(.515,.572),vec2(.14,.115));
  float leftEye = maskAt(uv,eyes.xy,vec2(.052,.021));
  float rightEye = maskAt(uv,eyes.zw,vec2(.052,.021));
  vec2 center = uv.x < .52 ? eyes.xy : eyes.zw;
  vec2 offset = (gaze * vec2(.012,.006) + (uv-center)*(pupil-1.)*.23) * (leftEye*(1.-lids.x)+rightEye*(1.-lids.y));
  vec4 e = emotions * face;
  vec3 color = expression(tex01.xy-offset,vec2(0.,0.)) * (1.-dot(e,vec4(1.)))
    + expression(tex23.xy-offset,vec2(2.,0.))*e.x
    + expression(tex01.zw-offset,vec2(1.,0.))*e.y
    + expression(tex23.zw-offset,vec2(0.,1.))*e.z
    + expression(tex45.xy-offset,vec2(1.,1.))*e.w;
  float blink = max(maskAt(uv,eyes.xy,vec2(.095,.068))*lids.x,maskAt(uv,eyes.zw,vec2(.095,.068))*lids.y);
  color = mix(color,expression(tex45.zw,vec2(2.,1.)),blink);
  float total = dot(speechA,vec4(1.))+dot(speechB,vec2(1.));
  if (total > .001) {
    vec3 spoken = phoneme(tex67.xy,vec2(0.,0.))*speechA.x + phoneme(tex67.zw,vec2(1.,0.))*speechA.y
      + phoneme(tex89.xy,vec2(2.,0.))*speechA.z + phoneme(tex89.zw,vec2(0.,1.))*speechA.w
      + phoneme(texAB.xy,vec2(1.,1.))*speechB.x + phoneme(texAB.zw,vec2(2.,1.))*speechB.y;
    color = mix(color, spoken / total, mouth*clamp(total/.55,0.,1.));
  }
  color *= .92 + .1 * surface.z;
  // Reflexo dos olhos e luz da íris acompanham a mira dentro da pálpebra.
  vec2 glint = center + gaze*vec2(.01,.005) + vec2(-.007,-.004);
  float sparkle = exp(-dot((uv-glint)/vec2(.0022,.002),(uv-glint)/vec2(.0022,.002)));
  color += vec3(.65,.7,.72)*sparkle*(1.-blink)*motion;
  float implant = exp(-dot((uv-eyes.zw-gaze*vec2(.01,.005))/vec2(.011,.011),(uv-eyes.zw-gaze*vec2(.01,.005))/vec2(.011,.011)));
  color += vec3(.3,.015,.055)*implant*(1.-lids.y)*(.3+thinking*.4);
  float tear = exp(-pow((uv.x-eyes.x+.012)*180.,2.)) * maskAt(uv,eyes.xy+vec2(-.012,.1),vec2(.03,.12));
  color *= 1.-tear*crying*.4;
  gl_FragColor=vec4(color,1.);
}`;
