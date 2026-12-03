
{
const T=THREE,$=s=>document.querySelector(s),cv=$('#gl');
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t,seg=(p,a,b)=>clamp((p-a)/(b-a));
const ss=t=>t*t*(3-2*t),eio=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,eo=t=>1-Math.pow(1-t,3),bump=t=>Math.sin(Math.PI*clamp(t));
const back=t=>{t=clamp(t);const c=1.9;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2)};
const col=h=>new T.Color(h).convertSRGBToLinear();
let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;

// ---------------------------------------------------------------- beats
const BEATS=[
 {id:'boring',dur:.1,hold:1e9,page:''},{id:'cover',dur:7,hold:4,page:'0'},
 {id:'say',dur:5,hold:3,page:'1'},{id:'ripple',dur:7,hold:2.5,page:'1'},{id:'who',dur:1.5,hold:5.5,page:'1'},
 {id:'draw',dur:8,hold:2,page:'2'},{id:'fill',dur:6.5,hold:3,page:'2'},
 {id:'canvas',dur:13,hold:2,page:'3'},
 {id:'hundred',dur:5.5,hold:3,page:'4'},{id:'pick',dur:6,hold:3.5,page:'4'},
 {id:'three',dur:6,hold:7,page:'5'},
 {id:'edit',dur:11,hold:3,page:'6'},
 {id:'check',dur:7,hold:3,page:'7'},{id:'ship',dur:7.5,hold:3,page:'7'},
 {id:'next',dur:2,hold:11,page:'8'},{id:'end',dur:4,hold:1e9,page:'9'}];
const NB=BEATS.length,p=new Array(NB).fill(0);p[0]=1;
let cur=0,holdT=0,playing=true,started=false,clock=0;

// ---------------------------------------------------------------- renderer + post
let renderer;
try{renderer=new T.WebGLRenderer({canvas:cv,antialias:false,powerPreference:'high-performance'})}catch(e){}
if(!renderer){const f=document.createElement('div');f.id='fail';f.textContent='這台裝置無法顯示 3D 場景，請改用電腦上的 Chrome 或 Edge 開啟。';document.body.appendChild(f);throw new Error('no webgl')}
const gl2=renderer.capabilities.isWebGL2;
const hdr=gl2&&!!renderer.extensions.get('EXT_color_buffer_float');
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.autoClear=true;
const small=()=>innerWidth<760;
let W=2,H=2,scale=1;
const tri=new T.BufferGeometry();tri.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
const ocam=new T.Camera();
function Pass(frag,uniforms){
  const m=new T.ShaderMaterial({vertexShader:'varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'precision highp float;varying vec2 vUv;'+frag,uniforms,depthTest:false,depthWrite:false});
  const me=new T.Mesh(tri,m);me.frustumCulled=false;const sc=new T.Scene();sc.add(me);
  return{u:m.uniforms,render(rt){renderer.setRenderTarget(rt||null);renderer.render(sc,ocam)}};
}
const rtOpt={type:hdr?T.HalfFloatType:T.UnsignedByteType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false};
const rtScene=new T.WebGLRenderTarget(2,2,Object.assign({},rtOpt,{depthBuffer:true}));
rtScene.depthTexture=new T.DepthTexture(2,2);rtScene.depthTexture.type=T.UnsignedIntType;
const rtDof=new T.WebGLRenderTarget(2,2,rtOpt),rtB=[];for(let i=0;i<6;i++)rtB.push(new T.WebGLRenderTarget(2,2,rtOpt));
const rtU=[];for(let i=0;i<5;i++)rtU.push(new T.WebGLRenderTarget(2,2,rtOpt));
const pDof=Pass(`uniform sampler2D tC,tD;uniform vec2 uPx;uniform float uNear,uFar,uFocus,uAp;
 float vz(vec2 uv){float z=texture2D(tD,uv).x*2.-1.;return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear));}
 float coc(float z){return clamp(uAp*abs(z-uFocus)/max(z,.01),0.,1.);}
 void main(){float c=coc(vz(vUv));vec3 acc=texture2D(tC,vUv).rgb;float ws=1.;
  if(c>.004){for(int i=0;i<28;i++){float fi=float(i);float r=sqrt((fi+.5)/28.);float a=fi*2.39996323;
    vec2 uv=vUv+vec2(cos(a),sin(a))*r*c*uPx*46.;float cs=coc(vz(uv));float w=clamp(cs/c,.06,1.);acc+=texture2D(tC,uv).rgb*w;ws+=w;}}
  gl_FragColor=vec4(acc/ws,1.);}`,{tC:{value:null},tD:{value:null},uPx:{value:new T.Vector2()},uNear:{value:.5},uFar:{value:400},uFocus:{value:20},uAp:{value:0}});
const pDown=Pass(`uniform sampler2D tA;uniform vec2 uPx;uniform float uThr;
 vec3 s(vec2 o){vec3 c=texture2D(tA,vUv+o*uPx).rgb;if(uThr>0.){float l=max(c.r,max(c.g,c.b));c*=max(0.,l-uThr)/max(l,1e-4);}return c;}
 void main(){gl_FragColor=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.25,1.);}`,{tA:{value:null},uPx:{value:new T.Vector2()},uThr:{value:0}});
const pUp=Pass(`uniform sampler2D tA,tB;uniform vec2 uPx;
 void main(){vec3 c=vec3(0.);c+=texture2D(tA,vUv+vec2(-1,-1)*uPx).rgb+texture2D(tA,vUv+vec2(1,-1)*uPx).rgb+texture2D(tA,vUv+vec2(-1,1)*uPx).rgb+texture2D(tA,vUv+vec2(1,1)*uPx).rgb;
  gl_FragColor=vec4(texture2D(tB,vUv).rgb+c*.25,1.);}`,{tA:{value:null},tB:{value:null},uPx:{value:new T.Vector2()}});
const pOut=Pass(`uniform sampler2D tC,tBl;uniform float uCine,uExp,uTime,uBloom,uFade;uniform vec2 uRes;
 vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
 vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
 float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 vec3 S(vec2 u){vec3 c=max(texture2D(tC,u).rgb,0.);return c/(1.+c);}float lu(vec2 u){return dot(S(u),vec3(.299,.587,.114));}
 void main(){vec2 d=vUv-.5;float r2=dot(d,d);vec2 ca=d*r2*.012*uCine;
  // edge smoothing (FXAA-style) on tone-compressed colour, so bright rims against dark do not stair-step
  vec2 px=1./uRes;float nw=lu(vUv+vec2(-1.,-1.)*px),ne=lu(vUv+vec2(1.,-1.)*px),sw=lu(vUv+vec2(-1.,1.)*px),se=lu(vUv+vec2(1.,1.)*px),mm=lu(vUv);
  vec2 dr=vec2(-((nw+ne)-(sw+se)),(nw+sw)-(ne+se));float rc=1./(min(abs(dr.x),abs(dr.y))+max((nw+ne+sw+se)*.03125,.0078));
  dr=clamp(dr*rc,-8.,8.)*px/6.;if(max(mm,max(max(nw,ne),max(sw,se)))-min(mm,min(min(nw,ne),min(sw,se)))<.035)dr=vec2(0.);
  vec3 c=vec3(.5*(S(vUv+ca+dr).r+S(vUv+ca-dr).r),.5*(S(vUv+dr).g+S(vUv-dr).g),.5*(S(vUv-ca+dr).b+S(vUv-ca-dr).b));c=c/max(1.-c,.02);
  c+=texture2D(tBl,vUv).rgb*uBloom*uCine;
  vec3 g=aces(c*uExp);g=mix(g,g*g*(3.-2.*g),.25);
  g*=mix(1.,smoothstep(1.05,.25,length(d*vec2(1.,.82))),.55);
  c=mix(clamp(c,0.,1.),g,uCine);c=srgb(c);
  c+=(h(gl_FragCoord.xy+fract(uTime)*91.7)-.5)*.035*uCine;
  gl_FragColor=vec4(c*uFade,1.);}`,{tC:{value:null},tBl:{value:null},uCine:{value:0},uExp:{value:1},uTime:{value:0},uBloom:{value:.5},uFade:{value:1},uRes:{value:new T.Vector2()}});

// ---------------------------------------------------------------- scene, lights, environment
const scene=new T.Scene();scene.fog=new T.Fog(0x000000,60,150);scene.background=new T.Color(0);
const cam=new T.PerspectiveCamera(28,1,.5,400);
const sun=new T.DirectionalLight(0xffffff,3);sun.castShadow=true;sun.shadow.mapSize.set(small()?2048:4096,small()?2048:4096);
Object.assign(sun.shadow.camera,{left:-26,right:26,top:22,bottom:-22,near:5,far:120});sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;sun.shadow.radius=3;
scene.add(sun,sun.target);
const hemi=new T.HemisphereLight(0xffffff,0x223328,.6);scene.add(hemi);
{ // a soft studio for reflections
  const es=new T.Scene();es.add(new T.Mesh(new T.SphereGeometry(50,24,12),new T.MeshBasicMaterial({color:col('#39443d'),side:T.BackSide})));
  const box=(x,y,z,w,h2,c)=>{const b=new T.Mesh(new T.PlaneGeometry(w,h2),new T.MeshBasicMaterial({color:c,side:T.DoubleSide}));b.position.set(x,y,z);b.lookAt(0,0,0);es.add(b)};
  box(-20,26,-12,26,18,new T.Color(9,8,6.6));box(24,14,10,14,22,new T.Color(2.2,2.6,3.2));box(0,30,22,30,10,new T.Color(2.6,2.4,2.2));
  const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(es,.03).texture;pm.dispose();
}
const U={cine:{value:0},time:{value:0},curl:{value:1}};
function worldPos(sh){sh.vertexShader='varying vec3 vWp;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');}
const NOISE=`float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
 float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}`;
// the desk: a cutting mat
const deskM=new T.MeshStandardMaterial({color:0xffffff,roughness:.72,metalness:0,envMapIntensity:.35});
deskM.onBeforeCompile=sh=>{sh.uniforms.uCine=U.cine;worldPos(sh);
  sh.fragmentShader='varying vec3 vWp;uniform float uCine;\n'+NOISE+"\n"+sh.fragmentShader
   .replace('#include <map_fragment>',`vec2 g=vWp.xz;float n=fbm(g*.35),n2=fbm(g*9.);
    vec3 mat=mix(vec3(.012,.07,.05),vec3(.022,.105,.07),n)*(.88+.24*n2);
    vec2 a1=abs(fract(g-.5)-.5)/fwidth(g),a5=abs(fract(g/5.-.5)-.5)/fwidth(g/5.);
    float l1=1.-min(min(a1.x,a1.y),1.),l5=1.-min(min(a5.x,a5.y)*.6,1.);
    float fade=1./(1.+dot(vWp.xz,vWp.xz)*.004);
    mat=mix(mat,vec3(.2,.42,.3),(l1*.14+l5*.4)*fade);
    diffuseColor.rgb=mix(vec3(.006),mat,uCine);`)
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness-.18*fbm(vWp.xz*3.)*uCine;');};
deskM.extensions={derivatives:true};
const desk=new T.Mesh(new T.PlaneGeometry(500,500),deskM);desk.rotation.x=-Math.PI/2;desk.receiveShadow=true;scene.add(desk);

{const rc=document.createElement('canvas');rc.width=2048;rc.height=128;const g=rc.getContext('2d');g.fillStyle='#c9ccc8';g.fillRect(0,0,2048,128);g.fillStyle='#1c1e1d';for(let i=0;i<=300;i++){const x=24+i*6.66,h=i%10===0?56:i%5===0?40:26;g.fillRect(x,0,1.6,h);if(i%10===0&&i){g.font='500 26px Arial';g.fillText(i/10,x+5,84)}}
  const rt=new T.CanvasTexture(rc);rt.encoding=T.sRGBEncoding;rt.anisotropy=8;const ruler=new T.Mesh(new T.BoxGeometry(20,.06,1.25),[0,0,2,0,0,0].map(k=>new T.MeshStandardMaterial(k?{map:rt,metalness:.9,roughness:.36,envMapIntensity:1.2}:{color:col('#b9bcb8'),metalness:.9,roughness:.4})));ruler.position.set(1.5,.03,-6.6);ruler.rotation.y=.04;ruler.castShadow=ruler.receiveShadow=true;scene.add(ruler);
  const er=new T.Mesh(new T.BoxGeometry(2.1,.62,1.1),new T.MeshStandardMaterial({color:col('#f4f1ea'),roughness:.95}));er.position.set(12.6,.31,-3.4);er.rotation.y=.5;er.castShadow=er.receiveShadow=true;scene.add(er);
  const sl=new T.Mesh(new T.BoxGeometry(1.25,.66,1.14),new T.MeshStandardMaterial({color:col('#2f6fd6'),roughness:.6}));sl.position.set(12.25,.33,-3.6);sl.rotation.y=.5;sl.castShadow=true;scene.add(sl)}
// ---------------------------------------------------------------- 2D drawing helpers
const PX=128,FS='"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif',FF='"Noto Serif TC","Songti TC",serif';
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=Math.round(w);c.height=Math.round(h);return c};
const tex=c=>{const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t};
const imgs={};const loadImg=n=>new Promise(r=>{const i=new Image();i.onload=()=>{imgs[n]=i;r()};i.onerror=()=>r();i.src='a/'+n});
function cover(g,im,x,y,w,h){if(!im){g.fillStyle='#8aa';g.fillRect(x,y,w,h);return}const s=Math.max(w/im.width,h/im.height),sw=w/s,sh=h/s;g.drawImage(im,(im.width-sw)/2,(im.height-sh)/2,sw,sh,x,y,w,h)}
function wrap(g,t,x,y,w,lh){let l='';for(const ch of t){if(g.measureText(l+ch).width>w){g.fillText(l,x,y);y+=lh;l=ch}else l+=ch}g.fillText(l,x,y);return y}

// layout of the page on the sheet, in sheet units (16 x 9, origin top-left)
const L0=[{k:'nav',x:.8,y:.5,w:14.4,h:.7},{k:'title',x:.8,y:1.6,w:6.6,h:1.5},{k:'text',x:.8,y:3.3,w:6,h:.7},{k:'btn',x:.8,y:4.3,w:2.4,h:.8},
 {k:'hero',x:8.2,y:1.6,w:7,h:3.9},{k:'card',x:.8,y:6,w:4.5,h:2.4,n:0},{k:'card',x:5.75,y:6,w:4.5,h:2.4,n:1},{k:'card',x:10.7,y:6,w:4.5,h:2.4,n:2}];
const NAVY='#1d2740',CREAM='#f4efe4',SALMON='#f59a8b';
const CARDT=[['帶來','一本以上讀完、狀況良好的書'],['登記','在交換角填一張推薦小卡'],['換走','挑一本想讀的帶回家']];
function drawBlock(g,b,w,h,warm){ // the finished look of one element
  const u=h/b.h;g.textBaseline='middle';
  if(b.k==='nav'){g.fillStyle=NAVY;g.fillRect(0,0,w,h);g.fillStyle=CREAM;g.font=`700 ${.34*u}px ${FS}`;g.fillText('二手書交換',.35*u,h/2);g.font=`500 ${.24*u}px ${FS}`;g.textAlign='right';g.fillText('怎麼換　　書櫃一角　　常見問題　　報名',w-.35*u,h/2);g.textAlign='left'}
  else if(b.k==='title'){g.fillStyle=NAVY;g.fillRect(0,0,w,h);g.fillStyle=CREAM;g.font=`900 ${.62*u}px ${FF}`;g.fillText('讓讀完的書',.1*u,.4*u);g.fillText('繼續流轉',.1*u,1.1*u)}
  else if(b.k==='text'){g.fillStyle=NAVY;g.fillRect(0,0,w,h);g.fillStyle='#c9cdd6';g.font=`400 ${.3*u}px ${FS}`;g.fillText('看看怎麼換，報名來圖書館交換。',.1*u,h/2)}
  else if(b.k==='btn'){g.fillStyle=SALMON;g.fillRect(0,0,w,h);g.fillStyle='#1b1b1f';g.font=`700 ${.32*u}px ${FS}`;g.textAlign='center';g.fillText('我要報名',w/2,h/2);g.textAlign='left'}
  else if(b.k==='hero'){cover(g,imgs['photo1.jpg'],0,0,w,h)}
  else{g.fillStyle=warm?'#f8cdb9':CREAM;g.fillRect(0,0,w,h);if(warm){g.fillStyle='#e9795f';g.beginPath();g.arc(.75*u,.75*u,.32*u,0,7);g.fill()}
    g.fillStyle='#1b1b1f';g.font=`700 ${.42*u}px ${FS}`;g.fillText(CARDT[b.n][0],(warm?1.3:.4)*u,.75*u);g.fillStyle='#4a4f4b';g.font=`400 ${.27*u}px ${FS}`;wrap(g,CARDT[b.n][1],.4*u,1.45*u,w-.8*u,.42*u)}
}
// pencil strokes of the draft, per element, in sheet units
function wob(a,b,n,amp){const o=[];for(let i=0;i<=n;i++){const t=i/n;o.push([lerp(a[0],b[0],t)+(rnd()-.5)*amp,lerp(a[1],b[1],t)+(rnd()-.5)*amp])}return o}
function rect(x,y,w,h){const j=()=>(rnd()-.5)*.07;return[[x-.08+j(),y+j()],...wob([x,y],[x+w,y],4,.04),...wob([x+w,y],[x+w,y+h],3,.04),...wob([x+w,y+h],[x,y+h],4,.04),...wob([x,y+h],[x,y-.1],3,.04)]}
const STROKES=L0.map(b=>{const s=[rect(b.x,b.y,b.w,b.h)];const {x,y,w,h}=b;
  if(b.k==='nav'){s.push(rect(x+.2,y+.17,.36,.36));for(let i=0;i<3;i++)s.push(wob([x+w-3.9+i*1.3,y+.36],[x+w-3+i*1.3,y+.36],2,.03))}
  if(b.k==='title'){s.push(wob([x+.3,y+.5],[x+w-.5,y+.5],14,.16),wob([x+.3,y+1.05],[x+w-2.4,y+1.05],10,.16))}
  if(b.k==='text')s.push(wob([x+.3,y+.36],[x+w-.6,y+.36],8,.05));
  if(b.k==='btn')s.push(wob([x+.5,y+.4],[x+w-.5,y+.4],4,.08));
  if(b.k==='hero'){s.push(wob([x,y],[x+w,y+h],6,.05),wob([x+w,y],[x,y+h],6,.05))}
  if(b.k==='card'){s.push(wob([x+.4,y+.6],[x+1.9,y+.6],4,.1),wob([x+.4,y+1.3],[x+w-.5,y+1.3],6,.04),wob([x+.4,y+1.75],[x+w-1.4,y+1.75],5,.04))}
  return s});
function chain(lines){const s=[];let pos=null,len=0;for(const l of lines){if(pos){const d=Math.hypot(l[0][0]-pos[0],l[0][1]-pos[1])*.45;s.push({a:pos,b:l[0],draw:0,l0:len,len:d});len+=d}
  for(let i=1;i<l.length;i++){const d=Math.hypot(l[i][0]-l[i-1][0],l[i][1]-l[i-1][1]);s.push({a:l[i-1],b:l[i],draw:1,l0:len,len:d});len+=d}pos=l[l.length-1]}s.total=len;return s}
const WIRE=chain(STROKES.flat());
const zig=[];for(let i=0;i<=9;i++)zig.push([14.2-i*1.42,i%2?2.25:.95]);
const STRIKE=chain([zig,[[1.2,3.1],[15,8.4]],[[15,3.1],[1.2,8.4]]]);
function tipOf(ch,prog){const d=prog*ch.total;for(const s of ch){if(d<=s.l0+s.len){const t=s.len?(d-s.l0)/s.len:0;return{x:lerp(s.a[0],s.b[0],t),y:lerp(s.a[1],s.b[1],t),up:s.draw?0:Math.sin(Math.PI*t)}}}const e=ch[ch.length-1];return{x:e.b[0],y:e.b[1],up:0}}
function strokeChain(g,ch,prog,style,lw){const d=prog*ch.total;g.strokeStyle=style;g.lineWidth=lw;g.lineCap='round';g.lineJoin='round';g.beginPath();
  for(const s of ch){if(s.l0>=d)break;if(!s.draw)continue;const t=Math.min(1,(d-s.l0)/s.len);g.moveTo(s.a[0]*PX,s.a[1]*PX);g.lineTo(lerp(s.a[0],s.b[0],t)*PX,lerp(s.a[1],s.b[1],t)*PX)}g.stroke()}

// the dull slide
const boring=mk(16*PX,9*PX);
function drawBoring(){const g=boring.getContext('2d'),A='Arial,"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';g.fillStyle='#fff';g.fillRect(0,0,2048,1152);
  g.fillStyle='#1f4e79';g.fillRect(0,0,2048,26);g.fillStyle='#000';g.textBaseline='alphabetic';g.font='bold 76px '+A;g.fillText('Sketch2Site 專題簡報',120,210);
  g.fillStyle='#1f4e79';g.fillRect(120,246,1808,5);g.fillStyle='#222';g.font='44px '+A;
  ['研究背景與動機','問題分析：用 AI 做網站的困難','解決方法：先畫草稿，再做成網站','系統功能說明','下一步計畫'].forEach((t,i)=>{g.beginPath();g.arc(150,404+i*96,9,0,7);g.fill();g.fillText(t,190,420+i*96)});
  const cx=1250,cy=880;g.strokeStyle='#999';g.lineWidth=2;g.beginPath();g.moveTo(cx,cy-430);g.lineTo(cx,cy);g.lineTo(cx+620,cy);g.stroke();
  [[.45,.3,.62],[.7,.42,.5],[.55,.8,.38],[.9,.6,.72]].forEach((v,i)=>v.forEach((h,j)=>{g.fillStyle=['#4472c4','#ed7d31','#a5a5a5'][j];g.fillRect(cx+40+i*145+j*36,cy-h*400,32,h*400)}));
  g.font='24px '+A;['數列 1','數列 2','數列 3'].forEach((t,j)=>{g.fillStyle=['#4472c4','#ed7d31','#a5a5a5'][j];g.fillRect(cx+90+j*170,cy+40,20,20);g.fillStyle='#555';g.fillText(t,cx+120+j*170,cy+59)});
  g.fillStyle='#777';g.font='26px '+A;g.fillText('2026/12/04',120,1090);g.textAlign='right';g.fillText('第 1 頁',1928,1090);g.textAlign='left'}
drawBoring();
const sheetC=mk(16*PX,9*PX),sheetT=tex(sheetC);let sheetKey='';
function drawSheet(){const bo=1-ss(seg(p[2],.02,.3)),st=seg(p[1],.07,.33),wi=p[5]>0?seg(p[5],.1,.94):0,k=[bo,st,wi].map(v=>v.toFixed(3)).join();
  if(k===sheetKey)return;sheetKey=k;const g=sheetC.getContext('2d');g.globalAlpha=1;g.fillStyle='#fbfaf6';g.fillRect(0,0,2048,1152);
  if(bo>0){g.globalAlpha=bo;g.drawImage(boring,0,0);if(st>0)strokeChain(g,STRIKE,st,'#c2352b',15)}
  g.globalAlpha=1;if(wi>0)strokeChain(g,WIRE,wi,'rgba(38,42,40,.9)',5.5);sheetT.needsUpdate=true}

// ---------------------------------------------------------------- sheet
const sheetM=new T.MeshStandardMaterial({map:sheetT,roughness:.94,envMapIntensity:.25,emissiveMap:sheetT,emissive:0xffffff});
sheetM.onBeforeCompile=sh=>{sh.uniforms.uCine=U.cine;sh.uniforms.uCurl=U.curl;worldPos(sh);
  sh.vertexShader='uniform float uCine,uCurl;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat cu=smoothstep(5.2,9.6,length(position.xy-vec2(-1.5,1.)))*step(0.,position.x)*step(position.y,0.);transformed.z+=cu*cu*.5*uCine*uCurl;');
  sh.fragmentShader='varying vec3 vWp;uniform float uCine;\n'+NOISE+"\n"+sh.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=1.-.07*uCine*(fbm(vWp.xz*vec2(38.,7.))+fbm(vWp.xz*90.)-.9);')};
const sheet=new T.Mesh(new T.PlaneGeometry(16,9,48,27),sheetM);sheet.rotation.x=-Math.PI/2;sheet.position.y=.02;sheet.receiveShadow=true;sheet.castShadow=true;scene.add(sheet);
const base=new T.Mesh(new T.BoxGeometry(15.4,.06,8.6),new T.MeshStandardMaterial({color:col(NAVY),roughness:.8,transparent:true}));base.position.y=.06;base.receiveShadow=true;scene.add(base);

// ---------------------------------------------------------------- blocks
const blocks=L0.map((b,i)=>{const grp=new T.Group(),cA=mk(b.w*PX,b.h*PX),cB=mk(b.w*PX,b.h*PX),cC=b.k==='card'?mk(b.w*PX,b.h*PX):null;
  const body=new T.Mesh(new T.BoxGeometry(b.w,1,b.h),new T.MeshStandardMaterial({color:0xffffff,roughness:.85}));body.castShadow=body.receiveShadow=true;
  const top=t=>{const m=new T.Mesh(new T.PlaneGeometry(b.w,b.h),new T.MeshStandardMaterial({map:t,roughness:.8,transparent:true,envMapIntensity:.3}));m.rotation.x=-Math.PI/2;m.receiveShadow=true;grp.add(m);return m};
  const tA=tex(cA),tB=tex(cB),tC=cC&&tex(cC);grp.add(body);const o={b,grp,body,cA,cB,cC,tA,tB,tC,A:top(tA),B:top(tB),C:cC&&top(tC),cx:b.x+b.w/2-8,cz:b.y+b.h/2-4.5};scene.add(grp);return o});
function drawBlocks(){blocks.forEach((o,i)=>{let g=o.cA.getContext('2d');g.fillStyle='#fdfcf8';g.fillRect(0,0,o.cA.width,o.cA.height);g.save();g.translate(-o.b.x*PX,-o.b.y*PX);
    strokeChain(g,chain(STROKES[i]),1,'rgba(38,42,40,.85)',5.5);g.restore();o.tA.needsUpdate=true;
    drawBlock(o.cB.getContext('2d'),o.b,o.cB.width,o.cB.height);o.tB.needsUpdate=true;if(o.cC){drawBlock(o.cC.getContext('2d'),o.b,o.cC.width,o.cC.height,true);o.tC.needsUpdate=true}})}
const mirror=L0.map(b=>[16-b.x-b.w/2-8,b.y+b.h/2-4.5]);
const LS2=[[0,3.6],[3.6,-2.6],[4,-.9],[-5.6,-.7],[-3.3,.9],[4.9,2.2],[-5,-3.2],[.2,-3.1]];
const H3=[.25,.6,.25,.5,1.1,.4,.6,.4],LAYER=[0,3,2,4,1,2,3,4];
function blockPose(i,t){const o=blocks[i],second=p[5]>=.08;let x=o.cx,z=o.cz,y=0,h=.2,s,rx=0,ry=0,mB=1,mC=0;
  if(!second){s=back(seg(p[3],.04+i*.025,.2+i*.025))*(1-eo(seg(p[5],0,.08)));const d1=eio(seg(p[3],.36,.5)),d2=eio(seg(p[3],.66,.8));
    x=lerp(lerp(x,mirror[i][0],d1),LS2[i][0],d2);z=lerp(lerp(z,mirror[i][1],d1),LS2[i][1],d2);ry=d2*(i%2?.12:-.09);y=(bump(seg(p[3],.36,.5))+bump(seg(p[3],.66,.8)))*(.5+i*.12)}
  else{s=p[7]>0?1:0;h=.14*eo(seg(p[7],0,.05));
    if(i===4){const k=1-eio(seg(p[7],.1,.2));x+=1.1*k;z+=.45*k}
    if(i===1){s*=1+.1*bump(seg(p[7],.3,.42))}
    y+=LAYER[i]*.95*ss(bump(seg(p[7],.52,.76)));
    const sw=lerp(-10,10,seg(p[7],.8,.95));mB=ss(clamp((sw-o.cx)/2+.5));
    const k3=eo(seg(p[10],.2,.55))*(1-.55*ss(seg(p[11],0,.12)));h=lerp(h,H3[i],k3);
    if(i===3)y+=Math.abs(Math.sin(t*5))*.28*seg(p[9],.8,1)*(1-seg(p[10],0,.1));
    if(o.cC){const d=(i-5)*.02,e1=eio(seg(p[11],.5+d,.6+d)),e2=eio(seg(p[11],.74+d,.81+d)),e3=eio(seg(p[11],.88+d,.95+d));rx=Math.PI*2*(e1+e2+e3);mC=(e1>.5)-(e2>.5)+(e3>.5);y+=(bump(e1)+bump(e2)+bump(e3))*1.5}}
  return{x,z,y,h:Math.max(h,.001),s,rx,ry,mB,mC}}

// ---------------------------------------------------------------- pencil
const pencil=new T.Group();{const lac=new T.MeshStandardMaterial({color:col('#12a04c'),roughness:.32,envMapIntensity:1.1,flatShading:true}),add=(g,m,y)=>{const me=new T.Mesh(g,m);me.position.y=y;me.castShadow=true;pencil.add(me)};
  add(new T.ConeGeometry(.075,.26,12),new T.MeshStandardMaterial({color:col('#2a2c2b'),roughness:.4}),.13);
  const wood=new T.Mesh(new T.CylinderGeometry(.3,.075,.75,6),new T.MeshStandardMaterial({color:col('#e3c08f'),roughness:.8,flatShading:true}));wood.position.y=.63;wood.castShadow=true;pencil.add(wood);
  add(new T.CylinderGeometry(.3,.3,5.4,6),lac,3.7);add(new T.CylinderGeometry(.315,.315,.42,20),new T.MeshStandardMaterial({color:col('#d9d4c6'),metalness:1,roughness:.3}),6.61);
  add(new T.CylinderGeometry(.29,.29,.42,20),new T.MeshStandardMaterial({color:col('#f2a39b'),roughness:.9}),7.03);pencil.children.forEach(m=>m.rotation.y=.3);scene.add(pencil)}
const UP=new T.Vector3(0,1,0),v3=(x,y,z)=>new T.Vector3(x,y,z);
const REST={tip:v3(11.2,.3,4.4),dir:v3(-.18,0,-1).normalize()},DRAW=v3(.42,.78,.46).normalize(),OFF={tip:v3(15,0,-2.5),dir:DRAW};
const s2w=(x,y,h=.03)=>v3(x-8,h,y-4.5);
// hand-drawn loop around the three cards: a rounded-box shape that stays in the gap in front of the picture block
const RING=[];for(let i=0;i<=72;i++){const a=i/72*Math.PI*2.08-1.9,w=1+.015*Math.sin(a*3),sq=v=>Math.sign(v)*Math.pow(Math.abs(v),.62);RING.push(v3(sq(Math.cos(a))*7.6*w,.34,2.72+sq(Math.sin(a))*1.47*w))}
function pencilPose(t){let a=OFF,b=OFF,k=0,dr=null;
  if(cur<=1&&p[5]<=0){const q=p[1];if(q<.07){a=OFF;b=OFF}else if(q<.33){const s=tipOf(STRIKE,seg(q,.07,.33));dr=s2w(s.x,s.y,.03+s.up*.5)}else{const s=tipOf(STRIKE,1);a={tip:s2w(s.x,s.y),dir:DRAW};b=REST;k=eio(seg(q,.33,.5))}}
  else if(p[11]>0&&p[11]<.42){const q=p[11];if(q<.06){a=REST;b={tip:RING[0],dir:DRAW};k=eio(q/.06)}else if(q<.3){const f=seg(q,.06,.3)*72,i=Math.min(71,Math.floor(f));dr=RING[i].clone().lerp(RING[i+1],f-i)}else{a={tip:RING[72],dir:DRAW};b=REST;k=eio(seg(q,.3,.42))}}
  else if(p[5]>0&&p[5]<1&&cur===5){const q=p[5];if(q<.1){const s=tipOf(WIRE,0);a=REST;b={tip:s2w(s.x,s.y),dir:DRAW};k=eio(q/.1)}else if(q<.94){const s=tipOf(WIRE,seg(q,.1,.94));dr=s2w(s.x,s.y,.03+s.up*.45)}else{const s=tipOf(WIRE,1);a={tip:s2w(s.x,s.y),dir:DRAW};b=REST;k=eio(seg(q,.94,1))}}
  else{a=b=p[1]>.4?REST:OFF}
  if(dr)return{tip:dr,dir:DRAW.clone().add(v3(Math.sin(t*9)*.04,0,Math.cos(t*7)*.04)).normalize(),drawing:1};
  const tip=a.tip.clone().lerp(b.tip,k);tip.y+=Math.sin(Math.PI*k)*2.2;return{tip,dir:a.dir.clone().lerp(b.dir,k).normalize(),drawing:k>0&&k<1?.5:0}}

// ---------------------------------------------------------------- the girl
const girl=new T.Group(),girlIn=new T.Group();girl.add(girlIn);scene.add(girl);girl.position.set(16,0,-2);
const G={x:16,z:-2,ry:0,vx:0,vz:0,vr:0,walk:0,face:0};
// rigged character (78 bones). Only her walk clip comes from the file; every other gesture is posed on the bones each frame.
const RIG={ready:false,b:{},ww:0,hd:[0,0,0],sp:[0,0],arm:{L:{u:new T.Vector3(.2,-1,.04),f:new T.Vector3(.1,-1,.22),k:1},R:{u:new T.Vector3(-.2,-1,.04),f:new T.Vector3(-.1,-1,.22),k:1}}};
new T.GLTFLoader().load('a/girl-rig.glb',g=>{const m=g.scene;m.scale.setScalar(3.3);m.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;const mt=o.material;mt.envMapIntensity=.5;mt.roughness=.85;mt.metalness=0;mt.metalnessMap=mt.roughnessMap=null}});
  girlIn.add(m);RIG.m=m;RIG.mx=new T.AnimationMixer(m);RIG.walk=RIG.mx.clipAction(g.animations.find(c=>c.name==='walk'));RIG.walk.play();RIG.walk.setEffectiveWeight(.001);
  ['Hip','Spine01','Spine02','Head','L_Upperarm','L_Forearm','L_Hand','R_Upperarm','R_Forearm','R_Hand'].forEach(n=>RIG.b[n]=m.getObjectByName(n));
  girl.updateMatrixWorld(true);RIG.hip0=girlIn.worldToLocal(RIG.b.Hip.getWorldPosition(new T.Vector3())).clone();RIG.ready=true});
// arm poses for her left side as [upper-arm direction, forearm direction] in her own frame (x outward, y up, z forward); the right side mirrors x
const ARM={idle:[[.2,-1,.04],[.1,-1,.22]],wave:[[.8,.5,.15],[.25,1,.1]],push:[[.15,-.3,1],[.02,.05,1]],cheer:[[.55,1,.1],[.2,1,.05]],point:[[.3,.2,1],[.2,.3,1]],up:[[.3,.75,.8],[.2,.9,.6]],
  think:[[.25,-.85,.45],[-.5,.9,.4]],shrug:[[.45,-.9,.1],[.9,.15,.5]],hips:[[.65,-.75,-.2],[-.55,-.45,.35]],gasp:[[.45,-.35,.5],[-.15,1,.3]]};
const girlQ=new T.Quaternion(),_v1=new T.Vector3(),_v2=new T.Vector3(),_q1=new T.Quaternion(),_q2=new T.Quaternion(),_q3=new T.Quaternion(),_e=new T.Euler();
// point a bone at its child along dir (her frame), blended by k
function aim(bone,child,dir,k){if(k<.002)return;bone.getWorldPosition(_v1);child.getWorldPosition(_v2);_v2.sub(_v1).normalize();_v1.copy(dir).normalize().applyQuaternion(girlQ);_q1.setFromUnitVectors(_v2,_v1);
  bone.getWorldQuaternion(_q2);_q2.premultiply(_q1);bone.parent.getWorldQuaternion(_q3);_q3.invert();_q2.premultiply(_q3);bone.quaternion.slerp(_q2,Math.min(1,k))}
// rotate a bone by pitch/yaw/roll measured in her frame, on top of its current pose
function turn(bone,x,y,z){_q1.setFromEuler(_e.set(x,y,z,'YXZ'));_q1.premultiply(girlQ);_q3.copy(girlQ).invert();_q1.multiply(_q3);bone.getWorldQuaternion(_q2);_q2.premultiply(_q1);bone.parent.getWorldQuaternion(_q3);_q3.invert();bone.quaternion.copy(_q2.premultiply(_q3))}
// a small bubble over her head stands in for a facial expression
const EMO={};['?','!','♪','✓','♥'].forEach((ch,i)=>{const cv=document.createElement('canvas');cv.width=cv.height=128;const x=cv.getContext('2d');x.fillStyle='#f4f1ea';x.beginPath();x.arc(64,58,50,0,7);x.fill();x.beginPath();x.moveTo(46,100);x.lineTo(60,126);x.lineTo(80,102);x.fill();
  x.fillStyle=['#2f6f58','#d2553f','#2f6f58','#2fae6e','#d2553f'][i];x.font='700 74px "Noto Sans TC",sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(ch,64,62);const tx=new T.CanvasTexture(cv);tx.encoding=T.sRGBEncoding;EMO[ch]=tx});
const emo=new T.Sprite(new T.SpriteMaterial({map:EMO['?'],transparent:true,depthWrite:false}));emo.visible=false;emo.center.set(.5,0);scene.add(emo);
// where she should be: [x, z, facing (rad, 0 = toward camera)]
function girlGoal(pp){const tp=pp.tip;
  if(pp.drawing===1)return[tp.x-1.5,tp.z+1.1,2.2];
  switch(cur){case 0:return[16,-2,0];case 1:return p[1]<.34?[tp.x-1.5,tp.z+1.1,2.2]:[-1.4,6.5,.15];
   case 2:return p[2]<.75?[-9.6,5.6,-1.2]:[-8.8,6.4,.1];case 3:return[9.9,1.2,-1.5];case 4:return[-9.7,3.4,.35];
   case 5:return p[5]<.1?[REST.tip.x-1.2,REST.tip.z-2,1.5]:[9.8,5.4,-.5];case 6:return[9.7,5.4,-.5];
   case 7:{const q=p[7];if(q<.2){const k=1-eio(seg(q,.1,.2));return[blocks[4].cx+3.5+1.1*k+1.05,blocks[4].cz+.3,-1.5708]}if(q<.5)return[-8.9,-2.2,1.57];return[-9.6,4.6,.5]}
   case 8:case 9:return[-9.4,5.4,2.6];case 10:return[-12.4,5.6,2.5];
   case 11:return p[11]<.3?[tp.x-1.5,tp.z+1.1,2.2]:p[11]<.48?[lerp(13,9.9,eio(seg(p[11],.34,.46))),5.9,-1.57]:[10.6,3.2,-.9];
   case 12:return[9.8,5.2,-.7];case 13:{const q=p[13];return q<.45?[6.4,4.8,.9]:[-7.6,6.6,-.9]}
   case 14:return[-4.2,7,-.7];default:return[0,8.2,0]}}

// ---------------------------------------------------------------- sticky notes
const NOTES=[['「照片放右邊，大一點」','#ffe27a',-11.6,-1.7,-.5],['「不是，是右上角」','#ffb3a7',-10.5,1.6,-.85],['「標題不要跟著動」','#a8e6c1',-12.3,4.2,-.55],['卡片換成暖色','#ffe27a',11.4,5.7,-.12]].map((n,i)=>{
  const c=mk(512,512),t=tex(c),m=new T.Mesh(new T.PlaneGeometry(3.1,3.1,8,8),new T.MeshStandardMaterial({map:t,roughness:.9,side:T.DoubleSide}));
  const pa=m.geometry.attributes.position;for(let j=0;j<pa.count;j++){const yy=pa.getY(j);pa.setZ(j,Math.max(0,-yy-.3)**2*.16)}m.geometry.computeVertexNormals();
  m.rotation.x=-Math.PI/2;m.castShadow=m.receiveShadow=true;const g=new T.Group();g.add(m);scene.add(g);return{g,c,t,n}});
function drawNotes(){NOTES.forEach(o=>{const g=o.c.getContext('2d');g.fillStyle=o.n[1];g.fillRect(0,0,512,512);g.fillStyle='rgba(0,0,0,.06)';g.fillRect(0,0,512,70);g.fillStyle='#22241f';g.font=`700 60px ${FS}`;g.textBaseline='middle';
  let t=o.n[0],y=200;const ls=t.length>7?[t.slice(0,Math.ceil(t.length/2)),t.slice(Math.ceil(t.length/2))]:[t];ls.forEach((l,i)=>{g.textAlign='center';g.fillText(l,256,y+i*86+(ls.length===1?44:0))});o.t.needsUpdate=true})}

// ---------------------------------------------------------------- 100 animation cards
const CARD_VS=`attribute float aId;varying vec2 vUv;varying float vId;void main(){vUv=uv;vId=aId;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
const CARD_FS=`precision highp float;varying vec2 vUv;varying float vId;uniform float uTime,uLit;
 float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
 float aa(float d){return clamp(.5-d/fwidth(d),0.,1.);}
 void main(){vec2 q=(vUv-.5)*vec2(1.25,1.);float m=aa(box(q,vec2(.6,.47),.06));if(m<.5)discard;
  float id=floor(vId+.5),ty=mod(id,10.),t=uTime*1.15+id*.61,k=fract(t*.4),e=k*k*(3.-2.*k);
  vec3 pal[4];pal[0]=vec3(.006,.53,.095);pal[1]=vec3(.012,.02,.05);pal[2]=vec3(.9,.32,.25);pal[3]=vec3(.9,.57,.06);
  vec3 ink=pal[int(mod(floor(id/10.)+ty,4.))],bg=vec3(.93,.91,.85);float a=0.;vec2 c=q*2.2;
  if(ty<.5){float y=abs(sin(t*2.6))*.55-.28;a=aa(length(c-vec2(0,y))-.2)+aa(box(c-vec2(0,-.56),vec2(.5,.02),.01));}
  else if(ty<1.5){for(int i=0;i<4;i++){float fi=float(i),h=.15+.55*abs(sin(t*.9+fi*1.3));a+=aa(box(c-vec2(-.6+fi*.4,-.5+h*.5),vec2(.13,h*.5),.03));}}
  else if(ty<2.5){float r=length(c),an=atan(c.x,-c.y)/6.2832+.5;a=aa(abs(r-.5)-.09)*(.22+.78*step(an,e));}
  else if(ty<3.5){a=aa(abs(c.y-.3*sin(c.x*5.-t*3.))-.06)*step(abs(c.x),.9);}
  else if(ty<4.5){a=aa(abs(length(c)-.5)-.025)+aa(length(c-.5*vec2(cos(t*2.),sin(t*2.)))-.15)+aa(length(c)-.13);}
  else if(ty<5.5){for(int i=0;i<3;i++){float fi=float(i),w=.8*clamp(e*2.2-fi*.35,0.,1.)*(1.-fi*.2);a+=aa(box(c-vec2(-.8+w,.4-fi*.4),vec2(w,.075),.05));}}
  else if(ty<6.5){a=aa(length(c)-e*1.1)*.9;a=max(a*step(length(c),1.1),aa(abs(length(c)-.72)-.02));}
  else if(ty<7.5){a=aa(abs(fract(length(c)*1.6-t*.5)-.5)-.13)*step(length(c),.85);}
  else if(ty<8.5){vec2 g=floor(c*2.5+.5);vec2 f=c*2.5-g;float s=.2+.2*sin(t*2.4-(g.x+g.y)*.9);a=aa(length(f)-s)*step(max(abs(g.x),abs(g.y)),1.5);}
  else{float an=t*1.2;vec2 r=mat2(cos(an),-sin(an),sin(an),cos(an))*c;a=aa(box(r,vec2(.42),.08))-aa(box(r,vec2(.3),.05));}
  gl_FragColor=vec4(mix(bg,ink,clamp(a,0.,1.))*uLit,1.);}`;
const NC=88,cardG=new T.PlaneGeometry(1.75,1.4);cardG.setAttribute('aId',new T.InstancedBufferAttribute(new Float32Array(NC).map((_,i)=>i*7+3),1));
const cardM=new T.ShaderMaterial({vertexShader:CARD_VS,fragmentShader:CARD_FS,uniforms:{uTime:U.time,uLit:{value:1}},side:T.DoubleSide,extensions:{derivatives:true}});
const cards=new T.InstancedMesh(cardG,cardM,NC);cards.frustumCulled=false;cards.castShadow=true;scene.add(cards);
const PICK=['curved-path-text|曲線文字','count-up|數字遞增','hand-drawn-highlight|手繪螢光標記','gradient-text-flow|流光漸層字','liquid-button-fill|液態填充按鈕','orbiting-icon|環繞圖示','card-deck-fan|卡片扇形展開','circular-mask-expansion|圓形遮罩擴展','perspective-tilt|透視傾斜','chart-build|圖表長出來','numeric-gauge-sweep|數值儀表掃描','particle-constellation|粒子星座連線'].map(s=>s.split('|'));
const picks=PICK.map(([f,n])=>{const c=mk(590,472),t=tex(c),m=new T.Mesh(new T.PlaneGeometry(1.75,1.4),new T.MeshBasicMaterial({map:t,side:T.DoubleSide}));scene.add(m);return{m,c,t,f,n}});
function drawPicks(){picks.forEach(o=>{const g=o.c.getContext('2d');g.fillStyle='#0d0e11';g.fillRect(0,0,590,472);cover(g,imgs['anim-'+o.f+'.jpg'],0,0,590,392);g.fillStyle='#f7f6f2';g.fillRect(0,392,590,80);g.fillStyle='#0d0e11';g.font=`700 40px ${FS}`;g.textAlign='center';g.textBaseline='middle';g.fillText(o.n,295,434);o.t.needsUpdate=true})}
const COLS=20,ROWS=5,slot=[];{const order=[];for(let i=0;i<100;i++)order.push(i);for(let i=99;i>0;i--){const j=Math.floor(rnd()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
  order.forEach((s,i)=>{slot[i]=s})}
const wallPos=s=>{const cI=s%COLS,r=Math.floor(s/COLS),a=(cI-(COLS-1)/2)*.098,R=21;return{x:Math.sin(a)*R,y:1.5+r*1.72,z:11-Math.cos(a)*R,ry:-a}};
const dm=new T.Object3D();
function cardPose(i,isPick,t){const s=slot[isPick?NC+i:i],w=wallPos(s),d=(s%COLS)*.012+Math.floor(s/COLS)*.03,k=eo(seg(p[8],.05+d,.5+d)),gone=ss(seg(p[10],0,.25));
  let x=lerp((rnd2(i)-.5)*6,w.x,k),y=lerp(.2,w.y,k)+Math.sin(Math.PI*k)*3+Math.sin(t*.8+s)*.06*k,z=lerp((rnd2(i+50)-.5)*4,w.z,k),ry=w.ry*k,sc=k,rx=(1-k)*-1.2;
  const q=ss(seg(p[9],.05,.4));
  if(isPick){const c=i%6,r=Math.floor(i/6);x=lerp(x,(c-2.5)*2.5+3.2,q);y=lerp(y,2.5+(1-r)*2.05,q);z=lerp(z,2.5,q);ry*=1-q;sc*=1+q*.3;
    if(i===4){const a=eio(seg(p[9],.62,.9));x=lerp(x,blocks[3].cx,a);y=lerp(y,1.3,a)+Math.sin(Math.PI*a)*1.5;z=lerp(z,blocks[3].cz,a);sc*=1-a*.75;rx-=a*1.2}}
  else{y-=q*.6;z-=q*3.5;sc*=1-q*.25}
  y+=gone*14;sc*=1-gone;return{x,y,z,ry,rx,sc}}
const rnd2=i=>{const s=Math.sin(i*127.1+311.7)*43758.5453;return s-Math.floor(s)};

// ---------------------------------------------------------------- three screens
const SCR=[['clip-3d.mp4',-10.7],['clip-ix.mp4',0],['clip-mo.mp4',10.7]].map(([f,x],i)=>{const v=document.createElement('video');v.src='a/'+f;v.muted=true;v.loop=true;v.playsInline=true;v.preload='auto';v.crossOrigin='anonymous';
  const t=new T.VideoTexture(v);t.encoding=T.sRGBEncoding;const g=new T.Group(),m=new T.MeshBasicMaterial({map:t,color:0x000000});
  const scr=new T.Mesh(new T.PlaneGeometry(7.5,4),m);scr.position.z=.09;const bz=new T.Mesh(new T.BoxGeometry(7.8,4.3,.16),new T.MeshStandardMaterial({color:col('#0d0e11'),roughness:.35,envMapIntensity:.8}));bz.castShadow=true;
  const foot=new T.Mesh(new T.BoxGeometry(2.6,.12,1.6),bz.material);foot.position.set(0,-2.5,-.5);foot.castShadow=true;const neck=new T.Mesh(new T.BoxGeometry(.5,1,.12),bz.material);neck.position.set(0,-2.3,-.2);
  g.add(scr,bz,foot,neck);g.position.set(x,3.4,-9);g.rotation.x=-.08;g.rotation.y=-x*.02;scene.add(g);
  const l=new T.PointLight(i===0?0x9fb4ff:i===1?0xffd9a8:0xa8c8ff,0,22,2);l.position.set(x,3,-5.5);scene.add(l);return{v,g,m,l,x}});

// ---------------------------------------------------------------- edit ring, checks, versions, phone, box, placards
const ring=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(RING),220,.05,8,false),new T.MeshStandardMaterial({color:col('#e5372b'),roughness:.5,emissive:col('#e5372b'),emissiveIntensity:.35}));ring.castShadow=true;scene.add(ring);
const sprite=(draw,w,h)=>{const c=mk(w,h);draw(c.getContext('2d'));const s=new T.Sprite(new T.SpriteMaterial({map:tex(c),depthWrite:false}));scene.add(s);return s};
const disc=(bg,ch)=>g=>{g.fillStyle=bg;g.beginPath();g.arc(64,64,60,0,7);g.fill();g.strokeStyle='#fff';g.lineWidth=13;g.lineCap='round';g.lineJoin='round';g.beginPath();if(ch==='v'){g.moveTo(36,66);g.lineTo(56,86);g.lineTo(92,44)}else{g.moveTo(64,32);g.lineTo(64,72);g.moveTo(64,96);g.lineTo(64,97)}g.stroke()};
const checks=blocks.map(()=>sprite(disc('#12a04c','v'),128,128)),warn=sprite(disc('#e5372b','!'),128,128);
const pageC=mk(16*64,9*64),pageT=tex(pageC);
function drawPage(){const g=pageC.getContext('2d');g.fillStyle=NAVY;g.fillRect(0,0,1024,576);L0.forEach(b=>{g.save();g.translate(b.x*64,b.y*64);g.beginPath();g.rect(0,0,b.w*64,b.h*64);g.clip();drawBlock(g,b,b.w*64,b.h*64);g.restore()});pageT.needsUpdate=true}
const vers=[0,1,2].map(i=>{const c=mk(1024,576),t=tex(c),m=new T.Mesh(new T.PlaneGeometry(6.4,3.6),new T.MeshStandardMaterial({map:t,roughness:.6,side:T.DoubleSide}));m.castShadow=true;scene.add(m);return{m,c,t,i}});
function drawVers(){vers.forEach(v=>{const g=v.c.getContext('2d');g.drawImage(pageC,0,0);if(v.i<2){g.fillStyle=v.i?'rgba(29,39,64,.0)':'rgba(255,255,255,.82)';g.fillRect(0,0,1024,576);if(!v.i){g.save();g.scale(.5,.5);strokeChain(g,WIRE,1,'rgba(38,42,40,.85)',6);g.restore()}else{g.fillStyle=CREAM;L0.slice(5).forEach(b=>g.fillRect(b.x*64,b.y*64,b.w*64,b.h*64))}}
  g.fillStyle='#12c257';g.fillRect(0,0,190,64);g.fillStyle='#06140c';g.font=`700 38px ${FS}`;g.textBaseline='middle';g.fillText('版本 '+(v.i+1),24,34);v.t.needsUpdate=true})}
const phone=new T.Group();{const bd=new T.Mesh(new T.BoxGeometry(4.3,8.7,.36),new T.MeshStandardMaterial({color:col('#111316'),roughness:.25,envMapIntensity:1}));bd.castShadow=true;phone.add(bd)}
const phC=mk(400,820),phT=tex(phC),phS=new T.Mesh(new T.PlaneGeometry(3.95,8.1),new T.MeshBasicMaterial({map:phT}));phS.position.z=.19;phone.add(phS);scene.add(phone);
function drawPhone(){const g=phC.getContext('2d');g.fillStyle=NAVY;g.fillRect(0,0,400,820);let y=0;const put=(i,w,h,x=20)=>{g.save();g.translate(x,y);g.beginPath();g.rect(0,0,w,h);g.clip();drawBlock(g,L0[i],w,h);g.restore();y+=h+14};
  put(0,400,48,0);y+=10;put(1,360,82);put(2,360,42);put(3,130,44);y+=6;put(4,360,200);put(5,360,112);put(6,360,112);put(7,360,112);phT.needsUpdate=true}
const crate=new T.Group();{const kraft=new T.MeshStandardMaterial({color:col('#c59a5e'),roughness:.9}),wall=(w,h,d,x,y,z)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),kraft);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;crate.add(m);return m};
  wall(5,.12,3.6,0,.06,0);wall(5,2.6,.12,0,1.3,1.8);wall(5,2.6,.12,0,1.3,-1.8);wall(.12,2.6,3.6,2.5,1.3,0);wall(.12,2.6,3.6,-2.5,1.3,0);
  crate.lid=new T.Group();const l=new T.Mesh(new T.BoxGeometry(5.2,.12,3.8),kraft);l.position.set(0,0,1.9);l.castShadow=true;crate.lid.add(l);crate.lid.position.set(0,2.66,-1.9);crate.add(crate.lid);
  const c=mk(640,300);crate.lc=c;crate.lt=tex(c);const lb=new T.Mesh(new T.PlaneGeometry(3.6,1.7),new T.MeshStandardMaterial({map:crate.lt,roughness:.8}));lb.position.set(0,1.35,1.87);crate.add(lb);crate.position.set(-11.6,0,2.2);crate.rotation.y=.35;scene.add(crate)}
function drawCrate(){const g=crate.lc.getContext('2d');g.fillStyle='#f7f6f2';g.fillRect(0,0,640,300);g.fillStyle='#0d0e11';g.font=`700 64px ${FS}`;g.textBaseline='middle';g.fillText('React 專案',40,96);g.font=`500 34px ${FS}`;g.fillStyle='#4a4f4b';g.fillText('src　public　package.json',40,180);g.fillStyle='#12a04c';g.fillRect(40,232,560,10);crate.lt.needsUpdate=true}
const FILES=['頁面資料','圖片','字型','動畫','設定'].map((n,i)=>{const c=mk(256,320),m=new T.Mesh(new T.PlaneGeometry(1.5,1.9),new T.MeshStandardMaterial({map:tex(c),roughness:.8,side:T.DoubleSide}));m.castShadow=true;scene.add(m);return{m,c,n}});
function drawFiles(){FILES.forEach(f=>{const g=f.c.getContext('2d');g.fillStyle='#fdfcf8';g.fillRect(0,0,256,320);g.fillStyle='#12c257';g.fillRect(0,0,256,70);g.fillStyle='#0d0e11';g.font=`700 50px ${FS}`;g.textAlign='center';g.textBaseline='middle';g.fillText(f.n,128,190);f.m.material.map.needsUpdate=true})}
const QR=[['qr-site.png','網站',-3.6],['qr-github.png','GitHub',3.6]].map(([f,n,x])=>{const c=mk(600,740),t=tex(c);t.magFilter=T.NearestFilter;const m=new T.Mesh(new T.PlaneGeometry(4.2,5.18),new T.MeshBasicMaterial({map:t,side:T.DoubleSide}));
  const bk=new T.Mesh(new T.BoxGeometry(4.4,5.4,.12),new T.MeshStandardMaterial({color:col('#f7f6f2'),roughness:.9}));bk.position.z=-.07;bk.castShadow=true;const g=new T.Group();g.add(m,bk);scene.add(g);return{g,c,t,f,n,x}});
function drawQR(){QR.forEach(q=>{const g=q.c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,600,740);g.imageSmoothingEnabled=false;if(imgs[q.f])g.drawImage(imgs[q.f],30,30,540,540);g.fillStyle='#0d0e11';g.font=`700 72px ${FS}`;g.textAlign='center';g.textBaseline='middle';g.fillText(q.n,300,655);q.t.needsUpdate=true})}
const guides=[[-.75,0,.04,10],[0,-2.9,17,.04]].map(([x,z,w,d])=>{const m=new T.Mesh(new T.BoxGeometry(w,.03,d),new T.MeshBasicMaterial({color:new T.Color(4,.25,2.2),transparent:true,opacity:0}));m.position.set(x,.3,z);scene.add(m);return m});
const toolbar=(()=>{const c=mk(640,120),g=c.getContext('2d');g.fillStyle='#0d0e11';g.beginPath();g.rect(0,0,640,120);g.fill();g.fillStyle='#f7f6f2';g.font='700 54px Georgia,serif';g.textBaseline='middle';g.fillText('B',46,62);g.font='italic 54px Georgia,serif';g.fillText('I',128,62);g.font=`500 44px ${FS}`;g.fillText('－ 33 ＋',200,62);
  for(let i=0;i<3;i++){g.fillRect(470,34+i*22,i===1?70:110,9)}g.fillStyle='#12c257';g.fillRect(36,98,48,8);const m=new T.Mesh(new T.PlaneGeometry(4.2,.8),new T.MeshBasicMaterial({map:tex(c),transparent:true,opacity:0}));scene.add(m);return m})();

// ---------------------------------------------------------------- camera shots and moods
const fit=()=>{const t=Math.tan(14*Math.PI/180);return Math.max(4.5/t,8/(t*cam.aspect))*1.002};
const SHOT={boring:()=>({p:[0,fit(),.03],l:[0,0,0],ap:0}),
 cover:q=>q<.36?{p:[0,fit(),.03],l:[0,0,0],ap:0,st:.6}:{p:[-11.5,7.6,18],l:[-3.4,.9,.6],ap:.03,st:2.2},
 say:()=>({p:[-22,6.4,13.5],l:[-12.6,.6,1.2],ap:.035}),ripple:()=>({p:[-7,11.5,14.5],l:[-3.2,0,.2],ap:.03}),who:()=>({p:[-16.5,3.6,12.5],l:[-12.3,1.8,3],ap:.05}),
 draw:()=>({p:[-1,13.5,13],l:[-2.6,0,.2],ap:.026}),fill:()=>({p:[-10,7.5,15.5],l:[-4.6,.4,.6],ap:.03}),
 canvas:q=>q>.5&&q<.78?{p:[-9,3.4,17],l:[-3.4,1.9,0],ap:.03}:{p:[-6.5,10,15.5],l:[-3.6,0,0],ap:.028},
 hundred:()=>({p:[-5,3.2,27],l:[-4.2,5.4,-4],ap:.02}),pick:()=>({p:[0,4.8,23],l:[0,3.5,0],ap:.03}),
 three:()=>({p:[0,6.2,27],l:[0,3.9,-5],ap:.014}),edit:()=>({p:[1,11,15.5],l:[-5,0,1.4],ap:.03}),
 check:()=>({p:[-10,10.5,20],l:[-6.4,1.2,-1],ap:.022}),ship:q=>q<.45?{p:[16,7.5,25],l:[3.4,3.4,0],ap:.022}:{p:[-27,9.5,21],l:[-15.5,1.4,1.4],ap:.026},
 next:()=>({p:[-22,7,25],l:[-11.5,1.6,0],ap:.02}),end:()=>({p:[0,5.4,25],l:[0,3.3,4],ap:.016})};
// [sun elevation, azimuth, sun, sky, dusk, screens]
const MOOD={boring:[86,0,0,0,0,0],cover:[30,-52,1.9,.36,0,0],say:[30,-52,1.9,.36,0,0],ripple:[36,-46,1.8,.4,0,0],who:[26,-58,1.9,.34,0,0],draw:[52,-34,1.55,.46,0,0],fill:[44,-40,1.6,.42,0,0],
 canvas:[48,-30,1.6,.44,0,0],hundred:[20,-66,1.9,.32,.3,0],pick:[18,-68,1.85,.3,.4,0],three:[9,-74,.3,.13,1,1],edit:[58,24,1.3,.26,.55,.12],check:[36,42,1.75,.4,.1,0],ship:[34,46,1.75,.4,0,0],next:[17,62,1.8,.3,.35,.5],end:[40,-34,1.7,.42,0,0]};
const C={px:0,py:fit(),pz:.03,lx:0,ly:0,lz:0,ap:0,el:86,az:0,sun:0,sky:0,dusk:0,scr:0,v:{}};
function damp(k,target,st,dt){const om=2/st,x=om*dt,e=1/(1+x+.48*x*x+.235*x*x*x),ch=C[k]-target,v=C.v[k]||0,tmp=(v+om*ch)*dt;C.v[k]=(v-om*tmp)*e;C[k]=target+(ch+tmp)*e}

// ---------------------------------------------------------------- frame
let q=1;const tmpQ=new T.Quaternion(),tmpV=new T.Vector3(),tags=[$('#t0'),$('#t1'),$('#t2')];
function update(dt,t){
  if(!window.__frz)for(let i=0;i<NB;i++){const tg=i<=cur?1:0;if(p[i]<tg)p[i]=Math.min(1,p[i]+dt/BEATS[i].dur);else if(p[i]>tg)p[i]=Math.max(0,p[i]-dt/.5)}
  if(started&&playing&&p[cur]>=1){holdT+=dt;if(holdT>BEATS[cur].hold&&cur<NB-1)go(cur+1)}
  const id=BEATS[cur].id,sh=SHOT[id](p[cur]),md=MOOD[id],st=sh.st||(1.5),nar=clamp(1.75/cam.aspect,1,2.4);
  const lx=sh.l[0]*(cam.aspect<1.2?.15:1),px=lx+(sh.p[0]-sh.l[0])*nar,py=sh.l[1]+(sh.p[1]-sh.l[1])*nar,pz=sh.l[2]+(sh.p[2]-sh.l[2])*nar;
  if(id==='boring'){C.px=sh.p[0];C.py=sh.p[1];C.pz=sh.p[2];C.lx=C.ly=C.lz=0}
  else{damp('px',px,st,dt);damp('py',py,st,dt);damp('pz',pz,st,dt);damp('lx',lx,st,dt);damp('ly',sh.l[1],st,dt);damp('lz',sh.l[2],st,dt)}
  damp('ap',sh.ap,1.2,dt);['el','az','sun','sky','dusk','scr'].forEach((k,i)=>damp(k,md[i],1.6,dt));
  const cine=id==='boring'?0:ss(seg(p[1],.03,.2));U.cine.value=cine;U.curl.value=1-ss(seg(p[3],0,.12));U.time.value=t;
  const dr=cine*.35;cam.position.set(C.px+Math.sin(t*.21)*dr,C.py+Math.sin(t*.17+1)*dr*.6,C.pz+Math.cos(t*.19)*dr);cam.lookAt(C.lx,C.ly,C.lz);
  // light
  const el=C.el*Math.PI/180,az=C.az*Math.PI/180,low=1-clamp(C.el/45);sun.position.set(Math.sin(az)*Math.cos(el)*60,Math.sin(el)*60,-Math.cos(az)*Math.cos(el)*60*-1);
  sun.position.set(Math.sin(az)*Math.cos(el)*60,Math.sin(el)*60,Math.cos(el)*Math.cos(az)*-60);
  sun.intensity=C.sun;sun.color.setRGB(1,lerp(.95,.62,low*low),lerp(.88,.32,low*low));
  hemi.intensity=C.sky;hemi.color.setRGB(lerp(.86,.2,C.dusk),lerp(.92,.3,C.dusk),lerp(1,.72,C.dusk));hemi.groundColor.setRGB(.05,.11,.08);
  const fogc=tmpV.set(lerp(.012,.004,C.dusk),lerp(.045,.012,C.dusk),lerp(.032,.03,C.dusk)).multiplyScalar(cine);scene.fog.color.setRGB(fogc.x,fogc.y,fogc.z);scene.background.copy(scene.fog.color);
  scene.traverse(o=>{if(o.material&&o.material.envMapIntensity!==undefined&&o.userData.e0===undefined)o.userData.e0=o.material.envMapIntensity});
  drawSheet();sheetM.emissiveIntensity=1-cine;sheetM.envMapIntensity=.25*cine;
  base.material.opacity=p[5]>=.08?ss(seg(p[7],.82,.97)):0;base.visible=base.material.opacity>.01;
  // blocks
  blocks.forEach((o,i)=>{const s=blockPose(i,t);o.grp.visible=s.s>.01;o.grp.position.set(s.x,.03+s.y,s.z);o.grp.rotation.set(s.rx,s.ry,0);o.grp.scale.setScalar(Math.max(s.s,.001));
    o.body.scale.y=s.h;o.body.position.y=s.h/2;[o.A,o.B,o.C].forEach((m,j)=>{if(m)m.position.y=s.h+.004*(j+1)});o.B.material.opacity=s.mB;o.B.visible=s.mB>.01;if(o.C){o.C.material.opacity=s.mC?1:0;o.C.visible=!!s.mC}
    o.body.material.color.copy(col(s.mB>.5?(o.b.k==='btn'?'#d97f70':o.b.k==='card'?'#d8d2c4':o.b.k==='hero'?'#3b3f38':'#141b2e'):'#ffffff'))});
  // pencil + girl
  const pp=pencilPose(t);pencil.position.copy(pp.tip);tmpQ.setFromUnitVectors(UP,pp.dir);pencil.quaternion.copy(tmpQ);
  const gg=girlGoal(pp),om=2/.55,ax=G.x-gg[0],az2=G.z-gg[1];
  {const x=om*dt,e=1/(1+x+.48*x*x+.235*x*x*x);let tm=(G.vx+om*ax)*dt;G.vx=(G.vx-om*tm)*e;G.x=gg[0]+(ax+tm)*e;tm=(G.vz+om*az2)*dt;G.vz=(G.vz-om*tm)*e;G.z=gg[1]+(az2+tm)*e}
  const sp=Math.hypot(G.vx,G.vz);G.walk+=sp*dt*1.5;const mv=clamp(sp/2.5);let fr=sp>1.2&&pp.drawing!==1?Math.atan2(G.vx,G.vz):gg[2];
  let da=fr-G.ry;da=Math.atan2(Math.sin(da),Math.cos(da));G.ry+=da*(1-Math.exp(-dt*7));
  const jump=id==='ripple'?bump(seg(p[3],.36,.46))+bump(seg(p[3],.66,.76)):id==='end'?Math.abs(Math.sin(t*3.2))*.5*seg(p[15],.6,1):id==='hundred'?bump(seg(p[8],.1,.3))*.8:0;
  const jmp=id==='end'?bump(seg((t%3.2)/3.2,0,.16))*.4*seg(p[15],.6,1):jump,q=p[cur];
  girl.position.set(G.x,jmp*1.1,G.z);girl.rotation.y=G.ry+FACE;
  let em=null,ek=0;
  if(RIG.ready){const B=RIG.b,hd=[Math.sin(t*2.1)*.02,Math.sin(t*.6)*.22*(1-mv),Math.sin(t*.43+1)*.05],nod=k=>{hd[0]+=Math.max(0,Math.sin(t*5))*.22*k};let gl='idle',gr='idle',lean=0,sway=Math.sin(t*.8)*.025*(1-mv);
   switch(id){
    case'cover':if(seg(q,.6,.66)*(1-seg(q,.93,1))>.5){gr='wave';hd[1]=0;hd[2]+=.12}break;
    case'say':gr='think';hd[0]+=.1;hd[2]+=Math.sin(t*1.3)*.16;em='?';ek=seg(q,.35,.45)*(1-seg(q,.9,1));break;
    case'ripple':{const k=bump(seg(q,.36,.5))+bump(seg(q,.66,.8));if(k>.25){gl=gr='gasp';lean=-.1}hd[1]+=Math.sin(t*10)*.3*seg(q,.84,.88)*(1-seg(q,.96,1));em='!';ek=clamp(k*2);break}
    case'who':gl=gr='shrug';hd[2]+=Math.sin(t*1.1)*.16;break;
    case'draw':hd[0]+=.25;nod(seg(q,.85,.95));break;
    case'fill':gl=gr='hips';nod(seg(q,.5,.6));em='♪';ek=seg(q,.6,.7);break;
    case'canvas':if(q<.2){gl=gr='push';lean=.28}else if(q>.55&&q<.85)gr='point';hd[0]+=.1;break;
    case'hundred':hd[0]-=.4;if(q>.1&&q<.4)gl=gr='cheer';em='!';ek=bump(seg(q,.1,.45));break;
    case'pick':hd[0]-=.36;if(q>.3&&q<.85)gr='up';em='♥';ek=seg(q,.55,.65);break;
    case'three':gl=gr='hips';hd[0]-=.1;hd[1]=Math.sin(t*.7)*.5;break;
    case'edit':if(q>.34&&q<.48){gl=gr='push';lean=.28}hd[0]+=.12;nod(seg(q,.8,.9));break;
    case'check':gl=gr='hips';nod(seg(q,.3,.4));em='✓';ek=seg(q,.7,.8);break;
    case'ship':if(q>.78)gr='wave';break;
    case'next':if(q>.3)gl='hips';hd[1]+=Math.sin(t*.9)*.15;break;
    case'end':if(q>.6){gr='wave';gl='hips';hd[1]=0}em='♪';ek=seg(q,.7,.8);break}
   const ka=1-Math.exp(-dt*9);RIG.ww+=(mv-RIG.ww)*(1-Math.exp(-dt*8));RIG.walk.setEffectiveWeight(Math.max(.001,RIG.ww));RIG.walk.setEffectiveTimeScale(clamp(sp/1.74,.7,2.2));RIG.mx.update(dt);
   // the walk clip travels; hold her hips over the spot the deck puts her
   const m=RIG.m;m.position.x=m.position.z=0;girl.updateMatrixWorld(true);girlIn.worldToLocal(B.Hip.getWorldPosition(_v1));m.position.x=RIG.hip0.x-_v1.x;m.position.z=RIG.hip0.z-_v1.z;
   girl.updateMatrixWorld(true);girl.getWorldQuaternion(girlQ);
   RIG.sp[0]+=(lean+.06*mv-RIG.sp[0])*ka;RIG.sp[1]+=(sway-RIG.sp[1])*ka;turn(B.Spine01,RIG.sp[0]+Math.sin(t*2.1)*.012,0,RIG.sp[1]);
   [['L',gl,1],['R',gr,-1]].forEach(([sd,ge,sx])=>{const S=RIG.arm[sd],P=ARM[ge],o=ge==='wave'?Math.sin(t*9)*.42:ge==='cheer'?Math.sin(t*10+sx)*.2:0;
    S.u.lerp(_v1.set(P[0][0]*sx,P[0][1],P[0][2]),ka);S.f.lerp(_v1.set((P[1][0]+o)*sx,P[1][1],P[1][2]),ka);S.k+=((ge==='idle'?1-RIG.ww:1)-S.k)*ka;
    aim(B[sd+'_Upperarm'],B[sd+'_Forearm'],S.u,S.k);aim(B[sd+'_Forearm'],B[sd+'_Hand'],S.f,S.k)});
   for(let i=0;i<3;i++)RIG.hd[i]+=(hd[i]-RIG.hd[i])*ka;turn(B.Head,RIG.hd[0],RIG.hd[1],RIG.hd[2])}
  const br=1+Math.sin(t*2.1)*.008;girlIn.scale.set(1,br*(1+jmp*.05),1);
  if(em){emo.material.map=EMO[em]}const es=eo(clamp(ek))*(1+Math.sin(t*3)*.04);emo.visible=es>.02;emo.scale.setScalar(1.25*es);if(RIG.ready)RIG.b.Head.getWorldPosition(_v1);else _v1.set(G.x,2.6,G.z);emo.position.set(_v1.x,_v1.y+.78+es*.12,_v1.z);
  if(window.__cam){const c=window.__cam;cam.position.set(G.x+c[0],c[1],G.z+c[2]);cam.lookAt(G.x,1.9,G.z)}
  // notes
  NOTES.forEach((o,i)=>{const n=o.n;let k,x=n[2],z=n[3],y,r=n[4],tilt=0;
    if(i<3){const q=seg(p[2],.08+i*.24,.34+i*.24);k=q>0?1:0;const f=eio(q);y=.05+i*.012+(1-f)*(1-f)*11;tilt=(1-f)*1.1;x+=(1-f)*-2;r+=(1-f)*1.6;k*=1-ss(seg(p[10],0,.2))}
    else{const q=eio(seg(p[11],.34,.46));k=p[11]>.3?1:0;x=lerp(14.5,n[2],q);y=.05;k*=1-ss(seg(p[13],.5,.7))}
    o.g.visible=k>.01;o.g.scale.setScalar(Math.max(k,.001));o.g.position.set(x,y,z);o.g.rotation.set(tilt,r,tilt*.5)});
  // 100 cards
  cards.visible=p[8]>0&&p[10]<.3;cardM.uniforms.uLit.value=lerp(1.05,.75,C.dusk);
  if(cards.visible){for(let i=0;i<NC;i++){const s=cardPose(i,false,t);dm.position.set(s.x,s.y,s.z);dm.rotation.set(s.rx,s.ry,0);dm.scale.setScalar(Math.max(s.sc,.0001));dm.updateMatrix();cards.setMatrixAt(i,dm.matrix)}cards.instanceMatrix.needsUpdate=true}
  picks.forEach((o,i)=>{const s=cardPose(i,true,t);o.m.visible=p[8]>0&&s.sc>.02;o.m.position.set(s.x,s.y,s.z);o.m.rotation.set(s.rx,s.ry,0);o.m.scale.setScalar(Math.max(s.sc,.0001));o.m.material.color.setScalar(lerp(1,.8,C.dusk))});
  // screens
  SCR.forEach((s,i)=>{const up=p[10]>0?back(seg(p[10],.04+i*.1,.4+i*.1))*(1-eo(seg(p[11],0,.14))+ss(seg(p[14],0,.8))-ss(seg(p[15],0,.3))):0;s.g.visible=up>.01;s.g.scale.set(1.3,1.3*Math.max(up,.001),1.3);s.g.position.y=-3+6.4*up;
    const on=ss(seg(p[10],.36+i*.1,.5+i*.1));s.m.color.setScalar(on*lerp(1,2.1,clamp(C.dusk*1.2)));s.l.intensity=on*C.scr*5.5*(s.g.visible?1:0);
    const tg=tags[i];if(id==='three'&&on>.5){tmpV.set(s.x,.15,-8.2).project(cam);tg.style.opacity=1;tg.style.left=(tmpV.x*.5+.5)*innerWidth+'px';tg.style.top=(-tmpV.y*.5+.5)*innerHeight+'px'}else tg.style.opacity=0});
  // edit ring
  const rg=p[11]>0?seg(p[11],.06,.3)*(1-seg(p[12],0,.12)):0;ring.visible=rg>0;ring.geometry.setDrawRange(0,Math.floor(rg*220)*8*6);
  // checks / versions
  blocks.forEach((o,i)=>{const s=checks[i],k=back(seg(p[12],.08+i*.045,.2+i*.045))*(1-seg(p[13],0,.12)),isH=i===4,fix=seg(p[12],.6,.68);
    const sc=(isH?k*step01(fix):k)*.95;s.visible=sc>.02;s.scale.setScalar(Math.max(sc,.001));s.position.set(o.cx,1.5+H3[i]*.4,o.cz);
    if(isH){const w=k*(1-step01(fix))*.95*(1+.12*Math.sin(t*9));warn.visible=w>.02;warn.scale.setScalar(Math.max(w,.001));warn.position.copy(s.position)}});
  vers.forEach(v=>{const k=back(seg(p[12],.62+v.i*.08,.8+v.i*.08))*(1-eo(seg(p[13],0,.15)));v.m.visible=k>.02;v.m.scale.setScalar(Math.max(k,.001));v.m.position.set(-7+v.i*3.6,2.1+v.i*.5,-6.4-v.i*1.5);v.m.rotation.set(-.1,.22,0)});
  // phone, crate, files
  {const k=back(seg(p[13],.04,.24))*(1-ss(seg(p[15],0,.3)));phone.visible=k>.02;phone.scale.setScalar(Math.max(k,.001));phone.position.set(11.6,4.6*k,-1);phone.rotation.set(-.14,-.42+Math.sin(t*.6)*.05,0)}
  {const k=back(seg(p[13],.45,.6))*(1-ss(seg(p[15],0,.3)));crate.visible=k>.02;crate.scale.setScalar(Math.max(k,.001));crate.lid.rotation.x=lerp(-2.2,0,eio(seg(p[13],.9,1)))}
  FILES.forEach((f,i)=>{const q=seg(p[13],.56+i*.065,.72+i*.065),e=eio(q);f.m.visible=q>0&&q<1;f.m.position.set(lerp(-4+i*2,-11.6,e),.4+Math.sin(Math.PI*e)*5.5+(1-e)*.2,lerp(1,2.2,e));f.m.rotation.set(lerp(-1.57,0,Math.sin(Math.PI*e)),e*6.3,0);f.m.scale.setScalar(1-.5*seg(q,.8,1))});
  QR.forEach((q,i)=>{const k=back(seg(p[15],.1+i*.15,.5+i*.15));q.g.visible=k>.02;q.g.scale.setScalar(Math.max(k,.001));q.g.position.set(q.x,2.75*k+.02,5.6);q.g.rotation.set(-.08,0,0)});
  // canvas tools
  const g1=bump(seg(p[7],.15,.3));guides.forEach(g=>{g.material.opacity=g1;g.visible=g1>.01});
  const tb=bump(seg(p[7],.26,.5));toolbar.visible=tb>.01;toolbar.material.opacity=clamp(tb*1.6);toolbar.position.set(blocks[1].cx,1.25,blocks[1].cz-.9);toolbar.quaternion.copy(cam.quaternion);
  // html bits
  caps.forEach(c=>{const on=+c.dataset.b===cur&&p[cur]>=(+c.dataset.after||0);if(on!==c.classList.contains('on'))c.classList.toggle('on',on)});
  if(id==='fill'){const bs=$('#fill').children;let n=0;for(const b of bs){if(b.tagName==='B'){b.style.maxWidth=(seg(p[6],.12+n*.2,.3+n*.2)*18)+'em';n++}}}
  if(id==='canvas'){const q=p[7],a=q<.08?-1:q<.26?0:q<.5?1:q<.78?2:3;[...$('#tools').children].forEach((li,i)=>li.classList.toggle('on',i===a||(q>=1&&false)))}
  if(id==='hundred')$('#hundred').textContent=Math.round(100*eo(seg(p[8],.1,.75)));
}
const step01=x=>x>=1?1:0;let FACE=0;

function render(t){
  renderer.setRenderTarget(rtScene);renderer.clear();renderer.render(scene,cam);
  const u=pDof.u;u.tC.value=rtScene.texture;u.tD.value=rtScene.depthTexture;u.uPx.value.set(1/W*(W/H<1?1:H/W)*1,1/H);u.uPx.value.set(H/W/1000*1,1/1000);
  u.uNear.value=cam.near;u.uFar.value=cam.far;u.uFocus.value=Math.hypot(C.px-C.lx,C.py-C.ly,C.pz-C.lz);u.uAp.value=window.__cam?0:C.ap*U.cine.value;pDof.render(rtDof);
  let src=rtDof;for(let i=0;i<6;i++){pDown.u.tA.value=src.texture;pDown.u.uPx.value.set(.5/src.width,.5/src.height);pDown.u.uThr.value=i?0:1.7;pDown.render(rtB[i]);src=rtB[i]}
  for(let i=4;i>=0;i--){pUp.u.tA.value=src.texture;pUp.u.tB.value=rtB[i].texture;pUp.u.uPx.value.set(.5/src.width,.5/src.height);pUp.render(rtU[i]);src=rtU[i]}
  const o=pOut.u;o.tC.value=rtDof.texture;o.tBl.value=src.texture;o.uCine.value=U.cine.value;o.uTime.value=t;o.uExp.value=lerp(.95,1.25,C.dusk);o.uBloom.value=.16;o.uRes.value.set(W,H);pOut.render(null);
}
function resize(){const w=cv.clientWidth,h=cv.clientHeight,dpr=Math.min(devicePixelRatio||1,2);scale=small()?Math.min(dpr,2):Math.max(1.5,Math.min(dpr,2));if(w*h*scale*scale>5.2e6)scale=Math.sqrt(5.2e6/(w*h));scale*=q;
  W=Math.max(2,Math.round(w*scale));H=Math.max(2,Math.round(h*scale));renderer.setPixelRatio(1);renderer.setSize(W,H,false);rtScene.setSize(W,H);rtDof.setSize(W,H);
  let bw=W,bh=H;rtB.forEach((r,i)=>{bw=Math.max(2,bw>>1);bh=Math.max(2,bh>>1);r.setSize(bw,bh);if(i<5)rtU[i].setSize(bw,bh)});cam.aspect=w/h;cam.updateProjectionMatrix()}
new ResizeObserver(resize).observe(cv);resize();

// ---------------------------------------------------------------- music (made here, nothing sampled)
let ac=null,master=null,muted=false,nextBar=0,bar=0;
const hz=m=>440*Math.pow(2,(m-69)/12),PROG=[[48,[60,64,67,71]],[43,[59,62,67,74]],[45,[60,64,69,72]],[41,[60,65,69,76]]];
function tone(type,f,t,d,g,dest,dec){const o=ac.createOscillator(),v=ac.createGain();o.type=type;o.frequency.value=f;v.gain.setValueAtTime(.0001,t);v.gain.linearRampToValueAtTime(g,t+.012);v.gain.exponentialRampToValueAtTime(.0001,t+d*(dec||1));o.connect(v);v.connect(dest);o.start(t);o.stop(t+d+.1)}
function hit(t,g,f,d){const n=ac.createBufferSource(),b=ac.createBuffer(1,2205,44100),ch=b.getChannelData(0);for(let i=0;i<2205;i++)ch[i]=(Math.random()*2-1)*Math.pow(1-i/2205,d);n.buffer=b;const fl=ac.createBiquadFilter();fl.type='highpass';fl.frequency.value=f;const v=ac.createGain();v.gain.value=g;n.connect(fl);fl.connect(v);v.connect(master);n.start(t)}
function schedule(){if(!ac||ac.state!=='running')return;const beat=60/92;while(nextBar<ac.currentTime+.35){const t0=nextBar,[root,ch]=PROG[bar%4],lv=cur<1?0:cur<5?1:cur<14?2:1,fin=cur===NB-1&&p[cur]>=1;
  [[0,1.5],[1.5,2.5]].forEach(([b,d])=>ch.forEach((m,k)=>{tone('sine',hz(m),t0+b*beat+k*.012,d*beat,.05,master);tone('triangle',hz(m)*2,t0+b*beat+k*.012,d*beat*.5,.012,master)}));
  if(lv>0){tone('sine',hz(root-12),t0,beat*2.4,.16,master);tone('sine',hz(root-12),t0+beat*2.5,beat*1.3,.12,master)}
  if(lv>1&&!fin){for(let k=0;k<4;k++){if(k%2===0){const o=ac.createOscillator(),v=ac.createGain();o.frequency.setValueAtTime(120,t0+k*beat);o.frequency.exponentialRampToValueAtTime(42,t0+k*beat+.12);v.gain.setValueAtTime(.3,t0+k*beat);v.gain.exponentialRampToValueAtTime(.0001,t0+k*beat+.26);o.connect(v);v.connect(master);o.start(t0+k*beat);o.stop(t0+k*beat+.3)}else hit(t0+k*beat,.05,1800,2)}
    for(let k=0;k<8;k++)hit(t0+k*beat/2,k%2?.022:.012,6000,5)}
  if(lv>0&&bar%2===0&&bar>3)[72,74,76,79].forEach((m,k)=>tone('sine',hz([72,74,76,79,76,74,72,67][(bar/2+k)%8]),t0+k*beat,1.2,.03,master));
  nextBar+=beat*4;bar++}}
function startAudio(){if(ac)return;try{ac=new (window.AudioContext||window.webkitAudioContext)();master=ac.createGain();master.gain.value=muted?0:.55;const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=5200;
  const dl=ac.createDelay();dl.delayTime.value=.326;const fb=ac.createGain();fb.gain.value=.26;master.connect(lp);lp.connect(ac.destination);lp.connect(dl);dl.connect(fb);fb.connect(dl);fb.connect(ac.destination);nextBar=ac.currentTime+.1}catch(e){ac=null}}

// ---------------------------------------------------------------- controls
const caps=[...document.querySelectorAll('.cap')];
function go(n,user){n=clamp(n,0,NB-1);if(n===cur)return;cur=n;holdT=0;if(user){for(let i=0;i<NB;i++)p[i]=i<n?1:(i===n?0:0)}
  const ac0=caps.find(c=>+c.dataset.b===cur);document.body.classList.toggle('scrim',!!ac0&&!ac0.classList.contains('top')&&!ac0.classList.contains('mid'));document.body.classList.toggle('scrimtop',!!ac0&&ac0.classList.contains('top'));$('#page').textContent=BEATS[cur].page;$('#bar i').style.width=(cur/(NB-1)*100)+'%';
  try{history.replaceState(null,'','#'+BEATS[cur].id)}catch(e){}}
function begin(){if(started)return;started=true;document.body.classList.add('live');startAudio();SCR.forEach(s=>s.v.play().catch(()=>{}));go(1)}
function setPlay(v){playing=v;$('#iPlay').setAttribute('d',v?'M7 5h4v14H7zM14 5h4v14h-4z':'M7 5l12 7-12 7z')}
cv.addEventListener('click',()=>{if(!started)begin();else go(cur+1,true)});
addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!started)begin();else setPlay(!playing)}else if(e.key==='ArrowRight'||e.key==='PageDown'){if(!started)begin();else go(cur+1,true)}else if(e.key==='ArrowLeft'||e.key==='PageUp'){if(started)go(Math.max(1,cur-1),true)}else if(e.key==='m'||e.key==='M')$('#bSnd').click();else if(e.key==='f'||e.key==='F')$('#bFull').click()});
$('#bPrev').onclick=()=>started&&go(Math.max(1,cur-1),true);$('#bNext').onclick=()=>started?go(cur+1,true):begin();$('#bPlay').onclick=()=>started?setPlay(!playing):begin();
$('#bSnd').onclick=()=>{muted=!muted;if(master)master.gain.value=muted?0:.55;$('#bSnd').style.opacity=muted?.45:1};
$('#bFull').onclick=()=>{const d=document;if(d.fullscreenElement)d.exitFullscreen();else d.documentElement.requestFullscreen&&d.documentElement.requestFullscreen().catch(()=>{})};
let mt=0;addEventListener('pointermove',()=>{document.body.classList.add('move');clearTimeout(mt);mt=setTimeout(()=>document.body.classList.remove('move'),2200)});
document.addEventListener('visibilitychange',()=>{if(ac)document.hidden?ac.suspend():ac.resume()});

// ---------------------------------------------------------------- assets, then run
function redraw(){drawBlocks();drawNotes();drawPicks();drawPage();drawVers();drawPhone();drawCrate();drawFiles();drawQR();sheetKey=''}
redraw();
Promise.all(['photo1.jpg','qr-site.png','qr-github.png',...PICK.map(q=>'anim-'+q[0]+'.jpg')].map(loadImg)).then(redraw);
if(document.fonts&&document.fonts.load)Promise.all([document.fonts.load(`900 40px "Noto Serif TC"`,'讓讀完的書繼續流轉'),document.fonts.load(`700 40px "Noto Sans TC"`,'二手書交換我要報名帶來登記換走版本頁面資料圖片字型動畫設定網站卡片換成暖色照片放右邊大一點不是上角標題要跟著動曲線文數遞增手繪螢光記流漸層液態填充按鈕環繞示扇形展開圓遮罩擴透視傾斜表長出值儀掃描粒子星座連專案'),document.fonts.load(`400 40px "Noto Sans TC"`,'看看怎麼換，報名來圖書館交換。一本以上讀完狀況良好的在角填張推薦小卡挑想帶回家櫃常見問題'),document.fonts.load(`500 40px "Noto Sans TC"`,'怎麼換書櫃一角常見問題報名')]).then(redraw).catch(()=>{});
const h0=location.hash.slice(1),hi=BEATS.findIndex(b=>b.id===h0);
if(hi>0){started=true;document.body.classList.add('live');cur=0;go(hi,true);for(let i=0;i<=hi;i++)p[i]=1;playing=false;setPlay(false);C.py=20;U.cine.value=1}
let last=performance.now(),ft=0,fn=0;
function frame(now){const raw=now-last,dt=Math.min(.05,raw/1000);last=now;if(started&&!document.hidden&&raw<400){ft+=raw;if(++fn===50){const avg=ft/fn;ft=fn=0;if(avg>36&&q>.75){q*=.9;resize()}}}clock+=dt;update(dt,clock);render(clock);schedule();requestAnimationFrame(frame)}
window.__s2s={go:(n)=>{started=true;document.body.classList.add('live');go(n,true)},set:(n,q)=>{started=true;playing=false;document.body.classList.add('live');cur=-1;go(n,true);for(let i=0;i<NB;i++)p[i]=i<n?1:0;p[n]=q},p,get cur(){return cur},warp:(s)=>{for(let i=0;i<s*30;i++){clock+=1/30;update(1/30,clock)}}};
requestAnimationFrame(frame);
}
