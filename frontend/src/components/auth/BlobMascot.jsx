import { useEffect, useId, useRef, useState } from 'react';
import { CarrotArt } from './CarrotArt';
import { beginRabbitTurn, advanceRabbitTurn, rabbitPoseWeights } from './rabbitTurn';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (a, b, dt, ms) => a + (b - a) * (1 - Math.exp(-dt / ms));
const initial = { yaw: 0, x: 0, lift: 0, lean: 0, squash: 0, pet: 0, eye: 1, gx: 0, gy: 0, ear: 0, step: 0, chew: 0, food: 0, foodProgress: 0 };
const smoothstep = v => { const t = clamp(v,0,1); return t*t*(3-2*t); };
const isPrivate = mood => mood === 'private' || mood === 'peek';

function RabbitArt({ pose }) {
  const id = useId();
  const paint = name => `url(#${id}-${name})`;
  const { x, lift, lean, squash, pet, eye, gx, gy, ear, step, chew, food, foodProgress } = pose;
  // The original front drawing stays flat. Side and back are separate illustrated poses.
  const weights = rabbitPoseWeights(pose.yaw, pose.reduced);
  const side = 0;
  const front = 1;
  const cx = 180;
  // Orthographic projection of the front, profile and back silhouettes.
  const profile = Math.abs(side);
  const hx = cx + 45 * side;
  const bx = cx - 12 * side;
  const hw = 66 - 24 * profile;
  const hy = 5 * pet;
  const faceOpacity = smoothstep((front + .10) / .35);
  const faceX = hx + 27 * side;
  const faceScale = Math.max(.08, Math.abs(front));
  const earSpread = 30 * Math.abs(front) + 4 * profile;
  const earCenter = hx - 16 * side;
  const tailX = bx - 65 * side;
  const tailY = 251 - 5 * profile;
  const tailScale = .85 + .15 * Math.abs(front);
  const tailOpacity = smoothstep((.55 - front) / .75);
  const tailFront = smoothstep((.1 - front) / .40);
  const tail = opacity => <ellipse cx={tailX} cy={tailY} rx={23 * tailScale} ry={24} fill={paint('tail')} opacity={opacity} />;
  const earShape = 'M -22 8 C -30 -17 -37 -57 -29 -85 C -24 -106 -12 -118 3 -118 C 25 -118 35 -94 32 -66 C 29 -40 22 -10 15 8 Q -4 19 -22 8 Z';
  const body = `M ${hx} ${105 + hy}
    C ${hx - hw*.59} ${104 + hy} ${hx - hw} ${126 + hy} ${hx - hw} ${155 + hy}
    C ${hx - hw} ${176 + hy} ${hx - hw*.82} 185 ${bx - 59 + 6*profile} 197
    C ${bx - 80} 217 ${bx - 92 + 8*profile} 247 ${bx - 77 + 6*profile} 270
    C ${bx - 62} 294 ${bx - 27} 291 ${bx - 10} 284
    Q ${bx} ${279+5*profile} ${bx + 10} 284
    C ${bx + 32} 293 ${bx + 64} 293 ${bx + 77 - 6*profile} 269
    C ${bx + 91 - 8*profile} 244 ${bx + 76} 211 ${bx + 57 - 6*profile} 197
    C ${hx + hw*.77} 185 ${hx + hw} ${177 + hy} ${hx + hw} ${154 + hy}
    C ${hx + hw} ${125 + hy} ${hx + hw*.59} ${104 + hy} ${hx} ${105 + hy} Z`;
  const ears = [-1, 1].map(sign => {
    const back = sign * side > 0;
    const angle = sign * (12 + pet * 55 + ear * 3) - side * (36 + 5 * (1-front));
    const scale = back ? 1 - .13 * Math.abs(side) : 1;
    return { sign, back, angle, scale, x: earCenter + sign * earSpread, y: 130 + hy + (back ? 6 * Math.abs(side) : 0) };
  }).sort((a,b) => Number(b.back) - Number(a.back));
  const closed = clamp((1 - eye) * 1.25, 0, 1);
  return (
    <svg className="rabbit-art" viewBox="0 -46 360 352" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id + '-body'} x1="22%" y1="100%" x2="75%" y2="4%">
          <stop offset="0" stopColor="#ffb447" />
          <stop offset=".18" stopColor="#ff914c" />
          <stop offset=".39" stopColor="#f4b7b1" />
          <stop offset=".65" stopColor="#a9a0e4" />
          <stop offset="1" stopColor="#7396ed" />
        </linearGradient>
        <radialGradient id={id + '-blue'} cx="79%" cy="25%" r="73%">
          <stop offset="0" stopColor="#4777dd" stopOpacity=".62" />
          <stop offset=".46" stopColor="#7795ee" stopOpacity=".31" />
          <stop offset="1" stopColor="#859be9" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + '-warm'} cx="16%" cy="85%" r="71%">
          <stop offset="0" stopColor="#ff7d2f" stopOpacity=".78" />
          <stop offset=".50" stopColor="#ffc17b" stopOpacity=".34" />
          <stop offset="1" stopColor="#ffdbb1" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + '-rim'} cx="53%" cy="55%" r="66%">
          <stop offset=".55" stopColor="#fff4dc" stopOpacity="0" />
          <stop offset=".82" stopColor="#fff4dc" stopOpacity=".17" />
          <stop offset="1" stopColor="#fff8ef" stopOpacity=".78" />
        </radialGradient>
        <linearGradient id={id + '-ear'} x1="8%" y1="65%" x2="91%" y2="22%">
          <stop offset="0" stopColor="#ffe7b8" />
          <stop offset=".28" stopColor="#e8bed9" />
          <stop offset=".60" stopColor="#8299ed" />
          <stop offset="1" stopColor="#537cdb" />
        </linearGradient>
        <radialGradient id={id + '-earLight'} cx="25%" cy="15%" r="85%">
          <stop offset="0" stopColor="#edf5ff" stopOpacity=".78" />
          <stop offset=".45" stopColor="#d4ddff" stopOpacity=".13" />
          <stop offset="1" stopColor="#496bd3" stopOpacity=".16" />
        </radialGradient>
        <radialGradient id={id + '-foot'} cx="22%" cy="19%" r="87%">
          <stop offset="0" stopColor="#ffedac" />
          <stop offset=".58" stopColor="#ffc069" />
          <stop offset="1" stopColor="#fb9746" />
        </radialGradient>
        <radialGradient id={id + '-tail'} cx="33%" cy="21%" r="86%">
          <stop offset="0" stopColor="#fff0d9" />
          <stop offset=".56" stopColor="#ffc7a2" />
          <stop offset="1" stopColor="#ffab58" />
        </radialGradient>
        <radialGradient id={id + '-blush'}>
          <stop offset="0" stopColor="#f285a4" stopOpacity=".57" />
          <stop offset="1" stopColor="#f285a4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + '-iris'} cx="33%" cy="20%" r="85%">
          <stop offset="0" stopColor="#68618c" />
          <stop offset=".55" stopColor="#2d2850" />
          <stop offset="1" stopColor="#241e3b" />
        </radialGradient>
        <linearGradient id={id + '-nose'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb1a2" /><stop offset="1" stopColor="#e9778c" />
        </linearGradient>
        <radialGradient id={id + '-shadow'}>
          <stop offset="0" stopColor="#a47779" stopOpacity=".19" />
          <stop offset="1" stopColor="#a47779" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={cx+x} cy="291" rx={85 - Math.abs(lift) * .6} ry="9" fill={paint('shadow')} opacity={1 - Math.min(.6, Math.abs(lift)/40)} />
      <g transform={`translate(${cx+x} ${286+lift}) rotate(${lean}) scale(${1+squash*.45} ${1-squash}) translate(-180 -286)`}>
        <g opacity={weights.front}>
        {[-1,1].map(sign => <ellipse key={sign} cx={bx + sign * (65 - 15 * profile) + side * 8} cy={251 - Math.max(0,sign * step)*7} rx={25 - 6*profile} ry={31 - 2*profile} fill={paint('foot')} opacity={1 - .22*profile*(sign*side>0?1:0)} />)}
        {ears.map(e => <g key={e.sign} transform={`translate(${e.x} ${e.y}) rotate(${e.angle}) scale(${e.scale} ${1-pet*.06})`}>
          <path d={earShape} fill={paint('ear')} />
          <path d={earShape} fill={paint('earLight')} />
          <path d={earShape} fill={paint('rim')} opacity=".65" />
        </g>)}
        <path d={body} fill={paint('body')} />
        <path d={body} fill={paint('blue')} />
        <path d={body} fill={paint('warm')} />
        <path d={body} fill={paint('rim')} />

        <g opacity={faceOpacity} transform={`translate(${faceX} ${151+hy}) scale(${faceScale} 1)`}>
          <ellipse cx="-35" cy="16" rx="19" ry="14" fill={paint('blush')} opacity={.85+pet*.15} />
          <ellipse cx="35" cy="16" rx="19" ry="14" fill={paint('blush')} opacity={.85+pet*.15} />
          {[-24,24].map(ex => <g key={ex} opacity={ex*side<0 ? 1-smoothstep((profile-.38)/.55) : 1} transform={`translate(${ex+gx} ${gy})`}>
            <g opacity={1-closed} transform={`scale(1 ${Math.max(.08,eye)})`}>
              <ellipse rx="6.5" ry="10" fill={paint('iris')} />
              <ellipse cx="-1.9" cy="-3.9" rx="1.9" ry="2.3" fill="#fff7fc" opacity=".93" />
              <circle cx="2.6" cy="4.2" r="1" fill="#b6a8dc" opacity=".55" />
            </g>
            <path d="M -7 2 Q 0 -6 7 2" fill="none" stroke="#33264b" strokeWidth="2.4" strokeLinecap="round" opacity={closed} />
          </g>)}
          <path d="M -6 7 Q -7 3 -3.8 3 Q 0 2 3.8 3 Q 7 3 6 7 Q 4 11 0 11 Q -4 11 -6 7Z" fill={paint('nose')} />
          <ellipse cx="0" cy="17" rx={3.2+chew*2.2} ry={1.1+chew*3.4} fill="#70446a" opacity={food*chew} />
          <path d={`M 0 11 V 14 M ${-9-pet} ${15-pet} Q ${-4-pet} ${20+pet} 0 15 Q ${4+pet} ${20+pet} ${9+pet} ${15-pet}`} stroke="#4a3156" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {food > .001 && <g opacity={food} transform={`translate(${-5-chew*1.5} ${20+chew}) rotate(66) scale(.68) translate(0 ${-(24+54*(1-foodProgress))})`}><CarrotArt progress={foodProgress} /></g>}
        </g>
        </g>
        {/* Separate hand-shaped profile: a single eye, a cheek and a small rear tail. */}
        <g opacity={weights.side}>
          <ellipse cx="119" cy="248" rx="23" ry="24" fill={paint('tail')}/>
          <g transform="translate(167 126) rotate(-15) scale(.86 .94)"><path d={earShape} fill={paint('ear')}/><path d={earShape} fill={paint('earLight')}/></g>
          <g transform="translate(193 128) rotate(10)"><path d={earShape} fill={paint('ear')}/><path d={earShape} fill={paint('earLight')}/></g>
          <path d="M 178 105 C 222 102 248 126 246 155 C 245 166 255 167 258 176 Q 259 184 244 189 C 228 197 218 197 213 201 C 232 220 246 255 226 275 C 212 290 158 293 135 279 C 107 263 119 225 140 203 C 152 190 133 179 134 154 C 133 128 150 109 178 105Z" fill={paint('body')}/>
          <path d="M 178 105 C 222 102 248 126 246 155 C 245 166 255 167 258 176 Q 259 184 244 189 C 228 197 218 197 213 201 C 232 220 246 255 226 275 C 212 290 158 293 135 279 C 107 263 119 225 140 203 C 152 190 133 179 134 154 C 133 128 150 109 178 105Z" fill={paint('warm')}/>
          <ellipse cx="205" cy="164" rx="19" ry="13" fill={paint('blush')}/>
          <ellipse cx="224" cy="151" rx="6.5" ry="9" fill={paint('iris')}/><circle cx="222" cy="148" r="1.8" fill="#fff7fc"/>
          <path d="M 250 173 Q 256 170 258 175 Q 257 179 252 178Z" fill={paint('nose')}/>
          <path d="M 251 180 Q 247 186 241 183" fill="none" stroke="#4a3156" strokeWidth="1.6" strokeLinecap="round"/>
        </g>
        {/* Rear view is a stable two-dimensional illustration, not a projection. */}
        <g opacity={weights.back}>
          {[-1,1].map(sign=><g key={sign} transform={`translate(${180+sign*30} 130) rotate(${sign*12})`}><path d={earShape} fill={paint('ear')}/><path d={earShape} fill={paint('earLight')}/></g>)}
          <path d={body} fill={paint('body')}/><path d={body} fill={paint('blue')}/><path d={body} fill={paint('warm')}/><path d={body} fill={paint('rim')}/>
          <ellipse cx="180" cy="252" rx="27" ry="25" fill={paint('tail')}/>
        </g>
      </g>
    </svg>
  );
}

export function BlobMascot({ mood = 'idle', compact = false, caret = null, feeding = null }) {
  const stage = useRef(null);
  const current = useRef({ mood, caret, feeding });
  current.current = { mood, caret, feeding };
  const [pose, setPose] = useState(() => ({ ...initial, yaw: isPrivate(mood) ? Math.PI : 0 }));
  const [activity, setActivity] = useState('idle');

  useEffect(() => {
    const el = stage.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let p = { ...initial, yaw: isPrivate(current.current.mood) ? Math.PI : 0 };
    let pointer = { x: 0, y: 0, at: -Infinity, onHead: false, since: 0 };
    let raf = 0, last = performance.now(), lastPaint = 0, visible = true;
    let blinkAt = last+4200, blinkStart = -Infinity, clickAt = -Infinity;
    let mode = current.current.mood, modeAt = last, caretAt = -Infinity, oldCaret = current.current.caret;
    let phase = 0;
    let transition = null;
    let lastActivity = '';

    function move(e) {
      if (e.pointerType === 'touch') return;
      const svg = el.querySelector('svg');
      const rect = svg.getBoundingClientRect();
      const scale = Math.min(rect.width / 360, rect.height / 352);
      if (!scale) return;
      const now = performance.now();
      const px = (e.clientX - rect.left - (rect.width - 360*scale)/2) / scale;
      const py = (e.clientY - rect.top - (rect.height - 352*scale)/2) / scale - 46;
      const headX = 180 + p.x;
      const headY = 115 + p.lift;
      const onHead = !compact && ((px-headX)/76)**2 + ((py-headY)/114)**2 < 1 && py < headY + 60;
      pointer = { x: clamp((px-180)/185,-1,1), y: clamp((py-150)/145,-1,1), at: now, onHead, since: onHead && pointer.onHead ? pointer.since : now };
    }
    function leave() { pointer.onHead = false; }
    function reset() { pointer = { x:0,y:0,at:-Infinity,onHead:false,since:0 }; }
    function click(event) {
      if (event.button !== undefined && event.button !== 0) return;
      if (compact || isPrivate(current.current.mood) || transition) return;
      clickAt = performance.now();
      pointer.onHead = false;
    }

    function draw(now) {
      raf = requestAnimationFrame(draw);
      if (!visible || document.hidden) { last=now; return; }
      if (now-lastPaint < 1000/60 - 1) return;
      const dt = Math.max(0, Math.min(48, now-last));
      last=lastPaint=now;
      const reduced = motion.matches;
      p.reduced = reduced;
      const { mood: nextMode, caret: cursor, feeding: meal } = current.current;
      const privacy = isPrivate(nextMode);
      if (nextMode !== mode) {
        if (privacy !== isPrivate(mode)) {
          if (privacy) {
            clickAt = -Infinity;
          }
          const to = privacy ? Math.PI : 0;
          // A finite timeline makes the rotation visible from beginning to end.
          // Interruptions continue from the actual current angle.
          transition = beginRabbitTurn(p.yaw, to);
          pointer.onHead = false;
        }
        mode=nextMode; modeAt=now;
      }
      if (cursor !== oldCaret) { oldCaret=cursor; caretAt=now; }
      const turning = privacy || transition !== null;
      const mealAge = meal ? now-meal.startedAt : 0;
      const eating = !turning && !compact && Boolean(meal) && mealAge < 3000;
      const jumpAge = now-clickAt;
      const jumping = !turning && !eating && !reduced && jumpAge>=0 && jumpAge<900;
      const petting = !turning && !eating && !jumping && pointer.onHead && now-pointer.since>260;
      const reading = !turning && !petting && mode==='reading' && caretAt>pointer.at && now-caretAt<1800;
      const following = !turning && !eating && !jumping && !petting && !reading && now-pointer.at<3800 && mode!=='loading';
      const targetX = 0;
      const distance = targetX-p.x;
      const moving = !turning && !jumping && !petting && !reduced && Math.abs(distance)>3;
      if (moving) phase+=dt/840*Math.PI*2;
      else phase=0;
      const hop = moving ? Math.max(0,Math.sin(phase))*7 : 0;
      const age=now-modeAt;
      const celebrate = !turning && mode==='success' && age<1400 ? Math.abs(Math.sin(age/1400*Math.PI*2))*12 : 0;
      const jumpProgress=jumping?clamp((jumpAge-100)/670,0,1):0;
      const surprise=jumping?Math.pow(Math.sin(Math.PI*jumpProgress),1.15)*34:0;
      const jumpSquash=jumping?(jumpAge<100?Math.sin(Math.PI*jumpAge/200)*.075:jumpAge>770?Math.sin(Math.PI*(jumpAge-770)/130)*.055:-Math.sin(Math.PI*jumpProgress)*.035):0;
      const k=(a,b,ms)=>reduced ? b : ease(a,b,dt,ms);
      let turningStep = 0, turnLift = 0, turnLean = 0;
      if (transition) {
        const frame = advanceRabbitTurn(transition, dt, reduced);
        transition = frame.turn;
        const progress = frame.progress;
        p.yaw = frame.yaw;
        // Small alternating foot movements and a gentle weight shift accompany the turn.
        turningStep = Math.sin(progress*Math.PI*4)*Math.sin(progress*Math.PI);
        turnLift = -Math.sin(Math.PI*progress)*10;
        turnLean = Math.sign(transition.to-transition.from)*Math.sin(Math.PI*progress)*2;
        if (progress>=1) transition=null;
      } else {
        p.yaw = privacy ? Math.PI : 0;
      }
      p.step=k(p.step,reduced?0:turning?turningStep:moving?Math.sin(phase)*.75:0,85);
      p.x=k(p.x,targetX,turning?250:320);
      p.lift=k(p.lift,reduced?0:turning?turnLift:-hop-celebrate-surprise,jumping?35:115);
      p.pet=k(p.pet,petting?1:0,380);
      p.food=k(p.food,eating?1:0,90);
      p.foodProgress=eating?clamp(mealAge/3000,0,1):p.food>.01?p.foodProgress:0;
      p.chew=k(p.chew,eating&&!reduced?(.5-.5*Math.cos(mealAge/370*Math.PI*2)):0,45);
      p.lean=k(p.lean,reduced?0:turning?turnLean:moving?clamp(distance*.085,-5,5):petting?pointer.x*1.2:0,230);
      p.squash=k(p.squash,p.pet*.06+jumpSquash+(reduced?0:moving?Math.cos(phase)*.015:Math.sin(now/1050)*.006),170);
      p.ear=k(p.ear,reduced||turning?0:moving?Math.sin(phase)*.8:Math.sin(now/1300)*.12,200);
      if(now>=blinkAt){blinkStart=now;blinkAt=now+3500+Math.random()*3200;}
      const blinkAge=(now-blinkStart)/300;
      const blink= !reduced&&blinkAge>=0&&blinkAge<=1 ? 1-.95*Math.sin(blinkAge*Math.PI):1;
      p.eye=k(p.eye,petting?.04:blink,petting?140:75);
      p.gx=k(p.gx,turning?0:reading?((cursor??.5)-.5)*7:following?pointer.x*3.5:0,150);
      p.gy=k(p.gy,turning?0:reading?3:following?pointer.y*2.4:0,150);
      const nextActivity=privacy?(transition?'turning':'away'):transition?'returning':eating?'eating':jumping?'jumping':petting?'petting':moving?'running':mode;
      if(nextActivity!==lastActivity){lastActivity=nextActivity;setActivity(nextActivity);}
      setPose({...p});
    }

    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;}):null;
    observer?.observe(el);
    window.addEventListener('pointermove',move,{passive:true,capture:true});
    window.addEventListener('blur',reset);
    el.addEventListener('pointerleave',leave);
    el.addEventListener('pointerdown',click);
    raf=requestAnimationFrame(draw);
    return()=>{
      cancelAnimationFrame(raf);observer?.disconnect();
      window.removeEventListener('pointermove',move,true);
      window.removeEventListener('blur',reset);
      el.removeEventListener('pointerleave',leave);
      el.removeEventListener('pointerdown',click);
    };
  },[compact]);

  return <div ref={stage} className="chronos-mascot rabbit-stage" data-pose={activity} data-yaw={pose.yaw.toFixed(3)} data-compact={compact?'true':undefined} aria-hidden="true">
    <RabbitArt pose={pose}/>
  </div>;
}
