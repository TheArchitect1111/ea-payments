import { sampleDestination,type InquiryOffering } from '@/lib/ea-storefront/customer-journey';
export default function SolutionProof({offering,qrPng}:{offering:InquiryOffering;qrPng:string}){
 if(offering==='qr')return <figure className="ea-proof ea-qr-proof" id="qr-demo" tabIndex={-1}>
  <div className="ea-qr-symbol"><img src={qrPng} alt="Working sample QR code for the current Efficiency Architects homepage" width={192} height={192}/></div>
  <figcaption><span className="ea-eyebrow">Working demonstration</span><h4>Try a real scan.</h4><p>Point your phone camera at this example to open EA’s current homepage. On your phone, use the link instead.</p><a href={sampleDestination} className="ea-text-link">Open the sample destination</a><p className="ea-muted">Fixed demonstration only; your own destination and artwork would be agreed with you.</p></figcaption>
 </figure>;
 return <figure className="ea-proof ea-web-proof" id="websites-demo" tabIndex={-1}>
  <div className="ea-mini-site" aria-label="Interactive fictional neighborhood café website demonstration">
    <div className="ea-mini-nav"><strong>Juniper &amp; Co.</strong><span>Website concept</span></div>
    <div className="ea-mini-hero"><span>FICTIONAL CAFÉ</span><strong>A little time for yourself.</strong><p>See what a simple, friendly customer journey can look like.</p></div>
    <details><summary>Explore the menu</summary><p>Sample menu: espresso, tea, seasonal pastries. Concept content, not a real business.</p></details>
    <details><summary>Find opening information</summary><p>A real site could present current hours, directions and an accessible contact route in one place.</p></details>
  </div>
  <figcaption><span className="ea-eyebrow">Interactive design concept</span><h4>Make information easy to find.</h4><p>Try the two controls. This responsive sample demonstrates clear navigation and useful information without pretending to be a client project.</p><p className="ea-muted">Illustrative concept. No order, reservation or actual café.</p></figcaption>
 </figure>;
}
