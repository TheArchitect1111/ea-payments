// EA Academy design proof. No approved photography or production release implied.
export function academyProofSpec() {
 const navy=[0.055,0.105,0.19],ivory=[0.97,0.957,0.929],ink=[0.09,0.13,0.19],gold=[0.69,0.55,0.31],wine=[0.36,0.105,0.18],muted=[0.33,0.37,0.42],pale=[0.88,0.87,0.83],white=[1,1,1];
 const t=(x,y,text,size=12,font='regular',color=ink,lineHeight=size*1.3)=>({kind:'text',x,y,text,size,font,color,lineHeight});
 const r=(x,y,width,height,color)=>({kind:'rect',x,y,width,height,color});
 const p=(elements)=>({width:612,height:792,elements});
 const foot=(n,dark=false)=>[r(44,744,524,1,dark?gold:pale),t(44,757,'EA ACADEMY  /  2027 PROSPECTUS',9,'bold',dark?ivory:muted),t(534,757,n,10,'bold',dark?ivory:muted)];
 const cover=p([
  r(0,0,612,792,navy),r(44,45,44,3,gold),t(44,64,'EFFICIENCY ARCHITECTS',12,'bold',ivory),t(44,92,'EA Academy',34,'serif',ivory),t(44,146,'2027  /  PROFESSIONAL EDUCATION',12,'bold',ivory),
  r(44,186,524,1,gold),t(44,214,'Education',50,'serif',ivory),t(44,270,'that',50,'serif',ivory),t(44,326,'transforms.',46,'serif',ivory),
  t(44,409,'Practical learning for a more',16,'regular',ivory),t(44,431,'capable workforce.',16,'regular',ivory),
  r(44,490,524,150,[0.08,0.16,0.25]),r(44,490,8,150,gold),
  t(64,511,'01   Artificial intelligence & automation',12,'bold',ivory),t(64,543,'02   Leadership & performance',13,'bold',ivory),t(64,575,'03   Business & entrepreneurship',13,'bold',ivory),t(64,607,'04   Financial education',13,'bold',ivory),
  t(44,681,'PROFESSIONAL EDUCATION & TRAINING',12,'bold',ivory),t(44,702,'Institutional program prospectus',12,'regular',ivory),...foot('01',true)
 ]);
 const intro=p([
  r(0,0,612,792,ivory),t(44,42,'WHY PARTNER WITH EA ACADEMY?',11,'bold',wine),r(44,66,524,1,gold),
  t(44,93,'Turn knowledge',34,'serif',navy),t(44,132,'into capability.',33,'serif',navy),
  t(44,195,'Organizations need more than information.',12,'bold',ink),t(44,218,'They need people who can apply what they learn.',11,'regular',ink),
  t(44,251,'EA Academy brings together professional',12,'regular',ink),t(44,269,'education, guided practice and practical',12,'regular',ink),t(44,287,'takeaways for real workplace challenges.',12,'regular',ink),
  r(44,329,524,152,[0.89,0.89,0.86]),r(44,329,5,152,gold),t(64,350,'LEARNING IN ACTION',10,'bold',muted),
  t(64,381,'Authentic training photography',16,'serif',navy),t(64,406,'reserved for approved asset.',13,'regular',muted),t(64,437,'Photography placement only. Design proof.',10,'regular',muted),
  r(44,513,524,1,gold),t(44,530,'01  Practical application',14,'bold',navy),t(44,551,'Guided exercises and usable takeaways.',11,'regular',ink),
  t(44,587,'02  Flexible delivery',14,'bold',navy),t(44,608,'Live virtual, in-person or hybrid.',11,'regular',ink),
  t(306,530,'03  Relevant instruction',12,'bold',navy),t(306,551,'Workplace-focused content.',10,'regular',ink),
  t(306,587,'04  Customized learning',12,'bold',navy),t(306,608,'Aligned to your audience.',10,'regular',ink),
  r(44,651,524,1,pale),t(44,671,'Programs are tailored to objectives, audience',11,'regular',muted),t(44,688,'and available training time.',11,'regular',muted),...foot('02')
 ]);
 const ai=p([
  r(0,0,612,792,ivory),r(0,0,612,214,wine),t(44,42,'ARTIFICIAL INTELLIGENCE & AUTOMATION',11,'bold',ivory),r(44,66,524,1,gold),t(44,94,'Put intelligence',32,'serif',ivory),t(44,132,'to work.',32,'serif',ivory),t(44,181,'Practical, responsible AI adoption.',13,'regular',ivory),
  t(44,238,'FEATURED PROGRAM',10,'bold',wine),t(44,257,'Putting AI to Work',25,'serif',navy),t(44,296,'Practice useful AI tasks, prompting and',12,'regular',ink),t(44,314,'responsible evaluation of outputs.',12,'regular',ink),t(44,342,'Business owners, managers & employees',11,'bold',navy),t(44,360,'2 hours or half-day',11,'regular',muted),
  r(44,388,524,1,gold),t(44,402,'ADDITIONAL PROPOSED PROGRAMS',10,'bold',wine),
  ...[
   ['Building Your AI Workforce','Map a supervised workflow.','Business owners & managers  /  90 min or half-day'],
   ['Responsible AI in the Workplace','Recognize privacy, accuracy and oversight.','Employees & team leaders  /  90 minutes'],
   ['AI for Business Process Improvement','Identify repetitive tasks and potential benefits.','Operations teams & managers  /  Half-day'],
   ['AI for Leaders and Managers','Prioritize opportunities and evaluation criteria.','Managers & executives  /  2 hours']
  ].flatMap(([name,description,meta],i)=>{const y=425+i*72;return [t(44,y,name,13,'bold',navy),t(44,y+19,description,11,'regular',ink),t(44,y+36,meta,9,'regular',muted),r(44,y+58,524,1,pale)];}),
  t(44,718,'Proposed durations; scope confirmed before booking.',10,'regular',muted),...foot('03')
 ]);
 return {title:'EA Academy 2027 - Design Approval Proof',pages:[cover,intro,ai]};
}
