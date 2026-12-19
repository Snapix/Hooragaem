import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './style.css';
const scene=new THREE.Scene();scene.background=new THREE.Color(0xb9d8ec);scene.fog=new THREE.Fog(0xcfe3ee,34,90);
const camera=new THREE.PerspectiveCamera(76,innerWidth/innerHeight,.06,70);camera.rotation.order='YXZ';
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;document.querySelector('#game').appendChild(renderer.domElement);
// Image-based lighting for soft, natural reflections on glass, ceramic, metal and wood
const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.55;pmrem.dispose();
const mats={};function material(n,c,r=.82,m=0){return mats[n]??(mats[n]=new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m}));}
function noise(base,dark,light){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle=base;x.fillRect(0,0,256,256);for(let i=0;i<3600;i++){x.globalAlpha=Math.random()*.22;x.fillStyle=Math.random()>.5?light:dark;const s=Math.random()*5+1;x.fillRect(Math.random()*256,Math.random()*256,s,s);}x.globalAlpha=1;const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return t;}
function tex(n,b,d,l,rx=2,ry=2){const t=noise(b,d,l);t.repeat.set(rx,ry);mats[n]=new THREE.MeshStandardMaterial({map:t,roughness:.9});return mats[n];}
tex('wall','#e8dfcf','#c9bda9','#fff8e9');tex('wallpaper','#d8d0bd','#c7b99f','#eee6d5',3,3);tex('wood','#a8794e','#795333','#d5ad7c');tex('floor','#b58b5d','#88633f','#e0bd8e',5,8);tex('tile','#c9c8bd','#aaa99e','#e8e6db',6,6);tex('fabric','#c2b8a5','#9f927e','#e0d6c4',3,3);
const trim=material('trim',0xeee4d2),brass=material('brass',0xb28a4e,.34,.55),black=material('black',0x343536,.4,.15),glass=new THREE.MeshStandardMaterial({color:0xc6e5f4,roughness:.12,metalness:.05,transparent:true,opacity:.22,side:THREE.DoubleSide}),ceramic=material('ceramic',0xf1eee6,.22),linen=material('linen',0xd8cbb5),leaf=material('leaf',0x54834a),paper=material('paper',0xf0e5ce),wood=material('wood-solid',0x9a7048),darkWood=material('dark-wood',0x68482e);
function box(p,x,y,z,w,h,d,m,o={}){const a=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);a.position.set(x,y,z);a.castShadow=o.cast!==false;a.receiveShadow=true;if(o.rx)a.rotation.x=o.rx;if(o.ry)a.rotation.y=o.ry;if(o.rz)a.rotation.z=o.rz;p.add(a);return a;}
function sphere(p,x,y,z,r,m,sx=1,sy=1,sz=1){const a=new THREE.Mesh(new THREE.SphereGeometry(r,16,12),m);a.position.set(x,y,z);a.scale.set(sx,sy,sz);a.castShadow=true;a.receiveShadow=true;p.add(a);return a;}
function cyl(p,x,y,z,rt,rb,h,m){const a=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,16),m);a.position.set(x,y,z);a.castShadow=true;a.receiveShadow=true;p.add(a);return a;}
function group(p,x=0,y=0,z=0){const a=new THREE.Group();a.position.set(x,y,z);p.add(a);return a;}
function point(p,x,y,z,c,i,dist){const l=new THREE.PointLight(c,i,dist,2);l.position.set(x,y,z);l.castShadow=true;l.shadow.mapSize.set(512,512);l.shadow.bias=-.004;l.shadow.normalBias=.04;p.add(l);return l;}
function decal(p,x,y,z,w,h,color,rot=0,op=.7){const c=document.createElement('canvas');c.width=c.height=256;const q=c.getContext('2d'),g=q.createRadialGradient(128,128,4,128,128,120);g.addColorStop(0,color);g.addColorStop(.35,color);g.addColorStop(1,'rgba(0,0,0,0)');q.fillStyle=g;q.fillRect(0,0,256,256);for(let i=0;i<28;i++){q.globalAlpha=Math.random()*.4;q.fillStyle=color;q.beginPath();q.arc(Math.random()*256,Math.random()*256,Math.random()*9+1,0,Math.PI*2);q.fill();}const t=new THREE.CanvasTexture(c),a=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,opacity:op,side:THREE.DoubleSide}));a.position.set(x,y,z);a.rotation.y=rot;p.add(a);return a;}
function lamp(p,x,y,z,color=0xe7a95d,intensity=1.1){const g=group(p,x,y,z);cyl(g,0,.05,0,.1,.12,.1,brass);cyl(g,0,.23,0,.018,.02,.3,brass);const sh=new THREE.Mesh(new THREE.CylinderGeometry(.12,.2,.2,16,1,true),linen);sh.position.y=.43;g.add(sh);sphere(g,0,.32,0,.055,material('bulb'+color,color,.25));point(g,0,.32,0,color,intensity,5);return g;}
const house=group(scene);
// Daytime garden beyond the real window openings
const lawnMat=material('lawn',0x78a95c),barkMat=material('bark',0x79563a);
const flowerMats=[material('flower1',0xf3e5bf),material('flower2',0xe7a7a0),material('flower3',0xf2c85f)];
box(scene,0,-.48,0,100,.18,100,lawnMat,{cast:false});
for(const side of [-1,1]){
 for(let i=0;i<13;i++){
  const z=-19+i*3.2,x=side*(9.5+(i%3)*.8);
  cyl(scene,x,1.2,z,.18,.26,2.4,barkMat);
  sphere(scene,x,3.1,z,1.15,material('treeLeaves'+side+i,0x477b42),1.15,1.35,1.05);
  sphere(scene,x-.5,3.5,z+.25,.72,material('treeLight'+side+i,0x5b914d),1.1,1.1,1.0);
 }
 for(let i=0;i<24;i++){
  const z=-18+i*1.55,x=side*(9.1+(i%4)*.6);
  sphere(scene,x,.5,z,.55,material('bush'+side+i,0x5d8b48),1.4,.8,1.0);
  for(let j=0;j<3;j++)sphere(scene,x+(Math.random()-.5)*.6,.85,z+(Math.random()-.5)*.6,.08,flowerMats[(i+j)%3]);
 }
}
for(let z=-17;z<18;z+=3.5){box(scene,-12,.55,z,.15,1.1,.15,material('fencepost'+z,0xe7ddc8));box(scene,12,.55,z,.15,1.1,.15,material('fencepostB'+z,0xe7ddc8));}
box(scene,-12,.75,0,.12,.12,36,wood);box(scene,12,.75,0,.12,.12,36,wood);
box(house,0,-.18,0,16,.36,22,material('foundation',0x9a8b76));box(house,0,0,0,15.8,.12,21.8,material('subfloor',0xa88962));for(let z=-10.3;z<10.5;z+=.48)box(house,0,.01,z,15.7,.045,.455,z% .96<.2?wood:material('plank',0xa98054));
function wall(x,y,z,w,h,d,m=mats.wall){return box(house,x,y,z,w,h,d,m);}
wall(0,3.05,-10.95,16,6.1,.3);for(const side of [-7.95,7.95]){for(const [z,len] of [[-9,3.8],[0,9.9],[9,3.8]])wall(side,3.05,z,.3,6.1,len);for(const z of [-6,6]){wall(side,1.44,z,.3,2.88,2.1);wall(side,5.31,z,.3,1.58,2.1);}}wall(-5.8,3.05,10.9,4.3,6.1,.3);wall(5.8,3.05,10.9,4.3,6.1,.3);wall(0,5.1,10.9,7.3,2,.3);
wall(-2.8,3,-4.6,.22,6,.3);wall(2.8,3,-4.6,.22,6,.3);wall(-5.35,3,1.4,5.2,6,.24);wall(5.35,3,1.4,5.2,6,.24);wall(0,3,4.8,.24,6,.3);wall(-4.1,3,6.8,7.7,6,.25);wall(4.1,3,6.8,7.7,6,.25);
box(house,0,6.18,0,16,.24,22,material('ceiling',0xfffcf3),{cast:false});for(const x of [-7.75,7.75])box(house,x,.17,0,.12,.28,21.5,trim);for(const z of [-10.7,10.7])box(house,0,.17,z,15.6,.28,.12,trim);for(let z=-9;z<10;z+=4)box(house,0,6.03,z,15.5,.2,.22,material('beam',0xd8c7aa));
box(house,-4.1,7.1,0,8.6,.25,23,material('roof',0x9c8d78),{rz:.28});box(house,4.1,7.1,0,8.6,.25,23,material('roof2',0x9c8d78),{rz:-.28});box(house,0,8.3,0,.55,.2,23.2,material('roof-ridge',0x8a7c69));{const gs=new THREE.Shape();gs.moveTo(-8.15,6.0);gs.lineTo(8.15,6.0);gs.lineTo(0,8.38);gs.closePath();const gg=new THREE.ExtrudeGeometry(gs,{depth:.3,bevelEnabled:false});for(const z of [-11.1,10.75]){const gm=new THREE.Mesh(gg,mats.wall);gm.position.z=z;gm.castShadow=true;gm.receiveShadow=true;house.add(gm);}}
box(house,0,5.85,11.25,5,.22,2,wood);for(let x=-2.2;x<=2.2;x+=.55)box(house,x,2.8,11.7,.12,5.6,.12,trim);box(house,0,5.65,11.7,5.2,.2,.2,trim);
decal(house,-7.78,4.7,-5,2.3,1.5,'rgba(30,24,18,.7)',Math.PI/2,.8);decal(house,7.78,4.8,5,2,1.4,'rgba(35,25,18,.65)',-Math.PI/2,.8);
const doors=[];function makeDoor(x,z,rot=0,label='Door'){const p=group(house,x,0,z);p.rotation.y=rot;box(p,.48,2.25,0,.98,2.27,.13,material('door'+label,0x49301e));for(const s of [1,-1]){box(p,.48,2.28,s*.07,.78,1.98,.028,wood);for(const y of [.55,1.15,1.75])box(p,.48,y,s*.09,.72,.035,.018,trim);const plate=cyl(p,.84,1.05,s*.08,.05,.05,.03,brass);plate.rotation.x=Math.PI/2;sphere(p,.84,1.05,s*.135,.058,brass);}for(const y of [.35,1.15,1.95]){const h=cyl(p,.02,y,.06,.022,.022,.12,brass);h.rotation.x=Math.PI/2;}const d={pivot:p,open:false,base:rot,label};doors.push(d);return d;}
makeDoor(-2.8,-4.6,0,'Bedroom door');makeDoor(2.8,-4.6,Math.PI,'Study door');makeDoor(-5.35,1.4,Math.PI/2,'Storage door');makeDoor(5.35,1.4,-Math.PI/2,'Bathroom door');makeDoor(0,10.75,Math.PI,'Front door');
const shutterMat=material('shutter',0x7f9a86),shutterSlat=material('shutter-slat',0x6d8773),planterMat=material('planter',0x8a6242);
function windowUnit(x,y,z,w,h,rot=0){const g=group(house,x,y,z);g.rotation.y=rot;box(g,0,0,0,w,h,.1,glass);for(const xx of [-w/2,w/2])box(g,xx,0,.08,.1,h+.2,.12,trim);for(const yy of [-h/2,h/2])box(g,0,yy,.08,w+.2,.1,.12,trim);box(g,0,0,.14,.045,h,.06,trim);box(g,0,0,.14,w,.045,.06,trim);decal(g,0,.1,.09,w*.65,h*.6,'rgba(70,65,52,.35)',0,.4);box(g,0,-h/2-.07,-.1,w+.5,.12,.34,trim);for(const s of [-1,1]){box(g,s*(w/2+.34),0,-.07,.4,h+.16,.07,shutterMat);for(let i=-4;i<=4;i++)box(g,s*(w/2+.34),i*.17,-.115,.32,.03,.025,shutterSlat);}box(g,0,-h/2-.36,-.36,w*.74,.28,.32,planterMat);for(let i=0;i<9;i++){const fx=-w*.32+i*w*.08;sphere(g,fx,-h/2-.16,-.36,.1,material('boxleaf'+i,0x5d8b48),1.2,.9,1.1);sphere(g,fx,-h/2-.06,-.36,.07,flowerMats[i%3]);}}
windowUnit(-7.78,3.7,-6,2.1,1.65,Math.PI/2);windowUnit(7.78,3.7,-6,2.1,1.65,-Math.PI/2);windowUnit(-7.78,3.7,6,2.1,1.65,Math.PI/2);windowUnit(7.78,3.7,6,2.1,1.65,-Math.PI/2);
function picture(x,y,z,rot=0,k=0){const g=group(house,x,y,z);g.rotation.y=rot;box(g,0,0,0,.92,1.12,.08,darkWood);box(g,0,0,.05,.78,.96,.025,paper);box(g,0,.02,.07,.66,.83,.018,material('art'+k,[0x302d29,0x51483a,0x292d2b][k%3]));sphere(g,0,.05,.1,.19,material('portrait'+k,0x8b7761),.7,1.2,.15);box(g,0,-.3,.1,.48,.18,.02,trim);}
picture(-7.77,4.4,-2,Math.PI/2,0);picture(7.77,4.3,1,-Math.PI/2,1);picture(0,4.3,-10.77,0,2);
function switchPlate(x,y,z,rot=0){const g=group(house,x,y,z);g.rotation.y=rot;box(g,0,0,0,.18,.28,.035,ceramic);box(g,0,0,.025,.045,.09,.02,black);}switchPlate(-7.77,1.8,9,Math.PI/2);switchPlate(7.77,1.8,9,-Math.PI/2);
// Living room
box(house,-4.9,.1,3.05,4.8,.08,3.6,material('rug',0xb8a58b));
const sofa=group(house,-5.15,0,4.2);box(sofa,0,.55,0,3.5,.72,1.05,material('sofa',0x8c9b91));box(sofa,0,.95,-.43,3.55,1.25,.24,material('sofaback',0x98a79c));for(const x of [-1.55,1.55])box(sofa,x,.75,.02,.35,.95,1.15,material('sofaarm',0x7d8e83));for(const x of [-1,0,1]){box(sofa,x,.96,-.16,.88,.18,.72,material('cushion',0xc4b69d));box(sofa,x,.99,-.12,.65,.03,.54,linen);}for(const x of [-1.25,1.25])for(const z of [-.32,.32])box(sofa,x,.22,z,.14,.3,.14,trim);
const coffee=group(house,-4.9,0,2.75);box(coffee,0,.62,0,2.5,.14,1.2,wood);for(const x of [-1,1])for(const z of [-.42,.42])box(coffee,x,.3,z,.1,.6,.1,darkWood);box(coffee,-.45,.73,.05,.48,.035,.35,paper);box(coffee,-.45,.77,.05,.44,.025,.31,material('magazine',0x574337));cyl(coffee,.65,.83,.05,.12,.12,.16,ceramic);cyl(coffee,.65,.93,.05,.085,.085,.05,material('tea',0x493021));
const tv=group(house,-4.9,0,1.4);box(tv,0,.9,0,2.7,.55,.48,darkWood);box(tv,0,1.85,-.1,2.2,1.25,.12,black);box(tv,0,1.85,-.025,2.08,1.12,.018,material('tvscreen',0x303c43,.18,.2));box(tv,0,1.17,.05,.08,.16,.08,brass);for(const x of [-1,1])box(tv,x,.2,0,.08,.4,.08,trim);
const shelf=group(house,-7.2,0,2.2);for(const y of [.5,1.35,2.2,3.05])box(shelf,0,y,0,1.15,.09,.48,wood);for(let i=0;i<12;i++){const h=.38+Math.random()*.3;box(shelf,-.48+i*.087,.55+h/2,.02,.07,h,.32,material('book'+i,[0x5b3026,0x5a5542,0x292d2b][i%3]));}for(let i=0;i<4;i++)box(shelf,-.42+i*.26,1.58,.02,.19,.28,.22,paper);
lamp(house,-6.7,0,5.1,0xe2a55b,.8);for(let i=0;i<3;i++){const p=group(house,-2.6+i*.25,.1,8.1);cyl(p,0,.2,0,.17,.2,.4,material('plantpot',0x514238));for(let j=0;j<5;j++)sphere(p,(Math.random()-.5)*.28,.55+Math.random()*.2,(Math.random()-.5)*.2,.09,leaf,.55,2,.45);}
// Dining room
const dining=group(house,4.8,0,2.5);box(dining,0,.95,0,3.1,.16,1.6,wood);for(const x of [-1.3,1.3])for(const z of [-.6,.6])box(dining,x,.46,z,.14,.92,.14,darkWood);for(const x of [-1.4,1.4]){const c=group(dining,x,0,0);box(c,0,.53,0,.72,.13,.72,wood);box(c,0,1.15,-.3,.72,1.15,.12,wood);for(const xx of [-.28,.28])for(const zz of [-.28,.28])box(c,xx,.27,zz,.08,.54,.08,trim);}for(const x of [-1.2,1.2]){cyl(dining,x,1.05,0,.24,.22,.025,ceramic);cyl(dining,x,1.08,0,.11,.11,.02,paper);}cyl(dining,.45,1.12,.1,.07,.07,.16,material('bottle',0x34443a,.2));cyl(dining,.45,1.23,.1,.035,.035,.08,brass);
const kitchen=group(house,4.7,0,-6.9);for(let x=-2.7;x<=2.7;x+=1.35){box(kitchen,x,.48,0,1.25,.92,.72,material('cabinet',0x9d7953));box(kitchen,x,.95,0,1.3,.12,.78,material('counter',0xe7e2d8));box(kitchen,x,.49,.38,1.12,.04,.025,trim);box(kitchen,x,.56,.4,.045,.13,.035,brass);}box(kitchen,0,1.02,0,1.3,.08,.82,ceramic);box(kitchen,-1.3,1.04,-.02,.7,.05,.5,black);for(let i=0;i<4;i++)cyl(kitchen,-1.65+i*.23,1.1,-.03,.065,.065,.04,brass);
box(kitchen,2.55,1.55,-.3,.78,1.9,.85,material('fridge',0x777873,.34,.55));box(kitchen,2.55,1.55,.15,.74,.025,.03,trim);box(kitchen,2.9,1.6,.18,.04,.7,.05,brass);
for(const x of [-2.5,-1.2,.2,1.2]){box(kitchen,x,2.5,-.32,1.1,.95,.55,wood);box(kitchen,x,2.5,-.02,.9,.7,.035,trim);box(kitchen,x,2.18,.02,.05,.13,.04,brass);}
box(kitchen,.15,1.1,.02,.65,.05,.48,black);cyl(kitchen,.15,1.28,-.13,.025,.025,.3,brass);for(let i=0;i<3;i++){cyl(kitchen,-2.4+i*.35,1.26,-.4,.11,.11,.3,material('jar'+i,0x8a806d,.22));cyl(kitchen,-2.4+i*.35,1.43,-.4,.07,.07,.04,brass);}lamp(house,4.8,5.8,-6.5,0xd99b50,1.5);
// Bedroom
const bed=group(house,-5.9,0,-7.5);box(bed,0,.35,0,3.6,.45,5,darkWood);box(bed,0,.72,0,3.45,.45,4.8,material('mattress',0xf1e9da));box(bed,0,1.02,.35,3.4,.18,4.05,material('blanket',0x8d9e91));for(let i=0;i<7;i++)box(bed,-1.35+i*.45,1.13,.2,.035,.025,3.7,linen);for(const x of [-.85,.85]){box(bed,x,1.08,-1.65,1.05,.22,.8,linen);box(bed,x,1.2,-1.68,.85,.08,.62,paper);}box(bed,0,1.05,-2.4,3.8,1.8,.18,wood);
const wardrobe=group(bed,2.45,0,.3);box(wardrobe,0,1.35,0,.82,2.7,.82,darkWood);for(const x of [-.2,.2]){box(wardrobe,x,1.35,.43,.38,2.48,.045,wood);sphere(wardrobe,x+.12,1.35,.49,.035,brass);}
const night=group(bed,1.65,0,-1.7);box(night,0,.55,0,.62,1.05,.62,wood);box(night,0,1.1,0,.68,.1,.68,trim);for(const y of [.4,.72]){box(night,0,y,.32,.5,.025,.035,darkWood);sphere(night,.18,y,.37,.03,brass);}lamp(night,0,1.15,0,0xe0a45b,.22);for(let i=0;i<4;i++)box(bed,-1.5+i*.16,1.15,1.4,.1,.035,.45,paper);decal(bed,1.72,1.6,1.6,.6,.5,'rgba(80,35,26,.8)',0,.55);
// Bathroom
const bath=group(house,5.25,0,-1.5);box(bath,0,.22,0,4.9,.12,5.5,material('bathfloor',0xd7d7ce));for(let x=-2.2;x<=2.2;x+=.55)for(let z=-2.5;z<=2.5;z+=.55)box(bath,x,.3,z,.52,.025,.52,material('bathTile'+x+z,0xe8e7df));box(bath,1.35,.55,-1.5,1.3,.55,3.3,ceramic);box(bath,1.35,.86,-1.5,1.25,.12,linen);box(bath,-1.35,.42,-1.8,1.1,.8,ceramic);cyl(bath,-1.35,.85,-1.8,.4,.4,.08,ceramic);cyl(bath,-1.35,.94,-1.8,.09,.09,.12,black);box(bath,0,2.4,-2.65,2.2,1.35,.08,glass);box(bath,0,2.4,-2.59,2.3,1.45,.07,trim);for(let i=0;i<3;i++)cyl(bath,-.7+i*.7,1.5,-2.2,.07,.07,.25,brass);decal(bath,-2.4,2.5,-2.6,.8,.8,'rgba(65,35,27,.6)',0,.6);
// Wear, scuffs and small architectural fittings
// Clean, maintained home: intentionally no grime or damage decals.
function vent(x,y,z,r=0){const g=group(house,x,y,z);g.rotation.y=r;box(g,0,0,0,.65,.32,.07,trim);for(let i=0;i<5;i++)box(g,0,-.12+i*.06,.05,.55,.018,.025,brass);}vent(-7.76,2.8,-8,Math.PI/2);vent(7.76,2.8,8,-Math.PI/2);
const clock=group(house,7.75,4.6,-3.2);cyl(clock,0,0,0,.38,.38,.08,trim);cyl(clock,0,0,.06,.32,.32,.02,paper);box(clock,0,.1,.08,.018,.19,.015,black);box(clock,.08,0,.08,.16,.018,.015,black);

// ---------------------------------------------------------------------------
// Furnishing pass: layered, finished furniture and everyday household details
// ---------------------------------------------------------------------------
const ivory=material('detail-ivory',0xf4eee2),sage=material('detail-sage',0x879d88),
      terracotta=material('detail-terracotta',0xb97858),steel=material('detail-steel',0x9ba5a6,.32,.65),
      glassware=new THREE.MeshStandardMaterial({color:0xd8edf0,roughness:.12,metalness:.05,transparent:true,opacity:.48});
function legs(p,xs,zs,y,h,w,d,m=darkWood){for(const x of xs)for(const z of zs)box(p,x,y-h/2,z,w,h,d,m);}
function cushion(p,x,y,z,w,h,d,m){const a=box(p,x,y,z,w,h,d,m);a.geometry.dispose();a.geometry=new THREE.BoxGeometry(w,h,d,2,2,2);return a;}
function potPlant(p,x,y,z,s=1){const g=group(p,x,y,z);cyl(g,0,.16*s,0,.16*s,.12*s,.3*s,terracotta);cyl(g,0,.32*s,0,.12*s,.12*s,.035*s,material('soil'+s,0x574431));for(let i=0;i<7;i++){const a=i*Math.PI*2/7;const leafMesh=sphere(g,Math.cos(a)*.16*s,.53*s+(i%3)*.06*s,Math.sin(a)*.16*s,.13*s,leaf,.55,1.7,.55);leafMesh.rotation.z=Math.cos(a)*-.55;leafMesh.rotation.x=Math.sin(a)*.5;}return g;}
// Living room: proper soft furnishings, timber feet, throws and decor
for(const x of [-1.35,1.35])for(const z of [-.34,.34])box(sofa,x,.17,z,.16,.32,.16,darkWood);
for(const x of [-1.05,1.05]){const pillow=box(sofa,x,1.13,-.22,.62,.48,.18,sage);pillow.rotation.z=x<0?-.12:.12;box(sofa,x,1.13,-.115,.025,.28,.018,linen);}
box(sofa,0,.64,.15,2.5,.08,.82,material('sofa-seat-shadow',0x657b70));
const throwFold=box(sofa,.95,1.08,.22,.62,.08,.72,material('throw',0xd7c6a8));throwFold.rotation.z=-.08;
for(const x of [-1.02,-.8,-.58])box(sofa,x,.18,.12,.045,.025,.06,brass);
box(house,-4.9,.16,3.05,4.45,.08,3.28,material('rug-border',0xe2d7c2));
box(house,-4.9,.205,3.05,4.1,.025,2.95,material('rug-centre',0x9caa99));
for(let i=0;i<5;i++){box(house,-6.65+i*.87,.222,3.05,.018,.012,2.6,linen);}
for(const x of [-6.2,-3.6]){const g=group(house,x,.23,3.05);box(g,0,0,0,.22,.015,.22,terracotta);}
// Coffee table: lower shelf, books, tray and cup
box(coffee,0,.24,0,2.05,.08,.92,wood);
for(const x of [-.78,.78])for(const z of [-.32,.32])box(coffee,x,.28,z,.07,.08,.07,darkWood);
box(coffee,.25,.72,.08,.72,.025,.42,material('tray',0x77644d));
box(coffee,.25,.745,.08,.58,.018,.29,linen);
cyl(coffee,.35,.84,.08,.09,.09,.14,ceramic);cyl(coffee,.35,.92,.08,.065,.065,.025,material('coffee',0x5a3929));
const cupHandle=new THREE.Mesh(new THREE.TorusGeometry(.055,.012,8,16),ceramic);cupHandle.position.set(.45,.86,.08);coffee.add(cupHandle);
box(coffee,-.45,.83,.05,.42,.045,.3,terracotta);
for(let i=0;i<3;i++)box(coffee,-.45,.86+i*.025,.05,.38,.018,.26,[paper,sage,ivory][i]);
// TV console details, speaker pair and picture-frame decor
for(const x of [-1.05,1.05]){box(tv,x,1.35,.28,.24,.62,.18,black);for(let y=.2;y<.8;y+=.18)cyl(tv,x,1.15+y,.38,.045,.045,.025,steel);}
box(tv,0,.5,.27,1.85,.035,.025,brass);
for(let i=0;i<5;i++)box(shelf,-.48+i*.23,2.28,.28,.16,.35,.16,[terracotta,sage,ivory,wood,paper][i]);
// Dining: runner, placemats, full chair backs and seat pads
box(dining,0,1.04,0,2.45,.025,.42,linen);
for(const x of [-1.12,1.12]){box(dining,x,1.06,0,.58,.025,.72,material('placemat'+x,0xb6a88f));cyl(dining,x,1.12,-.08,.16,.16,.025,ceramic);cyl(dining,x,1.14,-.08,.1,.1,.018,paper);cyl(dining,x+.2,1.18,.2,.045,.045,.19,glassware);}
for(const x of [-1.4,1.4]){const c=group(dining,x,0,0);box(c,0,.6,.34,.74,.12,.12,wood);box(c,0,.84,.34,.08,.42,.08,darkWood);box(c,0,1.15,.34,.72,.65,.13,wood);for(const xx of [-.25,0,.25])box(c,xx,1.15,.42,.035,.48,.025,trim);box(c,0,.58,0,.62,.08,.62,sage);}
// Kitchen: tile backsplash, upper-cabinet handles, sink, tap, hob and appliances
box(kitchen,0,1.62,-.39,5.8,.95,.045,material('backsplash',0xe8e5db));
for(let x=-2.8;x<=2.8;x+=.4)for(let y=1.25;y<2.05;y+=.4)box(kitchen,x,y,-.355,.38,.38,.018,material('backsplash-tile'+x+y,0xf3f0e7));
for(let x=-2.7;x<=2.7;x+=1.35){box(kitchen,x,2.5,.29,1.18,.9,.62,material('upper-cabinet',0xe2d4bd));box(kitchen,x,2.5,.62,1.08,.8,.035,material('upper-door',0xf0e8da));box(kitchen,x+.4,2.5,.66,.035,.28,.035,brass);}
box(kitchen,1.15,1.035,.02,.88,.035,.55,steel);box(kitchen,1.15,1.06,-.08,.68,.025,.34,material('sink-basin',0x8c9998));
cyl(kitchen,1.15,1.28,-.27,.035,.035,.38,steel);const tapArc=new THREE.Mesh(new THREE.TorusGeometry(.15,.025,8,20,Math.PI),steel);tapArc.rotation.z=Math.PI;tapArc.position.set(1.15,1.42,-.27);kitchen.add(tapArc);
for(const x of [-1.65,-1.2])for(const z of [-.22,.16])cyl(kitchen,x,1.11,z,.14,.14,.025,black);
box(kitchen,-2.2,1.1,.17,.58,.08,.48,steel);
for(let i=0;i<4;i++){const jar=group(kitchen,-2.6+i*.36,1.12,-.47);cyl(jar,0,.17,0,.09,.09,.32,glassware);cyl(jar,0,.35,0,.095,.095,.035,wood);}
box(kitchen,2.55,.25,.48,.12,.5,.08,steel);box(kitchen,2.55,2.72,-.3,.72,.12,.7,trim);
for(const x of [-2.7,2.7])box(kitchen,x,2.08,-.33,.08,.16,.08,brass);
// Bedroom: headboard upholstery, quilt, folded duvet, bedside drawer fronts
box(bed,0,1.45,-2.42,3.6,1.5,.22,wood);box(bed,0,1.42,-2.28,3.3,1.18,.12,material('headboard-fabric',0xb9b3a5));
for(let x=-1.35;x<=1.35;x+=.45)box(bed,x,1.42,-2.2,.018,.92,.025,linen);
box(bed,0,1.19,.75,3.25,.09,2.5,material('duvet',0xd5dfd2));
for(let x=-1.2;x<=1.2;x+=.4)box(bed,x,1.24,.72,.018,.012,2.25,linen);
box(bed,.85,1.31,1.8,1.25,.08,.65,material('folded-throw',0x8eaa9a));
for(const x of [-.82,.82]){box(bed,x,1.38,-1.65,.98,.18,.72,ivory);box(bed,x,1.48,-1.66,.82,.045,.62,paper);}
for(const y of [.45,.76]){box(night,0,y,.34,.52,.22,.04,wood);box(night,.2,y,.38,.04,.06,.035,brass);}
box(night,0,1.18,.1,.48,.035,.42,linen);potPlant(house,-3.1,0,-5.1,.9);
// Bedroom wardrobe: top trim and visible handles
box(wardrobe,0,2.76,0,.9,.12,.9,trim);for(const x of [-.2,.2]){box(wardrobe,x,1.35,.47,.035,.42,.035,brass);}
// Bathroom: add a proper toilet, towel rail, vanity mirror and accessories
const toilet=group(bath,-1.45,0,.55);cyl(toilet,0,.22,0,.32,.34,.42,ceramic);box(toilet,0,.48,-.06,.64,.12,.72,ceramic);cyl(toilet,0,.56,-.06,.27,.27,.08,linen);box(toilet,0,.9,-.32,.62,.7,.16,ceramic);box(toilet,0,1.28,-.32,.66,.08,.2,trim);
const vanity=group(bath,-1.4,0,1.95);box(vanity,0,.55,0,1.25,1.05,.58,wood);box(vanity,0,1.1,.02,1.35,.12,.68,ceramic);box(vanity,0,1.72,-.29,1.18,1.05,.05,glass);for(const x of [-.48,.48])box(vanity,x,1.72,-.25,.035,.95,.035,trim);cyl(vanity,0,1.23,-.08,.28,.28,.06,ceramic);cyl(vanity,0,1.34,-.08,.035,.035,.24,steel);
box(bath,1.35,1.18,.4,1.35,.12,2.8,ceramic);box(bath,1.35,1.28,.4,1.2,.08,2.65,linen);
for(let i=0;i<3;i++)box(bath,-2.05+i*.62,1.55,2.45,.52,.08,.12,[ivory,sage,terracotta][i]);
box(bath,0,1.45,2.55,1.5,.12,.1,brass);
// Windows: curtains, curtain rods and broad sills on each exterior wall
for(const side of [-1,1])for(const z of [-6,6]){
 const g=group(house,side*7.62,3.72,z);g.rotation.y=side<0?Math.PI/2:-Math.PI/2;
 box(g,0,-.98,.12,2.5,.16,.36,trim);cyl(g,0,.98,.2,.035,.035,2.55,brass);
 for(const x of [-1.22,1.22]){const curtain=box(g,x,0,.18,.38,1.95,.12,material('curtain'+side+z+x,0xe9e1d3));for(let f=0;f<4;f++)box(g,x-.12+f*.08,0,.26,.018,1.88,.025,linen);}
 for(const x of [-1.1,1.1])sphere(g,x,1.0,.2,.07,brass);
}
// Finished wall skirting and small home details
for(const side of [-1,1])for(const z of [-10.3,-8.5,-3,3,8.5,10.3])box(house,side*7.76,.18,z,.055,.28,1.5,trim);
for(const x of [-7,-3,1,5])box(house,x,.17,-10.72,1.5,.28,.055,trim);
for(const p of [[-6.7,0,7.4],[6.7,0,7.5],[3.2,0,-8.8]])potPlant(house,p[0],p[1],p[2],1.15);
// Ceiling fixtures with warm, restrained daylight fill (not horror lighting)
for(const [x,z] of [[-4,1],[4,1],[-4,-7],[4,-7]]){
 const fixture=group(house,x,5.82,z);cyl(fixture,0,.08,0,.24,.24,.12,brass);cyl(fixture,0,-.02,0,.36,.36,.08,ivory);
 const bulb=new THREE.Mesh(new THREE.SphereGeometry(.09,12,10),new THREE.MeshBasicMaterial({color:0xfff1cf}));bulb.position.y=-.1;fixture.add(bulb);
}

// ---------------------------------------------------------------------------
// Architectural trim, exterior finishing and room-by-room household details
// ---------------------------------------------------------------------------
// Crown moulding and partition skirting
for(const x of [-7.66,7.66])box(house,x,5.9,0,.16,.16,21.2,trim,{cast:false});
for(const z of [-10.55,10.55])box(house,0,5.9,z,15.2,.16,.16,trim,{cast:false});
for(const s of [-1,1])for(const z of [6.67,6.93]){box(house,-4.1,.17,z,7.7,.3,.06,trim);box(house,4.1,.17,z,7.7,.3,.06,trim);}
for(const s of [-1,1])for(const z of [1.25,1.55]){box(house,-5.35,.17,z,1.7,.3,.06,trim);box(house,5.35,.17,z,1.7,.3,.06,trim);}
// Exterior: porch deck, steps, railings, path, gutters and chimney
box(house,0,.05,11.95,5.4,.22,2.5,material('porch-deck',0xa98a66));
for(let i=0;i<3;i++)box(house,0,-.07-i*.17,13.35+i*.36,2.8,.17,.4,material('porch-step',0x9c8161));
for(const s of [-1,1]){for(let x=.8;x<=2.35;x+=.39)box(house,s*x,.62,12.95,.07,.64,.07,trim);box(house,s*1.58,1.02,12.95,1.95,.08,.1,trim);box(house,s*1.58,.32,12.95,1.95,.06,.08,trim);}
for(let i=0;i<8;i++){box(house,(i%2?.55:-.55)+(Math.random()-.5)*.5,-.38,14.5+i*.92,.85+Math.random()*.35,.06,.62,material('path'+i,0xb9ad98),{ry:(Math.random()-.5)*.35});}
const porchLamp=group(house,0,2.7,11.88);box(porchLamp,0,0,0,.2,.32,.2,black);box(porchLamp,0,.18,0,.28,.05,.28,black);box(porchLamp,0,-.18,0,.26,.04,.26,black);cyl(porchLamp,0,1.45,0,.02,.02,2.5,black);const plBulb=new THREE.Mesh(new THREE.SphereGeometry(.07,10,8),new THREE.MeshBasicMaterial({color:0xffe3a8}));plBulb.position.y=-.02;porchLamp.add(plBulb);point(porchLamp,0,-.02,-.14,0xffd591,.6,5);
box(house,0,.18,11.8,1.2,.03,.62,material('doormat',0x8c7a5f));
const gutterMat=material('gutter',0xd9d5cc,.4,.4);
for(const s of [-1,1]){box(house,s*8.2,5.92,0,.2,.2,23.2,gutterMat,{cast:false});for(const z of [-9.5,9.5])cyl(house,s*8.2,2.95,z,.055,.055,5.9,gutterMat);}
box(house,4.5,8.05,-3,1.1,2.5,1.1,material('chimney',0x9a8873));
box(house,4.5,9.35,-3,1.3,.2,1.3,material('chimney-cap',0x7b6f5e));
for(const x of [4.2,4.8])cyl(house,x,9.6,-3,.12,.12,.34,material('terracotta-pot',0xb97858));
// Entry hall: coat rack, shoes, boots, umbrella stand and inside mat
box(house,0,.19,9.85,1.25,.03,.65,material('doormat-in',0x8c7a5f));
const rack=group(house,6.3,1.82,10.66);box(rack,0,0,0,1.7,.14,.07,wood);
for(let i=0;i<5;i++){const h=cyl(rack,-.68+i*.34,.02,-.07,.018,.018,.12,brass);h.rotation.x=Math.PI/2;sphere(rack,-.68+i*.34,.02,-.13,.032,brass);}
box(rack,-.68,-.62,-.13,.42,1.12,.15,material('coat',0x6d7d6c));
box(rack,-.34,-.54,-.13,.36,.96,.13,material('coat2',0x9b8562));
box(rack,.34,-.5,-.13,.34,.98,.13,terracotta);
function shoe(x,z,rot,m){const g=group(house,x,0,z);g.rotation.y=rot;box(g,0,.055,0,.115,.1,.22,m);box(g,0,.11,-.05,.12,.1,.15,m);box(g,0,.025,.05,.12,.04,.32,m);return g;}
const shoeMat=material('shoe',0x4d3a2c),shoeMat2=material('shoe2',0x7a6650),bootMat=material('boot',0xb97858);
shoe(6.05,10.25,.15,shoeMat);shoe(6.24,10.3,.1,shoeMat);shoe(6.05,10.02,-.1,shoeMat2);shoe(6.24,10.04,.05,shoeMat2);
for(const [x,z] of [[6.75,10.2],[6.98,10.24]]){cyl(house,x,.2,z,.09,.1,.4,bootMat);box(house,x,.05,z+.02,.15,.1,.3,bootMat);}
const stand=group(house,7.35,0,9.75);cyl(stand,0,.25,0,.15,.13,.5,terracotta);cyl(stand,0,.52,0,.13,.13,.04,material('soil-stand',0x574431));
const umb=cyl(stand,.03,.95,-.02,.03,.05,.9,sage);umb.rotation.z=.1;const uh=new THREE.Mesh(new THREE.TorusGeometry(.08,.018,8,16,Math.PI*1.2),brass);uh.position.set(.07,1.4,-.02);uh.rotation.z=.4;stand.add(uh);
// Living room: shelf dressing and remote
box(coffee,-1.0,.72,.18,.07,.025,.22,black);
for(let i=0;i<10;i++){const h=.36+Math.random()*.28;box(shelf,-.48+i*.095,2.25+h/2,.02,.075,h,.3,material('bookB'+i,[0x6a5a40,0x3c4a4a,0x704a3a][i%3]));}
for(let i=0;i<4;i++)box(shelf,-.4+i*.24,3.22,.02,.2,.22,.24,[sage,terracotta,ivory,paper][i]);
// Dining: pendant light, fruit bowl, candles and sideboard
const pendant=group(house,4.8,6.05,2.5);cyl(pendant,0,-1.25,0,.012,.012,2.5,black);cyl(pendant,0,-2.5,0,.08,.3,.28,material('pendant-shade',0xd8c7a4));const pb=new THREE.Mesh(new THREE.SphereGeometry(.08,12,10),new THREE.MeshBasicMaterial({color:0xfff0c8}));pb.position.y=-2.56;pendant.add(pb);point(pendant,0,-2.75,0,0xffdca0,1.1,7);
const fruitBowl=group(house,4.35,1.03,2.75);cyl(fruitBowl,0,.05,0,.16,.1,.1,ceramic);for(const [dx,dz,c] of [[0,0,0xe0823a],[.11,.04,0xd0533c],[-.1,.05,0xd8a23c],[.02,-.1,0x8faa54],[-.08,-.08,0xe0823a],[.1,-.07,0xc9503a]])sphere(fruitBowl,dx,.15,dz,.07,material('fruit-'+c,c,.55),1,.9,1);
for(const x of [5.45,5.62]){const cg=group(house,x,1.03,2.25);cyl(cg,0,.05,0,.09,.07,.1,brass);cyl(cg,0,.22,0,.022,.026,.24,ivory);}
const sideboard=group(house,7.42,0,2.5);box(sideboard,0,.5,0,.62,.9,2.1,wood);box(sideboard,0,.97,0,.7,.08,2.2,trim);for(const z of [-.52,.52]){box(sideboard,-.32,.52,z,.04,.62,.9,material('side-door',0xe2d4bd));sphere(sideboard,-.36,.52,z+(z<0?.38:-.38),.035,brass);}legs(sideboard,[-.24,.24],[-.9,.9],.07,.14,.08,.08,darkWood);
const vase=group(sideboard,0,1.02,.55);cyl(vase,0,.2,0,.1,.14,.4,ceramic);for(let i=0;i<5;i++){const a=i*1.3;const l=cyl(vase,Math.cos(a)*.08,.52,Math.sin(a)*.08,.012,.012,.36,leaf);l.rotation.z=Math.cos(a)*.25;l.rotation.x=Math.sin(a)*.25;sphere(vase,Math.cos(a)*.12,.72,Math.sin(a)*.12,.05,flowerMats[i%3]);}
// Kitchen: kettle, hanging towel, cutting board, paper towels
const kettle=group(kitchen,-1.42,1.1,-.04);sphere(kettle,0,.1,0,.13,steel,1,.85,1);cyl(kettle,0,.22,0,.05,.06,.05,steel);const kh=new THREE.Mesh(new THREE.TorusGeometry(.09,.018,8,16,Math.PI),black);kh.position.y=.2;kettle.add(kh);const sp=cyl(kettle,.14,.12,0,.02,.035,.14,steel);sp.rotation.z=-.7;
const bar=cyl(kitchen,-1.35,2.03,.5,.02,.02,.62,brass);bar.rotation.z=Math.PI/2;
box(kitchen,-1.35,1.84,.51,.32,.38,.04,material('towel',0xe9e1d3));box(kitchen,-1.35,1.93,.54,.32,.03,.012,sage);
const board=box(kitchen,.55,1.32,-.31,.42,.56,.035,wood);board.rotation.x=-.12;
cyl(kitchen,1.72,1.07,-.12,.11,.11,.02,brass);cyl(kitchen,1.72,1.26,-.12,.06,.06,.36,paper);
// Bedroom: rug, slippers, bed tray and extra wall art
const brug=group(house,-5.3,.09,-5.05);box(brug,0,0,0,4.5,.035,2.5,material('rug-bed',0xc4b79f));box(brug,0,.02,0,4.2,.025,2.2,material('rug-bed-in',0xa9b3a2));for(let i=0;i<6;i++)box(brug,-1.75+i*.7,.04,0,.03,.012,2.0,linen);
for(const [x,z] of [[-3.95,-6.0],[-3.72,-6.05]])shoe(x,z,Math.PI/2,linen);
const tray=group(house,-5.6,1.25,-5.5);box(tray,0,0,0,.7,.04,.46,wood);box(tray,-.16,.05,.02,.24,.05,.32,terracotta);cyl(tray,.2,.08,.05,.06,.055,.11,ceramic);cyl(tray,.2,.13,.05,.045,.045,.02,material('coffee2',0x5a3929));
picture(-5.4,4.0,-10.77,0,0);picture(5.4,3.1,-10.77,0,1);
// Bathroom: mat, towels, vanity accessories and toilet roll stand
box(bath,.35,.33,-1.3,.72,.03,1.15,material('bathmat',0xa8b9a8));
for(let i=0;i<3;i++)box(bath,-.52+i*.52,1.28,2.47,.42,.4,.07,[ivory,sage,terracotta][i]);
cyl(bath,-1.95,1.22,2.05,.05,.05,.14,glassware);cyl(bath,-1.95,1.31,2.05,.018,.018,.08,brass);
box(bath,-1.15,1.2,1.8,.26,.06,.34,ivory);box(bath,-1.15,1.26,1.8,.24,.05,.32,sage);
const tp=group(bath,-.95,0,1.0);cyl(tp,0,.04,0,.16,.18,.08,ceramic);cyl(tp,0,.45,0,.025,.025,.82,steel);const roll=cyl(tp,0,.78,0,.11,.11,.24,paper);roll.rotation.z=Math.PI/2;
// Floating dust in the sunlight
const dustGeo=new THREE.BufferGeometry();const dp=new Float32Array(360*3);for(let i=0;i<360;i++){dp[i*3]=(Math.random()-.5)*14;dp[i*3+1]=.6+Math.random()*4.6;dp[i*3+2]=(Math.random()-.5)*19;}dustGeo.setAttribute('position',new THREE.BufferAttribute(dp,3));const dust=new THREE.Points(dustGeo,new THREE.PointsMaterial({color:0xfff3d8,size:.035,transparent:true,opacity:.5,depthWrite:false,sizeAttenuation:true}));scene.add(dust);

// Lights
scene.add(new THREE.HemisphereLight(0xf1f8ff,0xb5a58c,2.2));const sun=new THREE.DirectionalLight(0xfff4df,4.0);sun.position.set(-18,24,12);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-22;sun.shadow.camera.right=22;sun.shadow.camera.top=22;sun.shadow.camera.bottom=-22;sun.shadow.camera.near=2;sun.shadow.camera.far=70;sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;scene.add(sun);const fill=new THREE.DirectionalLight(0xe4f2ff,1.2);fill.position.set(15,12,-12);scene.add(fill);const entryLight=point(house,0,5.2,8.8,0xffe0a6,.18,7);
const flashlight=new THREE.SpotLight(0xffffff,0,19,Math.PI/7,.45,1.5);flashlight.visible=false;const target=new THREE.Object3D();target.position.set(0,0,-1);camera.add(flashlight);camera.add(target);flashlight.target=target;scene.add(camera);camera.add(new THREE.PointLight(0xb9c5d2,.1,2));
const isTouch=matchMedia('(pointer: coarse)').matches||'ontouchstart' in window;if(isTouch)document.body.classList.add('touch');const player={x:0,y:1.68,z:9.1,yaw:0,pitch:0,speed:3.15,flash:false,locked:false};camera.position.set(player.x,player.y,player.z);let started=false,paused=false,timer=0;const keys={};const prompt=document.querySelector('#prompt'),toast=document.querySelector('#toast');
function notify(s){toast.textContent=s;toast.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>toast.classList.remove('show'),2300);}
function lock(){if(!isTouch)renderer.domElement.requestPointerLock?.();}
document.querySelector('#start').addEventListener('click',()=>{started=true;document.querySelector('#intro').classList.add('hidden');document.querySelector('#hud').classList.remove('hidden');lock();notify('A QUIET, SUNNY DAY AT HOME.');});
document.querySelector('#resume').addEventListener('click',()=>{paused=false;document.querySelector('#pause').classList.add('hidden');lock();});
document.addEventListener('pointerlockchange',()=>{player.locked=document.pointerLockElement===renderer.domElement;if(started&&!player.locked&&!paused&&!isTouch){paused=true;document.querySelector('#pause').classList.remove('hidden');}});
document.addEventListener('mousemove',e=>{if(!player.locked)return;player.yaw-=e.movementX*.0022;player.pitch=THREE.MathUtils.clamp(player.pitch-e.movementY*.002,-1.45,1.45);});
function toggleFlash(){player.flash=!player.flash;flashlight.intensity=player.flash?18:0;flashlight.visible=player.flash;notify(player.flash?'FLASHLIGHT ON':'FLASHLIGHT OFF');}
document.addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='KeyF'&&started&&!paused)toggleFlash();if(e.code==='KeyE'&&started&&!paused)interact();});document.addEventListener('keyup',e=>keys[e.code]=false);document.addEventListener('contextmenu',e=>e.preventDefault());
const ray=new THREE.Raycaster();function nearestDoor(){ray.setFromCamera(new THREE.Vector2(0,0),camera);const hits=ray.intersectObjects(doors.map(d=>d.pivot),true);if(!hits.length||hits[0].distance>2.6)return null;return doors.find(d=>{let o=hits[0].object;while(o&&o!==d.pivot)o=o.parent;return o===d.pivot;})||null;}
function interact(){const d=nearestDoor();if(d){d.open=!d.open;d.pivot.userData.target=d.open?d.base+Math.PI*.48:d.base;notify((d.open?'OPENED ':'CLOSED ')+d.label.toUpperCase());return;}ray.setFromCamera(new THREE.Vector2(0,0),camera);const h=ray.intersectObjects(scene.children,true);if(h.length&&h[0].distance<2.2&&h[0].object.material===glass){notify('A CLEAR VIEW OF THE GARDEN.');return;}notify('NOTHING TO USE HERE.');}
function collides(x,z){if(x<-7.45||x>7.45||z<-10.25||z>10.25)return true;const a=[[-5.15,4.2,1.95,.9],[-4.9,7,1.4,.8],[-4.9,1.4,1.3,.6],[4.8,2.5,1.8,1.1],[7.42,2.5,.6,1.15],[4.7,-6.9,2.8,1.5],[-5.2,-7.5,2.5,3],[5.25,-7.2,2.2,2.3]];return a.some(([ox,oz,w,d])=>Math.abs(x-ox)<w&&Math.abs(z-oz)<d);}
const stickMove={x:0,y:0};
function movement(dt){const f=new THREE.Vector3(-Math.sin(player.yaw),0,-Math.cos(player.yaw)),r=new THREE.Vector3(Math.cos(player.yaw),0,-Math.sin(player.yaw)),m=new THREE.Vector3();if(keys.KeyW||keys.ArrowUp)m.add(f);if(keys.KeyS||keys.ArrowDown)m.sub(f);if(keys.KeyD||keys.ArrowRight)m.add(r);if(keys.KeyA||keys.ArrowLeft)m.sub(r);m.addScaledVector(f,-stickMove.y).addScaledVector(r,stickMove.x);if(m.lengthSq()>1)m.normalize();if(m.lengthSq()){m.multiplyScalar(player.speed*dt);const nx=player.x+m.x,nz=player.z+m.z;if(!collides(nx,player.z))player.x=nx;if(!collides(player.x,nz))player.z=nz;}camera.position.set(player.x,player.y,player.z);camera.rotation.set(player.pitch,player.yaw,0,'YXZ');}
function update(dt){for(const d of doors){const a=d.pivot.userData.target??d.base;d.pivot.rotation.y=THREE.MathUtils.damp(d.pivot.rotation.y,a,7,dt);}}
let last=performance.now(),elapsed=0;function animate(now){requestAnimationFrame(animate);const dt=Math.min((now-last)/1000,.04);last=now;elapsed+=dt;if(started&&!paused&&(player.locked||isTouch)){movement(dt);update(dt);const d=nearestDoor();prompt.textContent=d?(isTouch?'USE ':'[ E ]  ')+(d.open?'CLOSE':'OPEN')+' '+d.label.toUpperCase():'';}entryLight.intensity=.18;dust.rotation.y=elapsed*.012;dust.position.y=Math.sin(elapsed*.25)*.05;renderer.render(scene,camera);}requestAnimationFrame(animate);
// Touch controls: left stick to move, drag to look, buttons for use, flashlight and pause
if(isTouch){const stick=document.querySelector('#stick'),knob=document.querySelector('#knob'),btnUse=document.querySelector('#btn-use'),btnFlash=document.querySelector('#btn-flash'),btnPause=document.querySelector('#btn-pause'),cv=renderer.domElement;cv.style.touchAction='none';
 let sid=null,cx=0,cy=0;const R=48;
 const moveStick=e=>{let dx=e.clientX-cx,dy=e.clientY-cy;const d=Math.hypot(dx,dy)||1;if(d>R){dx*=R/d;dy*=R/d;}stickMove.x=dx/R;stickMove.y=dy/R;knob.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;};
 const resetStick=()=>{sid=null;stickMove.x=0;stickMove.y=0;knob.style.transform='translate(-50%,-50%)';};
 stick.addEventListener('pointerdown',e=>{if(sid!==null)return;sid=e.pointerId;try{stick.setPointerCapture(e.pointerId);}catch(_){}const b=stick.getBoundingClientRect();cx=b.left+b.width/2;cy=b.top+b.height/2;moveStick(e);e.preventDefault();});
 stick.addEventListener('pointermove',e=>{if(e.pointerId===sid)moveStick(e);});
 stick.addEventListener('pointerup',e=>{if(e.pointerId===sid)resetStick();});stick.addEventListener('pointercancel',e=>{if(e.pointerId===sid)resetStick();});
 let lid=null,lx=0,ly=0;
 cv.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'||!started||paused||lid!==null)return;lid=e.pointerId;lx=e.clientX;ly=e.clientY;});
 cv.addEventListener('pointermove',e=>{if(e.pointerId!==lid)return;const dx=e.clientX-lx,dy=e.clientY-ly;lx=e.clientX;ly=e.clientY;player.yaw-=dx*.0055;player.pitch=THREE.MathUtils.clamp(player.pitch-dy*.0045,-1.45,1.45);});
 const endLook=e=>{if(e.pointerId===lid)lid=null;};cv.addEventListener('pointerup',endLook);cv.addEventListener('pointercancel',endLook);
 const tap=(el,fn)=>el.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(started&&!paused)fn();});
 tap(btnUse,()=>interact());tap(btnFlash,()=>toggleFlash());
 btnPause.addEventListener('pointerdown',e=>{e.preventDefault();if(!started||paused)return;paused=true;document.exitPointerLock?.();document.querySelector('#pause').classList.remove('hidden');});
}
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));});document.addEventListener('visibilitychange',()=>{if(document.hidden&&started&&player.locked)document.exitPointerLock();});
