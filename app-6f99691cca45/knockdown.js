// Shared position-based articulated simulation, seeded from the actual pose
// on the frame before the handoff. The battle clock owns time, so
// pausing, slow motion, and skipping render frames need no special cases.
const hz=90, step=1/hz, sleep=hz*2.6;
const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
const sub=(a,b)=>add(a,b,-1);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const length=a=>Math.sqrt(dot(a,a));
const unit=a=>{const k=1/Math.max(1e-9,length(a));return [a[0]*k,a[1]*k,a[2]*k]};
const col=(m,i=12)=>[m[i],m[i+1],m[i+2]];
const mid=(a,b)=>add(a,sub(b,a),.5);

function trunk(d,field){
    const l=d.left,r=d.right;
    const a=l.shoulder[field],b=r.shoulder[field];
    const hip=mid(l.hip[field],r.hip[field]);
    const up=unit(sub(mid(a,b),hip));
    const forward=unit(cross(up,sub(b,a)));
    return {origin:hip,x:cross(forward,up),y:forward,z:up};
}

function seed(rig,bones,who,variant,forward,side,shock=false){
    const pose=bones.map(m=>m.slice());
    const id=Object.fromEntries(rig.nodes.map((n,i)=>[n.name,i]));
    const d={pose,tick:0,particles:[],links:[],legs:[],parts:[],body:[],detached:variant===2};
    const coin=Math.sin(who*23.135+1.9),drift=Math.cos(who*5.39);
    // The upper body carries more momentum than the feet. A moving actor
    // continues into the fall; stationary actors buckle in varied directions.
    const across=(variant===1?92:47)*coin+side*.78;
    const along=variant===1?17:variant===0?-108:variant===2?-74:
        Math.abs(forward)>84?forward*.78:drift>0?-98:91;
    function point(p,r,w,k,s=0){
        const v=[across*k+s*(13+11*drift),along*k+s*17*coin,-12*k];
        const particle={p,start:p.slice(),old:add(p,v,-step),r,w};
        d.particles.push(particle);
        return particle;
    }
    function link(a,b,min,max=min,stiffness=1){
        if(min===undefined)min=max=length(sub(a.p,b.p));
        const k=stiffness/(a.w+b.w);
        const edge={a:a.p,b:b.p,min,max,u:k*a.w,v:k*b.w};
        d.links.push(edge);
        return edge;
    }
    function segment(root,tip,i){
        // Transport an orthogonal reference along the limb so twists are
        // continuous through a fall, including when an arm turns 180°.
        const x=unit(sub(tip.p,root.p)),z=unit(cross(x,col(pose[i],4)));
        const basis={x,y:cross(z,x),z,origin:root.start};
        const part={i,root,tip,basis,y:basis.y,ids:[i]};
        d.parts.push(part);
        return part;
    }
    function limb(prefix,s){
        const lookup=name=>id['Bip01 '+prefix+' '+name];
        const joint=(name,...args)=>point(col(pose[lookup(name)]),...args);
        const hip=joint('Thigh',9.6,.33,.47,s*.28);
        const knee=joint('Calf',5.5,.87,.32,s);
        const ankle=joint('Foot',4.96,1.35,.06,s);
        const shoe=pose[lookup('Foot')];
        const toe=point(add(add(ankle.p,col(shoe,4),10.5),col(shoe,0),2.4),3.31,2.5,.02,s);
        const shoulder=joint('UpperArm',8.8,.46,1.26,s*.74);
        const elbow=joint('Forearm',4.6,1.3,1.04,s*2);
        const wrist=joint('Hand',3.63,1.95,.55,s*2.1);
        const fist=point(add(wrist.p,col(pose[lookup('Hand')],0),7.4),3.91,2.5,.5,s*2.3);
        link(hip,knee);link(knee,ankle);link(ankle,toe);
        link(shoulder,elbow);link(elbow,wrist);link(wrist,fist);
        // Flexion stops, ankle limits and clearance against the torso.
        const flex=link(hip,ankle,31,69.63,.16);
        const bend=link(shoulder,ankle,62,120,.28);
        link(shoulder,knee,46,88,.34);
        d.legs.push({flex,bend,rest:(along<0?65:60)+s*coin*3.35});
        link(knee,toe,33,45,.56);
        link(shoulder,wrist,10.3,34.9,.75);
        link(elbow,fist,19.3,24.35,.68);
        link(wrist,hip,11,120,.62);link(elbow,hip,13.5,120,.56);
        segment(hip,knee,lookup('Thigh'));
        segment(knee,ankle,lookup('Calf'));
        segment(ankle,toe,lookup('Foot'));
        segment(shoulder,elbow,lookup('UpperArm'));
        segment(elbow,wrist,lookup('Forearm'));
        const hand=segment(wrist,fist,lookup('Hand'));
        for(let i=0;i<pose.length;i++)if(hand.ids.includes(rig.nodes[i].parent))hand.ids.push(i);
        return {hip,knee,ankle,shoulder,elbow,wrist};
    }
    const l=d.left=limb('L',-1),r=d.right=limb('R',1);
    link(l.knee,r.knee,11,30,.46);
    link(l.ankle,r.ankle,8,52,.37);
    for(const p of ['wrist','elbow'])link(l[p],r[p],8,200,.88);
    for(const [a,b] of [[l,r],[r,l]]){
        link(a.shoulder,b.knee,55,105,.42);
        link(a.shoulder,b.ankle,75,128,.33);
    }
    d.trunk=trunk(d,'start');
    const chest=point(add(mid(l.shoulder.p,r.shoulder.p),d.trunk.z,-14),10.6,.3,.9);
    const cage=[l.hip,r.hip,l.shoulder,r.shoulder,chest];
    for(let i=1;i<cage.length;i++)for(let j=0;j<i;j++)link(cage[i],cage[j]);
    for(const arm of [l,r]){
        link(chest,arm.elbow,14,90,.69);link(chest,arm.wrist,14,90,.65);
    }
    d.headId=id['Bip01 Head'];
    const m=pose[d.headId];
    const head=d.head=point(add(col(m),col(m,0),8),8.8,.91,1.37);
    if(d.detached){
        head.old=add(head.p,[coin>0?91:-91,-33+drift*19,9],-step);
        d.spin=0;
        d.axis=unit([.36,coin,.61]);
    }else{
        // A soft triangle at the base of the skull lets the head settle
        // independently without stretching away from the collar.
        link(head,l.shoulder);link(head,r.shoulder);
        const n=length(sub(head.p,chest.p));
        link(head,chest,n-.84,n+.26,.91);
    }
    if(shock){
        // Also move every armor pivot and hardpoint with its nearest
        // articulated ancestor. A pauldron or shoe cannot orbit the hips.
        const owner=[];
        for(const part of d.parts)owner[part.i]=part;
        for(let i=0;i<pose.length;i++){
            const part=owner[rig.nodes[i].parent];
            if(!part||owner[i])continue;
            owner[i]=part;
            if(!part.ids.includes(i))part.ids.push(i);
        }
    }
    const limbBones=new Set(d.parts.flatMap(p=>p.ids));
    for(let i=0;i<pose.length;i++)if(i!==d.headId&&!limbBones.has(i))d.body.push(i);
    return d;
}

// During siege flight the simulation translates the centre of mass.
// Integrate rotation and limb inertia here in the translating local frame.
function launch(d,events,j,yaw,id){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const x=c*events[j+6]-s*events[j+7],y=s*events[j+6]+c*events[j+7];
    const n=Math.hypot(x,y)||1,dx=x/n,dy=y/n;
    const force=events[j+10],twist=Math.cos(id*1.37);
    const speed=1.76+force*(1.52+.74*twist);
    d.flight={x,y,until:0,landed:false};
    for(const a of d.particles){
        const [u,v,h]=a.p;
        const turn=(h-65)*speed,spin=twist*1.36;
        const arm=a.w>1.5&&h>45;
        a.old=add(a.p,[dx*turn-spin*v,dy*turn+spin*u,
            -speed*(u*dx+v*dy)+(arm?71:0)],-step);
    }
}

function advance(d){
    const flight=d.flight;
    const dt=d.step||step;
    const airborne=flight&&d.tick<flight.until;
    if(flight&&!airborne&&!flight.landed){
        flight.landed=true;
        const vz=Math.min(335,flight.until*dt*242);
        for(const a of d.particles){
            a.old[0]-=dt*flight.x*.27;
            a.old[1]-=dt*flight.y*.27;
            a.old[2]+=dt*vz;
        }
    }
    for(const a of d.particles){
        const {p,old,r}=a;
        const floor=!airborne&&p[2]<=r+.005;
        const drag=airborne ? .9985 : floor ? (a===d.head&&d.detached ? .914 : .68) : .994;
        const vx=(p[0]-old[0])*drag,vy=(p[1]-old[1])*drag;
        let vz=(p[2]-old[2])*(airborne ? .9985 : .99);
        if(floor&&vz<0)vz=Math.min(1,-vz*(a===d.head&&d.detached ? .31 : .13));
        old[0]=p[0];old[1]=p[1];old[2]=p[2];
        p[0]+=vx;p[1]+=vy;p[2]+=vz-(airborne?0:795*dt*dt);
    }
    if(d.detached)d.spin+=step*6.2*Math.exp(-Math.max(0,d.tick*step-.48)*5.1);
    // Transfer the weight from the planted feet onto the hips. As the
    // heels slide out, relax the knees from their initial degree of flex.
    const relax=Math.max(0,Math.min(1,((d.tick-(flight?.until||0))*dt-.29)/.68));
    const settle=relax*relax*(3-2*relax);
    for(const {flex,bend,rest} of d.legs){
        flex.min=31+(rest-31)*settle;
        bend.min=62+(rest-37)*settle;
    }
    constrain(d,airborne,d.step?5:8);
    d.tick++;
}
function constrain(d,airborne,iterations){
    for(let pass=0;pass<iterations;pass++){
        for(const {a,b,min,max,u,v} of d.links){
            const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
            const n=Math.sqrt(x*x+y*y+z*z+1e-15);
            if(n>=min&&n<=max)continue;
            const error=1-(n<min?min:max)/n,ka=u*error,kb=v*error;
            a[0]+=ka*x;a[1]+=ka*y;a[2]+=ka*z;
            b[0]-=kb*x;b[1]-=kb*y;b[2]-=kb*z;
        }
        if(!airborne)for(const a of d.particles)if(a.p[2]<a.r)a.p[2]=a.r;
    }
}

// Change of basis applied to an entire rigid group, including any finger
// joints and costume sockets authored relative to that group.
function basisRotation(a,x,y,z){
    return v=>add(add([0,0,0],x,dot(a.x,v)),add(add([0,0,0],y,dot(a.y,v)),z,dot(a.z,v)));
}
function move(m,p,base,target,rotate){
    for(let k=0;k<12;k+=4)m.set(rotate(col(p,k)),k);
    m.set(add(target,rotate(sub(col(p),base))),12);
    m[15]=1;
}
function bake(d,bones){
    const t=trunk(d,'p'),rotate=basisRotation(d.trunk,t.x,t.y,t.z);
    for(const i of d.body)move(bones[i],d.pose[i],d.trunk.origin,t.origin,rotate);
    for(const part of d.parts){
        const x=unit(sub(part.tip.p,part.root.p));
        const z=unit(cross(x,part.y));
        part.y=cross(z,x);
        const swing=basisRotation(part.basis,x,part.y,z);
        for(const i of part.ids)move(bones[i],d.pose[i],part.root.start,part.root.p,swing);
    }
    let turn=rotate;
    if(d.detached){
        const c=Math.cos(d.spin),s=Math.sin(d.spin);
        turn=v=>add(add(add([0,0,0],v,c),cross(d.axis,v),s),d.axis,(1-c)*dot(d.axis,v));
    }
    move(bones[d.headId],d.pose[d.headId],d.head.start,d.head.p,turn);
}

function recover(bones,target,t){
    const f=t*t*(3-2*t);
    for(let i=0;i<bones.length;i++){
        const b=bones[i],m=target[i];
        // Orthogonalise the blended joint frame. Use a little extra dip
        // at the waist to bring feet under the body before standing.
        const mix=k=>add(col(b,k),sub(col(m,k),col(b,k)),f);
        const x=unit(mix(0)),z=unit(cross(x,mix(4))),y=cross(z,x);
        const position=mix(12);
        position[2]-=Math.max(0,m[14])*.119*Math.sin(Math.PI*f);
        b.set(x,0);b.set(y,4);b.set(z,8);b.set(position,12);
    }
}

export function fallPose(rig,fighter,age,id,variant,forward=0,side=0,events=null,j=0,yaw=0,recovery=0){
    const until=events?Math.round(hz*Math.max(events[j+5],events[j+4])):0;
    const tick=Math.min(sleep+until,Math.max(0,Math.round(age*hz)));
    let d=fighter.ragdoll;
    if(!d||tick<d.tick){
        d=fighter.ragdoll=seed(rig,events?fighter.bones:d?.pose??fighter.bones,id,variant,forward,side);
        if(events)launch(d,events,j,yaw,id);
    }else if(d.tick===tick&&!recovery)return;
    if(events)d.flight.until=until;
    if(recovery){
        d.target??=fighter.bones.map(()=>new Float32Array(16));
        for(let i=0;i<d.target.length;i++)d.target[i].set(fighter.bones[i]);
    }
    while(d.tick<tick)advance(d);
    bake(d,fighter.bones);
    if(recovery)recover(fighter.bones,d.target,recovery);
}

// Impact motion is local to a moving simulation root. Keep every body
// independent of the crowd palette: changing zoom, rank or view must never
// change which soldier is on the floor. A new serial can also launch a body
// that is still tumbling, halfway upright, or already lying on the ground.
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const shockHz=48;
function tumble(d,yaw,id,events,j){
    const c=Math.cos(yaw),s=Math.sin(yaw),power=events[j+4];
    const dx=c*events[j+2]-s*events[j+3],dy=s*events[j+2]+c*events[j+3];
    const twist=Math.cos(id*1.37+events[j]*2.71);
    const speed=(2.3+power*2.55)*(1+.3*twist);
    const anchor=d.trunk.origin;
    d.step=1/shockHz;
    d.flight={x:dx*(50+50*power),y:dy*(50+50*power),until:0,landed:false};
    for(const a of d.particles){
        const [u,v,h]=sub(a.p,anchor);
        const turn=h*speed,spin=twist*1.84;
        const flail=a.w>1?Math.sin(id*6.1+u)*57:0;
        a.old=add(a.p,[dx*turn-spin*v,dy*turn+spin*u,
            -speed*(u*dx+v*dy)+flail],-d.step);
    }
}

// Integrate limb motion about the translating hip, not about the camera.
// Limit lateral drift of the pose so the rendered feet can meet the actual
// landing spot even when the simulation root bounces against an obstacle.
function anchorHip(d){
    const hip=mid(d.left.hip.p,d.right.hip.p);
    // A body launched from prone can rotate below the airborne root.
    // Lift the whole chain clear of the approaching floor and translate
    // the Verlet history equally so contact cannot inject upward speed.
    const t=d.tick*d.step,remaining=(d.flight.until-d.tick)*d.step;
    const height=313.5*t*remaining;
    let lift=0;
    for(const a of d.particles)lift=Math.max(lift,a.r-a.p[2]-height);
    for(const a of d.particles)for(let k=0;k<2;k++){
        const drift=(hip[k]-d.trunk.origin[k])*.22;
        a.p[k]-=drift;a.old[k]-=drift;
    }
    if(lift)for(const a of d.particles){a.p[2]+=lift;a.old[2]+=lift;}
}

// Gather the feet, brace one hand, then lift the hips and unfold the
// knees. The same links used in flight hold the limb lengths during the
// push. Blend the last half into the actor's own current sampled stance.
function standUp(d,target,t,id){
    if(!d.rest)d.rest=d.particles.map(a=>a.p.slice());
    for(let i=0;i<d.particles.length;i++){
        const a=d.particles[i];
        for(let k=0;k<3;k++)a.p[k]=d.rest[i][k];
    }
    const rise=ease((t-.32)/.68),brace=ease(t/.49),side=id%2?1:-1;
    for(const leg of d.legs){leg.flex.min=30;leg.bend.min=62;}
    function guide(a,x,y,z,f){
        const p=a.p;
        p[0]+=(x-p[0])*f;p[1]+=(y-p[1])*f;p[2]+=(z-p[2])*f;
    }
    for(const [limb,sign] of [[d.left,-1],[d.right,1]]){
        const front=sign===side,step=front?12:-25;
        const foot=target[d.parts[sign<0?2:8].i];
        guide(limb.ankle,foot[12],step+(foot[13]-step)*rise,6,ease(t/.51));
        guide(limb.knee,sign*11,(front?28:6)*(1-rise), (front?33:8)+rise*(front?9:31),brace);
        guide(limb.hip,sign*7,-3,32+rise*42,ease((t-.07)/.55));
        guide(limb.shoulder,sign*11,24*(1-rise),58+rise*51,brace);
        guide(limb.wrist,sign*22,25,front?37+rise*40:5+rise*62,brace);
    }
    guide(d.head,0,31*(1-rise),71+rise*52,brace);
    constrain(d,false,8);
}

export function shockPose(rig,actor,state,i,time,slot,out,events,crowdPose){
    const j=i*8,k=16+i*32,serial=events[j],age=events[j+1],stand=events[j+5];
    const dead=state[k+4]<=0;
    let body=actor.impact;
    if(!body||body.serial!==serial){
        const old=body?.bones||actor.initial||actor.animation?.bones;
        actor.initial=null;
        const pose=new Float32Array(1024);
        const bones=rig.nodes.map((_,index)=>pose.subarray(index*16,index*16+16));
        body=actor.impact={serial,pose,bones,stamp:-1};
        // If a blast began offscreen, reconstruct the last stance. A
        // previously fallen soldier starts the new tumble from the floor.
        const alreadyDown=dead&&state[k+11]>age+.08;
        let start=old;
        if(!start){
            const initial=new Float32Array(48);
            initial.set(state.subarray(k,k+32),16);
            initial[26]=99;initial[27]=alreadyDown?10:-1;
            crowdPose(rig,{},initial,16,Math.max(0,time-age),0,pose);
            start=bones;
        }
        body.d=seed(rig,start,i,-1,0,0,true);
        tumble(body.d,state[k+3],i,events,j);
        actor.animation=null;
    }
    let d=body.d;
    if(d&&body.stamp!==age){
        body.stamp=age;
        // Damage from another actor can interrupt the rise. Give gravity
        // control from the most recent blended pose, even late in a rise.
        if(dead&&d.rest){
            d=body.d=seed(rig,body.bones,i,-1,0,0,true);
            d.step=1/shockHz;
            d.flight={x:0,y:0,until:0,landed:true};
            body.collapse=age;
            body.target=body.fighter=null;
        }
        // The simulation reports the current height and vertical speed.
        // A change of floor, landing or rebound can shorten this flight.
        const vz=events[j+7],z=state[k+2];
        const expected=180+340*events[j+4]-627*age;
        if(!d.flight.landed){
            const contact=(vz+Math.sqrt(vz*vz+1254*Math.max(0,z)))/627;
            const airborne=Math.abs(vz-expected)<2&&(z>0||vz>0);
            const until=airborne?age+contact:Math.min(age,(360+680*events[j+4])/627);
            d.flight.until=Math.round(until*shockHz);
        }
        const tick=Math.min(Math.round((age-(body.collapse||0))*shockHz),d.flight.until+shockHz*2);
        if(!d.rest)while(d.tick<tick){
            advance(d);
            if(!d.flight.landed)anchorHip(d);
        }
        if(stand&&!dead){
            body.target??=new Float32Array(1024);
            const fighter=body.fighter??={};
            crowdPose(rig,fighter,state,k,time,0,body.target);
            standUp(d,fighter.bones,stand,i);
        }
        bake(d,body.bones);
        if(stand&&!dead)recover(body.bones,body.fighter.bones,Math.max(0,(stand-.39)/.61));
        if(dead&&tick>=d.flight.until+shockHz*2){
            // Release constraints and particles once settled. Keep only
            // the matrices so a camera return is constant time.
            body.d=body.fighter=body.target=null;
        }
    }
    out.set(body.pose,slot*1024);
}
