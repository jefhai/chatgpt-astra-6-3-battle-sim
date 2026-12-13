// World coordinates use the combat rig's units, with +Z up.
export const grounds=[
  {name:'The Furnace Road',tag:'VOLCANIC PASS',detail:'Broken gates and basalt spires divide the road to the crater.'},
  {name:'The Drowned Choir',tag:'TIDAL SHRINE',detail:'Wade through the shallows beneath the drowned sanctuary.'},
];
let active=null;
export function setGround(world){active=world;}
export function ground(x,y){
  switch(active?.id){
    case 1:return 24*Math.sin(.00155*x)*Math.cos(.0024*y)+17*Math.sin(.0021*y+.0015*x)+.024*Math.abs(y)-23;
    default:return 30*Math.sin(x*.0017)*Math.cos(y*.0021)+24*Math.sin(y*.0025+x*.0008)+12*Math.cos(x*.0039-y*.0011);
  }
}
export function cameraObstructed(x,y,z){
  if(ground(x,y)+17>z)return true;
  return !!active?.obstacles?.some(([ox,oy,r])=>(x-ox)**2+(y-oy)**2<(r*.99)**2);
}
