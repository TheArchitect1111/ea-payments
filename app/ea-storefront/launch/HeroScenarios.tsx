'use client';
import {useEffect,useState} from 'react';
const slides=[
 {image:'business-launch-kit',title:'Bring your business to life',alt:'Illustrative shop owner with branded materials'},
 {image:'career-kit',title:'Make your next move count',alt:'Illustrative professional planning her career'},
 {image:'qr',title:'Turn a moment into a connection',alt:'Illustrative business professionals connecting'},
 {image:'automation',title:'Make room for what matters',alt:'Illustrative café owner managing work on a tablet'},
 {image:'celebration-kit',title:'Celebrate the moments that matter',alt:'Illustrative family celebrating a milestone'}
];
export default function HeroScenarios(){
 const [index,setIndex]=useState(0),[playing,setPlaying]=useState(false),[reduced,setReduced]=useState(false),[hover,setHover]=useState(false),[focused,setFocused]=useState(false);
 useEffect(()=>{const m=window.matchMedia('(prefers-reduced-motion: reduce)');const sync=()=>{setReduced(m.matches);setPlaying(!m.matches);};sync();m.addEventListener('change',sync);return()=>m.removeEventListener('change',sync);},[]);
 useEffect(()=>{if(!playing||reduced||hover||focused)return;const id=window.setInterval(()=>setIndex(i=>(i+1)%slides.length),6500);return()=>window.clearInterval(id);},[playing,reduced,hover,focused]);
 const slide=slides[index];
 const choose=(i:number)=>{setPlaying(false);setIndex((i+slides.length)%slides.length);};
 return <figure className="ea-hero-art ea-hero-scenarios" aria-label="Illustrative customer scenarios" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
  <div className="ea-slide-frame"><img key={slide.image} src={'/ea-outcomes/'+slide.image+'.jpg'} width={640} height={400} alt={slide.alt} fetchPriority="high"/><div className="ea-slide-caption"><strong>{slide.title}</strong><span>Imagine the possibilities.</span></div></div>
  <div className="ea-slide-controls"><button type="button" aria-label="Previous scenario" onClick={()=>choose(index-1)}>‹</button><div className="ea-slide-dots" aria-label="Select scenario">{slides.map((s,i)=><button key={s.image} type="button" aria-label={s.title} aria-pressed={index===i} onClick={()=>choose(i)}><span/></button>)}</div><button type="button" aria-label="Next scenario" onClick={()=>choose(index+1)}>›</button>{!reduced&&<button type="button" className="ea-slide-pause" onClick={()=>setPlaying(p=>!p)}>{playing?'Pause':'Play'}</button>}</div>
 </figure>;
}
