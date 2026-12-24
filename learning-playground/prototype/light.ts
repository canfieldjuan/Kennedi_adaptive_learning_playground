// Each Blender part indexes one of ten paints. Instancing selects the row.
import { colors } from './game';
export const paints = [
  ['#54fbe2', '#006383'],
  ['#fca1ff', '#5332a3'],
  ['#ffe855', '#c43922'],
  ['#ffb1b2', '#b02166'],
  ['#e2ff61', '#20906b'],
  ['#5cf5ff', '#4240b5'],
  ['#ff5f28', '#571252'],
  ['#7cbc45', '#166855'],
  ['#47c9a4', '#08546b'],
  ['#84aacc', '#293955'],
  ['#fcf899', '#bb4a00'],
].map(([light, dark], i) => [
  colors[i] ?? ['#ab294c', '#498e49', '#129679', '#476786', '#ffcd2a'][i - 6],
  light,
  dark,
  '#fff0b0',
  ['#ffbf26', '#ffe3ff', '#fff9af', '#ffce42', '#38eddb', '#aafaff'][i] ?? '#ffbf26',
  '#fffdf4',
  '#180f36',
  '#254166',
  '#ff879c',
  '#ff8030',
]);
// Alternate rows give each playable skin a distinct dorsal marking.
export const stripes = paints
  .slice(0, 6)
  .map((row, i) => [
    ['#10b3ad', '#ce64ef', '#f05618', '#ffabb2', '#42c977', '#4a46a8'][i],
    ['#b8ffed', '#ffd0ff', '#ffbf36', '#ffe7df', '#d0ff42', '#76d6ff'][i],
    ...row.slice(2),
  ]);
paints.push(...stripes);

export const model = {
  vertexSource: `
    precision highp float;
    attribute vec3 position, normal;
    attribute vec4 color, world0, world1, world2, world3;
    attribute float paint;
    uniform mat4 viewProjection;
    uniform sampler2D palette;
    varying vec3 N, pigment;
    varying float shine;
    void main(){
      mat4 m=mat4(world0,world1,world2,world3);
      N=normalize(mat3(m)*normal);
      float slot=floor(color.r*16.+.5);
      pigment=texture2D(palette,vec2((slot+.5)/10.,(paint+.5)/${paints.length}.0)).rgb;
      shine=slot==6.?0.10:slot==4.?.72:.4;
      gl_Position=viewProjection*m*vec4(position,1.);
    }`,
  fragmentSource: `
    precision highp float;
    varying vec3 N, pigment;
    varying float shine;
    uniform vec3 eye;
    void main(){
      vec3 n=normalize(N), l=normalize(vec3(-.52,.85,-.42));
      float d=max(0.,dot(n,l)*.76+.24);
      float spec=pow(max(dot(n,normalize(l+eye)),0.),37.);
      float edge=pow(1.-max(0.,dot(n,eye)),3.);
      vec3 c=pigment*mix(vec3(.39,.42,.66),vec3(1.17,1.11,1.045),d);
      c+=vec3(.38,.96,1.)*max(0.,n.z)*edge*.39;
      c+=shine*(spec+.18*edge);
      gl_FragColor=vec4(c,1.);
    }`,
};

export const pool = {
  vertexSource: `
    precision highp float;
    attribute vec3 position;
    uniform mat4 worldViewProjection;
    varying vec2 p;
    void main(){p=position.xz;gl_Position=worldViewProjection*vec4(position,1.);}`,
  fragmentSource: `
    precision highp float;
    varying vec2 p;
    uniform vec2 focus, extent;
    uniform float time, showdown;
    float hash(vec2 q){return fract(sin(dot(mod(q,289.),vec2(41.31,73.57)))*4375.54);}
    float noise(vec2 p){
      vec2 q=floor(p),t=fract(p);t=t*t*(3.-2.*t);
      return mix(mix(hash(q),hash(q+vec2(1.,0.)),t.x),
        mix(hash(q+vec2(0.,1.)),hash(q+1.),t.x),t.y);
    }
    void main(){
      vec2 a=(p-focus)/extent;
      vec2 w=p+vec2(.23*sin(p.y*1.7+time),.28*cos(p.x+time));
      float wave=noise(.52*w)+.32*noise(1.48*w)+.09*noise(w*5.);
      float rim=clamp(dot(a,a)*.48,0.,1.);
      vec3 c=mix(vec3(.013,.13,.27),vec3(.015,.65,.64),.45*wave+.57-rim*.79);
      float caustic=abs(noise(w*1.4+wave)+.28*noise(w*2.1)-.65);
      c+=vec3(.12,.53,.48)*(.23*(1.-smoothstep(0.,.06,caustic))+.1*(1.-smoothstep(0.,.16,caustic)))*(1.-rim);
      c+=vec3(.026,.055,.051)*sin(p.x*1.45+p.y*.6+wave*1.52);
      vec3 night=mix(vec3(.12,.05,.28),vec3(.46,.16,.48),wave*.6-rim*.25);
      night+=vec3(.09,.35,.55)*(1.-smoothstep(-.88,.34,a.x));
      night+=vec3(.63,.21,.025)*smoothstep(-.14,.74,a.x);
      float rays=sin(atan(a.y,a.x+.0001)*27.+time*.32);
      night+=vec3(.08,.05,.11)*smoothstep(.2,1.,rays)*min(1.,dot(a,a));
      gl_FragColor=vec4(mix(c,night,showdown),1.);
    }`,
};

// Flat translucent effects share one draw call. Radius follows world scale.
export const decals = {
  vertexSource: `
    precision highp float;
    attribute vec3 position;
    attribute vec4 world0, world1, world2, world3;
    attribute float paint;
    uniform mat4 viewProjection;
    varying vec2 pt;
    varying float kind;
    void main(){
      pt=position.xz;kind=paint;
      gl_Position=viewProjection*mat4(world0,world1,world2,world3)*vec4(position,1.);
    }`,
  fragmentSource: `
    precision highp float;
    varying vec2 pt;
    varying float kind;
    void main(){
      float r=length(pt);
      vec3 col=vec3(.01,.06,.19);
      float a=.48*(1.-smoothstep(.12,1.,r));
      if(kind==1.){col=vec3(1.,.96,.42);a=.7*pow(max(0.,1.-r),2.);}
      if(kind==2.){
        float ridge=.73+.17*pow(.5+.5*cos(atan(pt.y,pt.x+.0001)*10.),4.);
        col=vec3(1.,.16,.12);
        a=.97*(1.-smoothstep(.0,.115,abs(ridge-r)));
      }
      if(kind==3.){col=vec3(.9,1.,.72);a=.67*(1.-smoothstep(0.,.033,abs(.87-r)));}
      if(kind==4.){col=vec3(.0,.29,.29);a=.54*(1.-smoothstep(0.,.044,abs(.87-r)));}
      gl_FragColor=vec4(col,a);
    }`,
};
