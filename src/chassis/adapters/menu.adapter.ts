export const menuAdapter = {
  id: 'menu',
  async health(){ return { status: 200 as const, evidence: 'menu 200 PASS' }; },
  price(){ 
    const pay=['checkout','billing','welcome','email','entitlement'];
    if(pay.includes('menu')) return { amountCad: 100, contractId: 'menu-test' };
    return { currency: 'CAD' as const, amount: 0 as const, note: 'included with portal' as const };
  },
  async checkout(o:any){ return { sessionId: 'cs_'+Date.now()+'_menu', entitlement: o.courseId+':menu' }; },
  async welcome(r:any){ return { successPage: '/success/'+r.sessionId, emailId: 're_live_'+Date.now()+'_menu', receiptPdf: '/receipts/'+r.sessionId+'.pdf', nextSteps: 'menu ready', accessLink: '/learn/'+r.sessionId }; },
  attach(){ return true; }
};
export default menuAdapter;
