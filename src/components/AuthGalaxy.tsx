"use client";
import { useEffect, useRef } from "react";
export function AuthGalaxy(){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const canvas=ref.current,ctx=canvas?.getContext("2d");if(!canvas||!ctx)return;
  const colors=["236,232,255","226,86,255","150,100,255","60,185,255"];
  let w=0,h=0,dpr=1,raf=0,alive=true,visible=!document.hidden,speed=1,mx=0,my=0,tx=0,ty=0;const target=1,warp=0;const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let groups:{r0:number;r:number;a:number;z:number;s:number}[][]=[[],[],[],[]];
  const resize=()=>{dpr=Math.min(devicePixelRatio||1,2);w=innerWidth;h=innerHeight;canvas.width=w*dpr;canvas.height=h*dpr};
  const build=()=>{groups=[[],[],[],[]];const n=w<700?1100:2400;for(let i=0;i<n;i++){const r0=Math.pow(Math.random(),1.7)*.52+.01,a=(i%3)*2.094+r0*9+(Math.random()-.5)*(1.1-r0*1.3),c=r0<.09?0:r0<.2?1:r0<.34?2:3;groups[c].push({r0,r:r0,a,z:(Math.random()-.5)*.06*(1-r0),s:Math.random()*1.5+.6})}};
  const draw=()=>{if(!alive||!visible)return;speed+=(target-speed)*.04;mx+=(tx-mx)*.05;my+=(ty-my)*.05;ctx.globalCompositeOperation="source-over";ctx.fillStyle="rgba(3,4,26,"+(warp?.1:.22)+")";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.globalCompositeOperation="lighter";const cx=canvas.width/2+mx*30*dpr,cy=canvas.height*.47+my*22*dpr,sc=Math.max(canvas.width,canvas.height)*.95,tilt=.4+my*.1,roll=-.42+mx*.1,cr=Math.cos(roll),sr=Math.sin(roll);for(let k=0;k<4;k++){ctx.fillStyle="rgb("+colors[k]+")";for(const p of groups[k]){p.a+=.0011*speed/(Math.sqrt(p.r0)+.18);p.r+=warp?(p.r*.055+.003)*warp:(p.r0-p.r)*.03;const s=Math.sin(p.a),x=Math.cos(p.a)*p.r*sc,y=s*p.r*sc*tilt-p.z*sc,X=cx+x*cr-y*sr,Y=cy+x*sr+y*cr;if(X<-20||X>canvas.width+20||Y<-20||Y>canvas.height+20)continue;ctx.globalAlpha=Math.min(1,(.3+.5*(s*.5+.5))*(warp?1.4:1));const z=p.s*dpr*(.7+(s*.5+.5)*.7);ctx.fillRect(X,Y,z,z)}}ctx.globalAlpha=1;if(!reduced)raf=requestAnimationFrame(draw)};
  const start=()=>{if(alive&&visible&&!raf)raf=requestAnimationFrame(draw)},stop=()=>{if(raf){cancelAnimationFrame(raf);raf=0}},vis=()=>{visible=!document.hidden;if(visible)start();else stop()},pointer=(e:PointerEvent)=>{tx=e.clientX/innerWidth-.5;ty=e.clientY/innerHeight-.5};
  const onResize=()=>{resize();build();stop();start()};resize();build();start();addEventListener("resize",onResize);addEventListener("pointermove",pointer,{passive:true});document.addEventListener("visibilitychange",vis);
  return()=>{alive=false;stop();removeEventListener("resize",onResize);removeEventListener("pointermove",pointer);document.removeEventListener("visibilitychange",vis)};
 },[]);
 return <><canvas ref={ref} className="tg-galaxy" aria-hidden="true"/><div className="tg-scrim" aria-hidden="true"/></>;
}
