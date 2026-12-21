'use client';
import {useEffect,useState} from 'react';
const slides=[
 {image:'home/build-hero.jpg',title:'Bring your business to life',alt:'A team planning a digital experience'},
 {image:'home/scene-creator.jpg',title:'Make your next move count',alt:'A creator connecting with an audience member'},
 {image:'home/scene-business.jpg',title:'Turn a moment into a connection',alt:'A business owner after a meeting'},
 {image:'home/he-business-dinner.jpg',title:'Make room for what matters',alt:'A business owner enjoying time outside work'},
 {image:'client-experience/journey-continues.png',title:'Celebrate the moments that matter',alt:'Illustrative EA customer journey'}
];
export default function HeroScenarios(){
 const [index,setIndex]=useState(0),[playing,setPlaying]=useState(false),[reduced,setReduced]=useState(false),[hover,setHover]=useState(false),[focused,setFocused]=useState(false);
 useEffect(()=>{const m=window.matchMedia('(prefers-reduced-motion: reduce)');const sync=()=>{setReduced(m.matches);setPlaying(!m.matches);};sync();m.addEventListener('change',sync);return()=>m.removeEventListener('change',sync);},[]);
 useEffect(()=>{if(!playing||reduced||hover||focused)return;const id=window.setInterval(()=>setIndex(i=>(i+1)%slides.length),6500);return()=>window.clearInterval(id);},[playing,reduced,hover,focused]);
 const slide=slides[index];
 const choose=(i:number)=>{setPlaying(false);setIndex((i+slides.length)%slides.length);};
 return <figure className="ea-hero-art ea-hero-scenarios" aria-label="Illustrative customer scenarios" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
  <div className="ea-slide-frame"><img key={slide.image} src={'/'+slide.image} width={640} height={400} alt={slide.alt} fetchPriority="high"/><div className="ea-slide-caption"><strong>{slide.title}</strong><span>Imagine the possibilities.</span></div></div>
  <div className="ea-slide-controls"><button type="button" aria-label="Previous scenario" onClick={()=>choose(index-1)}>‹</button><div className="ea-slide-dots" aria-label="Select scenario">{slides.map((s,i)=><button key={s.image} type="button" aria-label={s.title} aria-pressed={index===i} onClick={()=>choose(i)}><span/></button>)}</div><button type="button" aria-label="Next scenario" onClick={()=>choose(index+1)}>›</button>{!reduced&&<button type="button" className="ea-slide-pause" onClick={()=>setPlaying(p=>!p)}>{playing?'Pause':'Play'}</button>}</div>
 </figure>;
}
