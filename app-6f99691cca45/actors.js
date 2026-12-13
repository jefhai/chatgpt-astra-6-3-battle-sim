// Both editions supply the same joint and clip interface.
const clamp = x => Math.max(0, Math.min(1, x));
const lerp = (x, y, t) => x + (y-x)*t;

function floats(encoded) {
    const bytes = atob(encoded);
    const buffer = new Uint8Array(bytes.length);
    for (let i=0; i<bytes.length; ++i) buffer[i] = bytes.charCodeAt(i);
    return new Float32Array(buffer.buffer);
}

function prepare(rig, fighter) {
    for (const clip of Object.values(rig.clips)) {
        if (typeof clip.keys === 'string') clip.keys = floats(clip.keys);
    }
    for (const skin of fighter.skins) {
        skin.pn = new Float32Array(6*skin.size);
        for (const pair of skin.influences) if(typeof pair[1]==='string') pair[1] = floats(pair[1]);
    }
    const pose = () => new Float32Array(rig.width);
    fighter.pose = pose();
    fighter.overlay = pose();
    fighter.alternate = pose();
    fighter.gaitPose = pose();
    fighter.previous = pose();
    fighter.local = new Float32Array(16);
    fighter.bones = rig.nodes.map(() => new Float32Array(16));
}

// Affine column-major transforms. Each child is placed relative to its parent.
function multiply(a, b, out = new Float32Array(16)) {
    for (let i=0; i<16; i+=4) {
        const x=b[i], y=b[i+1], z=b[i+2];
        for (let j=0; j<3; ++j) {
            out[i+j] = a[j]*x + a[4+j]*y + a[8+j]*z + (i===12 ? a[12+j] : 0);
        }
    }
    out[15] = 1;
    return out;
}

function matrix(q, index, out) {
    const i=index*7, w=q[i], x=q[i+1], y=q[i+2], z=q[i+3];
    out[0]=1-2*(y*y+z*z); out[1]=2*(x*y+w*z);   out[2]=2*(x*z-w*y);
    out[4]=2*(x*y-w*z);   out[5]=1-2*(x*x+z*z); out[6]=2*(y*z+w*x);
    out[8]=2*(x*z+w*y);   out[9]=2*(y*z-w*x);   out[10]=1-2*(x*x+y*y);
    out[12]=q[i+4]; out[13]=q[i+5]; out[14]=q[i+6]; out[15]=1;
    return out;
}

// Shortest-arc quaternion nlerp and linear translation. Allows in-place mixing.
function mix(out, i, a, j, b, k, t) {
    const dot = a[j]*b[k]+a[j+1]*b[k+1]+a[j+2]*b[k+2]+a[j+3]*b[k+3];
    const u=1-t, v=dot<0 ? -t : t;
    const w=a[j]*u+b[k]*v, x=a[j+1]*u+b[k+1]*v;
    const y=a[j+2]*u+b[k+2]*v, z=a[j+3]*u+b[k+3]*v;
    const r=1/Math.sqrt(w*w+x*x+y*y+z*z);
    out[i]=w*r; out[i+1]=x*r; out[i+2]=y*r; out[i+3]=z*r;
    for (let m=4; m<=6; ++m) out[i+m]=a[j+m]*u+b[k+m]*t;
}

function sample(clip, phase, out) {
    const f=clamp(phase)*clip.steps, frame=Math.min(clip.steps-1, Math.floor(f));
    const j=frame*out.length, k=j+out.length;
    for (let i=0; i<out.length; i+=7) {
        mix(out, i, clip.keys, j+i, clip.keys, k+i, f-frame);
    }
}

function swingPhase(clip, swing) {
    const [peak, hit] = clip.attack;
    if (swing <= .4) return peak*swing/.4;
    if (swing <= .7) return lerp(peak, hit, (swing-.4)/.3);
    return lerp(hit, 1, (swing-.7)/.3);
}

function sampleSwing(fighter, clip, swing, time) {
    // A drag can change the cut during wind-up. Sample both at the same
    // normalized charge so the new cut still reaches its original hit key.
    const {overlay, alternate} = fighter;
    const restart=fighter.lastSwing>=.7 && swing<.4;
    if (clip!==fighter.cut || restart) {
        fighter.fromCut = restart ? null : fighter.cut;
        fighter.fromPhase = fighter.lastSwing;
        fighter.cut = clip;
        fighter.cutTime = time;
    }
    fighter.lastSwing=swing;
    sample(clip, swingPhase(clip, swing), overlay);
    const fade=clamp((time-fighter.cutTime)/.075);
    if (fighter.fromCut && fade<1) {
        const phase=lerp(fighter.fromPhase,swing,fade);
        sample(fighter.fromCut, swingPhase(fighter.fromCut, phase), alternate);
        for (let i=0; i<overlay.length; i+=7)
            mix(overlay, i, alternate, i, overlay, i, fade);
    } else fighter.fromCut=null;
}

function guardPose(rig, fighter, state) {
    const {pose, overlay} = fighter;
    const {block} = rig.clips;
    const {firstPerson, guard=0, blockAge=99} = state;
    const lift=clamp(guard);
    // Hold just before the contact marker. An impact drives the arm through
    // the authored recoil and eases it back into guard without lowering it.
    const t=clamp(blockAge/.31);
    const kick=t<.25 ? Math.sin(t*Math.PI*2) : .5+.5*Math.cos((t-.25)*Math.PI/.75);
    const phase=block.contact*(.65+.78*kick)*(.55+.45*lift);
    const arm=firstPerson ? .25+.75*lift : lift;
    const brace=.29+.36*kick;
    sample(block, phase, overlay);
    for (const bone of rig.nodes) {
        if (bone.slot<0) continue;
        const i=7*bone.slot;
        // Keep locomotion on the legs. Allow the sword to stay ready as
        // the torso braces and the shield arm takes the full motion.
        let weight=(1-fighter.mobility)*.35*lift;
        if (bone.leftArm) weight=arm;
        else if (bone.upper) weight=lift*(bone.name.startsWith('Bip01 R ') ? brace : .6);
        if (weight>0) mix(pose,i,pose,i,overlay,i,weight);
    }
}

function animate(data, rig, fighter, who, state) {
    const {clips, nodes} = rig, {pose, previous, overlay} = fighter;
    const {time, forward, side, swing, hit, jump, death, stride, running} = state;
    const moving = Math.hypot(forward,side)>5;
    const dt=time-fighter.lastTime;
    if (dt<0 || dt>.25) {
        fighter.gait=null;
        fighter.turnEnd=0;
        fighter.cut=null;
    } else if (dt>0) {
        const delta=state.yaw-fighter.lastYaw;
        const rate=Math.atan2(Math.sin(delta),Math.cos(delta))/dt;
        if (!moving && !jump && !swing && death<0 && Math.abs(rate)>.5) {
            const turn=rate>0 ? 'turnright1h' : 'turnleft1h';
            if (fighter.gait!==turn) fighter.turnStart=time;
            fighter.turn=turn;
            fighter.turnEnd=time+.13;
        }
    }
    fighter.lastTime=time;
    fighter.lastYaw=state.yaw;
    const target = moving || jump>0 ? 1 : 0;
    fighter.mobility = dt>=0 && dt<=.25
        ? lerp(fighter.mobility, target, 1-Math.exp(-dt*24)) : target;
    let name='idle1h', phase=((time + who*.67)/clips.idle1h.duration)%1;
    if (death >= 0 && !state.firstPerson) {
        name=who?'death1':'death2';
        phase=death/clips[name].duration;
    } else if (jump>0) {
        name='jump1h';
        phase=jump;
    } else if (moving) {
        const direction = Math.abs(side)>Math.abs(forward)
            ? (side>0 ? 'right' : 'left') : (forward>0 ? 'forward' : 'back');
        name=(running ? 'run' : 'walk') + direction + '1h';
        phase=(stride/data.body.clips[name].stride)%1;
    } else if (!swing && time<fighter.turnEnd && clips[fighter.turn]) {
        name=fighter.turn;
        phase=((time-fighter.turnStart)/clips[name].duration)%1;
    }

    // Cross-fade changing gait without losing the footfall phase. Attacks play
    // on the full body while stationary, or above the moving hips in a stride.
    if (name !== fighter.gait) {
        previous.set(death>=0 ? pose : fighter.gaitPose);
        // A fall can start offscreen. Blend only during its first 100 ms,
        // even if the last visible pose was still standing.
        fighter.fade = fighter.gait ? time-(death>=0 ? death : 0) : time-1;
        fighter.gait = name;
    }
    sample(clips[name], phase, pose);
    const fade=clamp((time-fighter.fade)/.1);
    if (fade<1) {
        for (let i=0; i<pose.length; i+=7) mix(pose, i, previous, i, pose, i, fade);
    }

    fighter.gaitPose.set(pose);
    if (death>=0 || !swing) fighter.cut=null;
    if (death>=0) {
        return;
    }
    let blend=0;
    if (swing>0) {
        const clip=clips[['chop','slash','thrust'][state.type]];
        sampleSwing(fighter,clip,swing,time);
        blend=clamp(Math.min(swing,1-swing)*12);
    } else if (hit>=0 && hit<.52) {
        sample(who ? clips.hit2 : clips.hit1, hit/.52, overlay);
        blend=clamp(Math.min(hit,.52-hit)*10);
    }
    if (blend>0) {
        for (const bone of nodes) {
            if (bone.slot<0) continue;
            const i=7*bone.slot;
            const weight=!bone.upper && !state.firstPerson ? 1-.87*fighter.mobility : 1;
            mix(pose, i, pose, i, overlay, i, blend*weight);
        }
    }
    // Wide- and two-handed stances brace with the hands on their existing grips.
    if(state.noShield && state.guard>0 && swing===0){
        sample(clips.slash,.143+.049*clamp(1-state.blockAge/.22),overlay);
        for(const bone of nodes){
            if(bone.slot<0 || (!bone.upper&&!state.firstPerson))continue;
            const i=bone.slot*7;
            mix(pose,i,pose,i,overlay,i,state.guard*.61);
        }
    }
    if (!who && !state.noShield && clips.block && (state.firstPerson || state.guard>0)) guardPose(rig,fighter,state);
}

// Battlefield victory gesture. Let the sampled stance carry the weight on
// the legs. Wind up through the spine, lead with the shoulder and send the
// fist up on the accented syllable. All timing is absolute per soldier.
function saluteJoints(rig) {
    const ids=Object.fromEntries(rig.nodes.map((n,i)=>[n.name,i]));
    const arm=side=>{
        const joint=name=>ids['Bip01 '+side+' '+name];
        const shoulder=joint('UpperArm'), elbow=joint('Forearm'), wrist=joint('Hand');
        const roots=new Set([shoulder,elbow,wrist]), children=[];
        rig.nodes.forEach(({parent},i)=>{
            if (roots.has(parent) && !roots.has(i)) {
                roots.add(i);
                children.push(i);
            }
        });
        return {clavicle:joint('Clavicle'),shoulder,elbow,wrist,children};
    };
    return {right:arm('R'),left:arm('L'),socket:ids['Weapon Bone'],neck:ids['Bip01 Neck'],
        head:ids['Bip01 Head'],back:ids['Bip01 Spine1'],chest:ids['Bip01 Spine2']};
}

function saluteLead(rig,fighter,state) {
    if (!state.salute || state.death>=0) return null;
    const {time:t,variant:v}=state.salute;
    if (t<=-.18 || t>=2.67) return null;
    const joints=rig.saluteJoints??=saluteJoints(rig);
    const {pose}=fighter;
    const ease=(a,b)=>{
        const u=clamp((t-a)/(b-a));
        return u*u*(3-2*u);
    };
    const spear=state.kind===2, paired=spear || state.kind===1;
    const wind=ease(-.18,.015)*(1-ease(.015,.32));
    const reach=ease(-.02,.42)*(1-ease(2.03+.12*v,2.67));
    const punch=ease(.405+.055*v,.72)*(1-ease(1.45+.23*v,2.27+.08*v));
    const rebound=ease(.72,.84)*(1-ease(.84,1.13));
    const sway=Math.sin((t-.72)*(3.75+v)+v*5.1);
    const high=punch*(1-.061*rebound-ease(.85,2)*(.054+.029*sway));
    const expand=.062*wind-.044*reach-.111*high;
    const twist=(paired && !spear && !state.firstPerson ? .45 : .09)*reach+(.13*v-.064)*high;
    // Postmultiply a local rotation vector into the native joint frame.
    function turn(j,x,y,z) {
        const k=7*rig.nodes[j].slot;
        const a=Math.sqrt(x*x+y*y+z*z),s=a?Math.sin(a*.5)/a:0,c=Math.cos(a*.5);
        const w=pose[k],i=pose[k+1],u=pose[k+2],h=pose[k+3];
        pose[k]=w*c-s*(i*x+u*y+h*z);
        pose[k+1]=i*c+s*(w*x+u*z-h*y);
        pose[k+2]=u*c+s*(w*y+h*x-i*z);
        pose[k+3]=h*c+s*(w*z+i*y-u*x);
    }
    turn(joints.back,twist*.5,-.036*high,expand*.53);
    turn(joints.chest,twist*.5,-.029*high,expand*.47);
    turn(joints.head,-twist*.79-.12*high,.035*sway*high,.069*wind-.145*high);
    turn(joints.right.clavicle,0,-.11*wind+.22*reach+.38*high,.11*wind-.245*reach);
    turn(joints.left.clavicle,0,paired?-.13*reach-.23*high:.09*high,paired ? .08*reach : -.12*high);
    return {joints,paired,spear,v,reach,high,wind,sway};
}

const plus=(a,b,w=1)=>[a[0]+w*b[0],a[1]+w*b[1],a[2]+w*b[2]];
const between=(a,b,f)=>[lerp(a[0],b[0],f),lerp(a[1],b[1],f),lerp(a[2],b[2],f)];
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const column=(m,i=12)=>[m[i],m[i+1],m[i+2]];
function unit3(v) {
    const r=1/Math.sqrt(Math.max(1e-12,dot3(v,v)));
    return [v[0]*r,v[1]*r,v[2]*r];
}
function frame3(m,x,y,z,p) {
    m.set(x,0);m.set(y,4);m.set(z,8);m.set(p,12);
}

// Solve the elbow in the plane of the shoulder, target wrist and outward
// pole. Both limb axes run along local +X, flexion is around local -Z.
function saluteArm(rig,fighter,arm,wrist,X,Y,Z,pole,weight) {
    const {bones,pose,local}=fighter;
    const upper=bones[arm.shoulder],lower=bones[arm.elbow],hand=bones[arm.wrist];
    const root=column(upper),dir=plus(wrist,root,-1);
    const a=pose[7*rig.nodes[arm.elbow].slot+4],b=pose[7*rig.nodes[arm.wrist].slot+4];
    const d=Math.max(Math.abs(a-b)+.01,Math.min(a+b-.03,Math.sqrt(dot3(dir,dir))));
    const line=unit3(dir),along=(a*a-b*b+d*d)/(2*d);
    const aim=between(column(upper,0),pole,weight);
    const outward=unit3(plus(aim,line,-dot3(line,aim)));
    const bend=plus(plus(root,line,along),outward,Math.sqrt(Math.max(0,a*a-along*along)));
    const end=plus(root,line,d);
    const u=unit3(plus(bend,root,-1)),l=unit3(plus(end,bend,-1));
    const hinge=unit3(cross3(l,u));
    frame3(upper,u,cross3(hinge,u),hinge,root);
    frame3(lower,l,cross3(hinge,l),hinge,bend);
    frame3(hand,X,Y,Z,end);
    // Keep fingers, bracers, and the actual equipment socket on their keys.
    for (const i of arm.children) {
        const n=rig.nodes[i];
        multiply(bones[n.parent],n.rest||matrix(pose,n.slot,local),bones[i]);
    }
}

function saluteHands(rig,fighter,cue) {
    const {joints,paired,spear,v,reach,high,wind,sway}=cue;
    const {bones,pose,local}=fighter;
    if (!reach) return;
    const neck=column(bones[joints.neck]),weapon=bones[joints.socket];
    const spread=v-.5, drift=high*sway;
    // The haft lies along the socket's Y axis. Draw it up close to the
    // chest before the punch, keeping the long shaft clear of the face.
    const up=unit3([ (spear ? .48 : paired ? .19 : -.14)*(1-high)+(.14+.26*spread)*high+.04*drift,
        .09-.36*high+.046*drift,1 ]);
    const edge=unit3(cross3([paired?-.56:-.21,1,0],up));
    const target=plus(neck,[
        (paired?10:18)+(paired?-1:1)*high+spread*(paired?3:8)+drift,
        (paired?24:22)-2*high+2*spread,
        2+31*high+spread-2*wind
    ]);
    const start=column(weapon),grip=between(start,target,reach);
    const y=unit3(between(column(weapon,4),up,reach));
    const x=unit3(cross3(y,between(column(weapon,8),edge,reach)));
    const z=cross3(x,y);
    // Recover the exact wrist from the animated socket, including the
    // different wrist offsets of the first-person and wide-grip rigs.
    const socket=matrix(pose,rig.nodes[joints.socket].slot,local);
    const axis=k=>[
        x[0]*socket[k]+y[0]*socket[k+4]+z[0]*socket[k+8],
        x[1]*socket[k]+y[1]*socket[k+4]+z[1]*socket[k+8],
        x[2]*socket[k]+y[2]*socket[k+4]+z[2]*socket[k+8]
    ];
    const a=axis(0),b=axis(1),c=axis(2);
    const wrist=plus(plus(plus(grip,a,-socket[12]),b,-socket[13]),c,-socket[14]);
    let offset;
    if (paired) {
        // Record the sampled off-hand contact before moving the weapon.
        const left=bones[joints.left.wrist];
        const palm=plus(plus(plus(column(left),column(left,0),6),column(left,4),.8),column(left,8),-1);
        const delta=plus(palm,start,-1);
        offset=[dot3(delta,column(weapon,0)),dot3(delta,column(weapon,4)),dot3(delta,column(weapon,8))];
    }
    saluteArm(rig,fighter,joints.right,wrist,a,b,c,[.8,-.49,-.68+.86*high],reach);
    if (!paired) return;
    // Keep the off hand on the same moving line, further down the long
    // pole. Ease the rear hand towards the pommel for leverage at extension.
    const left=bones[joints.left.wrist];
    const spacing=spear?23:9+4.5*high;
    const hold=plus(plus(plus(column(weapon),x,(1-reach)*offset[0]),y,
        lerp(offset[1],-spacing,reach)),z,(1-reach)*offset[2]);
    const lz=unit3(between(column(left,8),[-y[0],-y[1],-y[2]],reach));
    const ly=unit3(cross3(lz,between(column(left,0),[.88,.54,0],reach)));
    const lx=cross3(ly,lz);
    const rear=plus(plus(plus(hold,lx,-6),ly,-.8),lz,1);
    saluteArm(rig,fighter,joints.left,rear,lx,ly,lz,[-1,.26,-.53+.75*high],reach);
}

function deform(skin, bones) {
    const out=skin.pn;
    out.fill(0);
    for (const [index, rows] of skin.influences) {
        const m=bones[index];
        for (let i=0; i<rows.length; i+=8) {
            const j=rows[i]*6, w=rows[i+1];
            const x=rows[i+2], y=rows[i+3], z=rows[i+4];
            const nx=rows[i+5], ny=rows[i+6], nz=rows[i+7];
            for (let axis=0; axis<3; ++axis) {
                out[j+axis]+=m[axis]*x+m[4+axis]*y+m[8+axis]*z+m[12+axis]*w;
                out[j+3+axis]+=m[axis]*nx+m[4+axis]*ny+m[8+axis]*nz;
            }
        }
    }
    return out;
}

// These are armor attachments only. Calculate the amount of clearance
// needed from the sampled upper arm, without modifying its animation.
function raisedPlate(rig, fighter, who, socket) {
    const bones=fighter.bones;
    const ids=rig.armorJoints ??= Object.fromEntries(rig.nodes.map((n,i)=>[n.name,i]));
    const right=socket===ids['Bip01 R Clavicle'];
    if (!right && !(who && socket===ids['Bip01 L Clavicle'])) return bones[socket];
    const arm=bones[ids[right ? 'Bip01 R UpperArm' : 'Bip01 L UpperArm']];
    const base=who ? bones[ids['Bip01 Spine2']] : bones[socket];
    const elevation=arm[0]*base[0]+arm[1]*base[1]+arm[2]*base[2];
    const t=clamp(who ? (elevation+.86)/1.04 : (elevation-.78)/.2);
    const a=(who ? (right ? 1.42 : 1.19) : .59)*t*t*(3-2*t);
    const c=Math.cos(a), s=Math.sin(a);
    if (!who) return multiply(base,[c,0,-s,0, 0,1,0,0, s,0,c,0, 5-5*c,0,5*s,1]);
    // The shrine pauldrons are hinged to the cuirass. Their vertices are
    // stored in the original clavicle frames, here expressed in Spine2.
    const d=right ? 1 : -1;
    const pivot=9.9;
    const x=2.32-pivot;
    const hinge=[s,0,-c*d,0, 0,-1,0,0, -c*d,0,-s,0, 10.43+s*x,0,-d*(pivot+c*x),1];
    const forward=arm[0]*base[4]+arm[1]*base[5]+arm[2]*base[6];
    const sweep=forward*t*.89;
    const b=Math.cos(sweep), h=Math.sin(sweep);
    const swivel=[b,-h,0,0, h,b,0,0, 0,0,1,0, 10.43*(1-b),10.43*h,0,1];
    return multiply(multiply(base,swivel),hinge);
}

export function drawActor(data, who, state, draw) {
    const fp=!!state.firstPerson;
    const rig=fp ? data.arms : data.body;
    const fighter=data.fighters[fp ? 2 : who];
    if (!fighter.pose) prepare(rig, fighter);
    animate(data, rig, fighter, who, state);
    const cue=saluteLead(rig,fighter,state);
    const {bones, pose, local} = fighter;
    for (let i=0; i<rig.nodes.length; ++i) {
        const node=rig.nodes[i];
        const transform=node.rest || matrix(pose,node.slot,local);
        if (node.parent<0) bones[i].set(transform);
        else multiply(bones[node.parent],transform,bones[i]);
        if (fp && !state.noShield && i===rig.shoulder) {
            // Reframe the entire left arm for the first-person projection.
            // Hand, straps and shield move together on the original sockets.
            const lift=clamp(state.guard||0);
            bones[i][12]-=6+6*lift;
            bones[i][13]+=6;
            bones[i][14]+=1.5-6*lift;
        }
    }
    if (cue) saluteHands(rig,fighter,cue);
    const c=Math.cos(state.yaw), s=Math.sin(state.yaw);
    const eye=fp ? bones[rig.camera] : null;
    const world=fp
        ? new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, -eye[12],-eye[13],-eye[14],1])
        : new Float32Array([c,-s,0,0, s,c,0,0, 0,0,1,0, state.x,state.y,state.z,1]);
    if (fp && cue) {
        // Follow the raised grip inside the independent viewmodel projection.
        const angle=cue.high*.49, cs=Math.cos(angle), sn=Math.sin(angle);
        world[5]=world[10]=cs;world[6]=-sn;world[9]=sn;
        world[13]=-cs*eye[13]-sn*eye[14];
        world[14]=sn*eye[13]-cs*eye[14];
    }
    for (const [id, socket, mirror, offset] of fighter.rigid) {
        const model=multiply(world,fp ? bones[socket] : raisedPlate(rig,fighter,who,socket));
        if (offset) for (let i=0; i<3; ++i) {
            model[12+i]+=offset[0]*model[i]+offset[1]*model[4+i]+offset[2]*model[8+i];
        }
        if (mirror) for (let i=0; i<3; ++i) model[i]*=-1;
        draw(id,model);
    }
    for (const skin of fighter.skins) draw(skin.mesh,world,deform(skin,bones));
}

// A crowd member has an independent clip clock and a compact palette in GPU storage.
// The sampled keys, hierarchy, swing timing and local transforms are shared with the duel.
export function crowdPose(rig,fighter,s,b,time,index,out,salute=null) {
    const st=fighter.state??={firstPerson:false};
    if(!fighter.pose){
        fighter.skins=[];
        prepare(rig,fighter);
        fighter.data={body:rig};
        fighter.bones=rig.nodes.map((_,i)=>out.subarray((index*64+i)*16,(index*64+i+1)*16));
    }
    // The GPU slot can be recycled when a soldier leaves the nearest ranks.
    // Use the source soldier for gait and idle phase, never the storage index.
    const soldier=(b-16)/32;
    if(fighter.soldier!==soldier){
        fighter.soldier=soldier;
        fighter.lastYaw=s[b+3];
        fighter.turnEnd=0;
    }
    st.time=time+(soldier*.618034%1)*2.71;
    st.yaw=s[b+3];st.forward=s[b+6];st.side=s[b+7];
    st.swing=s[b+8];st.type=s[b+9];st.hit=s[b+10];st.death=s[b+11];
    st.jump=s[2]>=2?0:s[b+12];st.charge=s[b+13];st.stride=s[b+14]+(soldier*52.73%103);
    st.running=s[b+15];st.guard=s[b+18];st.blockAge=s[b+19];
    st.salute=salute;st.kind=s[b+17];
    const block=(st.kind===0||st.kind===4);
    st.noShield=!block;
    animate(fighter.data,rig,fighter,st.death<0 && block && st.guard>0 ? 0 : s[b+16],st);
    const cue=saluteLead(rig,fighter,st);
    for(let i=0;i<rig.nodes.length;i++){
        const bone=rig.nodes[i], local=bone.rest||matrix(fighter.pose,bone.slot,fighter.local);
        if(bone.parent<0)fighter.bones[i].set(local);
        else multiply(fighter.bones[bone.parent],local,fighter.bones[i]);
    }
    if (cue) saluteHands(rig,fighter,cue);
}
