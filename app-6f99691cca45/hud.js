// Drawn in the game's transparent foreground canvas, at game resolution.
import {title,crest} from './title.js';
export function makeHUD(canvas) {
  const c=canvas.getContext('2d'), tau=Math.PI*2;
  const ivory='#fff0cc', brass='#dbad67', shade='#110d0b';
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  function stops(gradient,colors) {
    colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
    return gradient;
  }
  function vertical(y,h,...colors) {
    return stops(c.createLinearGradient(0,y,0,y+h),colors);
  }
  function polygon(points,fill,stroke,width=1) {
    c.beginPath(); c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.closePath();
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function gem(x,y,d,fill=brass) {
    polygon([x-d,y,x,y-d,x+d,y,x,y+d],fill,shade,.8);
    polygon([x-d*.72,y,x,y-d*.72,x+d*.72,y,x,y+.2],ivory);
  }
  function haze(x,y,rx,ry,alpha) {
    c.save(); c.translate(x,y); c.scale(rx,ry);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'rgba(7,6,6,'+alpha+')');
    g.addColorStop(.54,'rgba(7,6,6,'+alpha*.71+')');
    g.addColorStop(1,'rgba(7,6,6,0)');
    rect(-1,-1,2,2,g);
    c.restore();
  }
  function text(str,x,y,size,tracking=0,fill=ivory) {
    c.save();
    c.font=size+'px Georgia, "Times New Roman", serif';
    c.textAlign='center'; c.textBaseline='alphabetic';
    c.letterSpacing=tracking+'px';
    c.shadowColor='#090501'; c.shadowBlur=4; c.shadowOffsetY=1.7;
    c.strokeStyle='rgba(13,8,4,.82)'; c.lineJoin='round'; c.lineWidth=1.9;
    c.strokeText(str,x,y);
    c.fillStyle=fill; c.fillText(str,x,y);
    const width=c.measureText(str).width;
    c.restore();
    return width;
  }

  function divider(x,y){
    c.save();c.translate(x,y);
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      c.fillStyle=stops(c.createLinearGradient(34,0,147,0),[brass,'#e3b16f00']);
      c.fillRect(30,-.5,117,1);gem(24,0,2.7);
      c.restore();
    }
    crest(c,0,0,.34);c.restore();
  }
  function heading(title,sub,x,y,size) {
    haze(x,y+6,323,105,.7);
    text(title.toUpperCase(),x,y,size,2.8,vertical(y-size,size,'#fffbe0','#ffe7b6','#ce9c54'));
    divider(x,y+21);
    text(sub,x,y+54,17,.16);
  }
  function hint(str,x,y) {
    const size=17;
    haze(x,y-6,Math.min(x*1.23,str.length*5.5+95),35,.81);
    const offset=14+text(str,x,y,size,.14)*.5;
    gem(x-offset,y-5,3);
    gem(x+offset,y-5,3);
  }

  const ruby=['#fead85','#d43f36','#9d1c26','#53141b'];
  const jade=['#b9f0cf','#56bca6','#23776c','#16403e'];
  function meter(x,y,w,h,value,palette) {
    c.save(); c.translate(x,y);
    const hw=h*.5, bevel=h*.54;
    function edge(d) {
      return [-d,0,bevel,-hw-d,w-bevel,-hw-d,w+d,0,w-bevel,hw+d,bevel,hw+d];
    }
    polygon(edge(3.5),shade);
    polygon(edge(2.3),vertical(-hw-2,h+4,'#e3be7b','#78522e','#b28245'));
    polygon(edge(1.1),'#180f0c');
    polygon(edge(0),'#201b1a');
    c.clip();
    const fill=w*Math.min(1,Math.max(0,value*.01));
    if(fill>0) {
      rect(0,-hw,fill,h,vertical(-hw,h,...palette));
      rect(0,-hw,fill,.77,'#fff2c666');
      if(fill<w) rect(fill-1,-hw,1,h,'#ffedb98c');
    }
    c.restore();
  }

  function shield(x,y,raised,blocked,broken) {
    c.save(); c.translate(x,y);
    function disk(r,fill,stroke,width=1) {
      c.beginPath(); c.arc(0,0,r,0,tau);
      if(fill){c.fillStyle=fill;c.fill();}
      if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
    }
    const active=raised||blocked;
    const edge=broken?'#fc7450':blocked?'#c2fffb':raised?'#ffe29c':'#c79a58';
    if(active||broken) {
      c.shadowColor=blocked?'#69ffef':broken?'#ac160b':'#ffd666';
      c.shadowBlur=blocked?15:9;
    }
    disk(25,shade,edge,1.2);
    c.shadowBlur=0;
    disk(23.5,vertical(-23,46,'#ffdf91','#795531','#d9b474','#4c2e18'));
    const face=c.createRadialGradient(-4,-6,1,0,0,23);
    stops(face,broken?['#851f16','#46211a','#200b09']:
       blocked?['#fbfffd','#50cecf','#1b5759']:
       raised?['#c3ffde','#2e958a','#0a343c']:['#39524c','#1d3334','#101a1d']);
    disk(21.1,face,shade,1.3);
    disk(18.5,null,edge,.65);
    for(let i=0;i<16;i++) {
      const r=i%2?11.9:i%4?14.4:17.9;
      polygon([-1.9,-7,0,-r,1.9,-7,0,-8],active?ivory:edge);
      polygon([0,-r,1.9,-7,0,-8],active?'#dfb564':'#795127');
      c.rotate(tau/16);
    }
    disk(6.35,'#31261a',edge,1.2);
    disk(4.4,vertical(-4,8,active?'#fffbd7':'#91e2ce',broken?'#bd240f':'#369183','#162e30'));
    c.restore();
  }
  function vitals(s,y,blocked) {
    const raised=s[40]>=.7&&!s[43]&&(!s[16]||s[16]>=.7);
    haze(107,y,192,48,.62);
    meter(55,y-8,183,9,s[12],ruby);
    meter(55,y+8,156,6.7,s[13],jade);
    gem(244,y-8,3.8);
    gem(217,y+8,3.1);
    shield(47,y,raised,blocked,s[43]>0);
  }
  function aim(x,y,charge,hit,blocked) {
    c.save(); c.translate(x,y);
    c.strokeStyle=blocked?'#b5fff6':hit?'#ffcd7c':'#fff6da';
    c.lineWidth=1.25; c.shadowColor='#000'; c.shadowBlur=2.5;
    c.globalAlpha=.91;
    if(hit)c.rotate(Math.PI/4);
    for(let j=0;j<4;j++){
      c.beginPath(); c.moveTo(0,3); c.lineTo(0,hit||blocked?11:7);
      c.stroke(); c.rotate(tau/4);
    }
    if(charge>0){
      c.strokeStyle=charge>.98?'#fff4b7':'#efb762'; c.lineWidth=1.9;
      c.beginPath(); c.arc(0,0,14,-tau/4,tau*(charge-.25)); c.stroke();
    }
    c.restore();
  }

  return (s,game)=>{
    const scale=Math.min(canvas.width/780,canvas.height/768,2.3);
    const w=canvas.width/scale,h=canvas.height/scale,x=w/2;
    c.setTransform(scale,0,0,scale,0,0);
    c.clearRect(0,0,w,h);
    const phase=s[0],t=s[1];
    if(s[18]<.52 || s[12]<23) {
      const flash=Math.max(0,1-s[18]*2)*.68+(1-s[12]/100)*.16;
      const halo=c.createRadialGradient(x,h/2,h*.19,x,h/2,w*.6);
      halo.addColorStop(0,'#58040000'); halo.addColorStop(1,'rgba(167,12,0,'+flash+')');
      rect(0,0,w,h,halo);
    }
    if(phase<=1) {
      const blocked=s[41]<.22;
      vitals(s,h-46,blocked);
      if(phase===1) {
        haze(x,34,245,76,.68);
        text('Arena Champion',x,36,21,.76);
        meter(x-119,52,238,7.8,s[28],ruby);
        gem(x-127,52,3.7); gem(x+127,52,3.7);
      }
      if(game.active&&!game.paused){
        const charging=s[16]>0 && s[16]<.7;
        aim(x,h/2,charging?s[21]:0,s[34]<.14,blocked);
        if(s[43]>0)text('Guard broken',x,h/2+43,18,.4,'#ffad89');
        else if(charging)text(['Chop','Slash','Thrust'][s[17]],x,h/2+43,16,.48);
      }
    }
    if(game.paused) {
      rect(0,0,w,h,'#0b080571');
      heading('Paused','Click to resume    ·    B   Main menu',x,h*.46,30);
    } else if(phase>=2 && t>.75) {
      c.globalAlpha=Math.min(1,(t-.75)*1.5);
      const dead=phase===3;
      rect(0,0,w,h,dead?'#10030177':'#130b0425');
      heading(dead?'You have died':'Victory','Press Enter to return to the ready room',x,h*.16,36);
      c.globalAlpha=1;
    } else if(!phase) {
      const bottom=h-(w<1020?103:40);
      if((!game.active || game.intro>0) && s[9]<-1200) {
        c.globalAlpha=game.active?Math.min(1,game.intro):1;
        heading('Arena Duel','Walk through the gate to face the champion.',x,72,29);
        text(title,x,29,15,1.85,brass);
        if(!game.active)hint('Click to take control    ·    B   Main menu',x,bottom);
        else hint('Hold right click to block. Drag with left click to choose a swing.',x,bottom);
        c.globalAlpha=1;
      } else if(s[9]>-1200 && game.fights===0) {
        hint('Hold to charge. Release to strike.',x,bottom);
      }
    }
  };
}
