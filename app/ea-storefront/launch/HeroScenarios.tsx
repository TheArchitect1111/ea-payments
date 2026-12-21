'use client';
import {useEffect,useState} from 'react';
const slides=[
 {image:'home/build-hero.jpg',secondary:'home/portal-business.png',title:'Make a great first impression',alt:'A team planning a digital experience',secondaryAlt:'EA business portal design sample'},
 {image:'home/scene-coach.jpg',secondary:'home/portal-coach.png',title:'Keep your community connected',alt:'Coach meeting a parent on the sideline',secondaryAlt:'EA coaching portal design sample'},
 {image:'home/scene-school.jpg',secondary:'home/portal-school.png',title:'Keep families informed',alt:'Parent and child outside a school',secondaryAlt:'EA school portal design sample'},
 {image:'home/scene-pastor.jpg',secondary:'home/portal-pastor.png',title:'Bring people together',alt:'Pastor welcoming a family',secondaryAlt:'EA community portal design sample'},
 {image:'home/scene-creator.jpg',secondary:'home/portal-creator.png',title:'Make your ideas visible',alt:'Creator meeting an audience member',secondaryAlt:'EA creator portal design sample'},
 {image:'home/he-hero-live.jpg',secondary:'home/portal-pulse.png',title:'Make time for what matters',alt:'Business owner enjoying a quiet morning',secondaryAlt:'EA Pulse portal design sample'}
];
export default function HeroScenarios(){
 const [index,setIndex]=useState(0),[playing,setPlaying]=useState(false),[reduced,setReduced]=useState(false),[hover,setHover]=useState(false),[focused,setFocused]=useState(false);
 useEffect(()=>{const m=window.matchMedia('(prefers-reduced-motion: reduce)');const sync=()=>{setReduced(m.matches);setPlaying(!m.matches);};sync();m.addEventListener('change',sync);return()=>m.removeEventListener('change',sync);},[]);
 useEffect(()=>{if(!playing||reduced||hover||focused)return;const id=window.setInterval(()=>setIndex(i=>(i+1)%slides.length),6500);return()=>window.clearInterval(id);},[playing,reduced,hover,focused]);
 const slide=slides[index];
 const choose=(i:number)=>{setPlaying(false);setIndex((i+slides.length)%slides.length);};
 return <figure className="ea-hero-art ea-hero-scenarios" aria-label="Illustrative customer scenarios" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
  <div className="ea-slide-frame ea-visual-story"><img className="ea-hero-person" key={slide.image} src={'/'+slide.image} width={640} height={400} alt={slide.alt} fetchPriority="high"/><div className="ea-hero-product"><img key={slide.secondary} src={'/'+slide.secondary} width={360} height={260} alt={slide.secondaryAlt}/><small>EA design sample</small></div></div><div className="ea-slide-caption"><strong>{slide.title}</strong></div>
  <div className="ea-slide-controls"><button type="button" aria-label="Previous scenario" onClick={()=>choose(index-1)}>‹</button><div className="ea-slide-dots" aria-label="Select scenario">{slides.map((s,i)=><button key={s.image} type="button" aria-label={s.title} aria-pressed={index===i} onClick={()=>choose(i)}><span/></button>)}</div><button type="button" aria-label="Next scenario" onClick={()=>choose(index+1)}>›</button>{!reduced&&<button type="button" className="ea-slide-pause" onClick={()=>setPlaying(p=>!p)}>{playing?'Pause':'Play'}</button>}</div>
 </figure>;
}
