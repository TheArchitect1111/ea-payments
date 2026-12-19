import { getStorefrontProduct } from '@/lib/ea-storefront/catalog';
import { marketingEnabled } from '@/lib/ea-storefront/marketing';
import Link from 'next/link';
import ContactForm from './ContactForm';
import './premium-contact.css';

export const metadata = {
  title: 'Contact — Efficiency Architects',
  description: 'Contact Efficiency Architects for a discovery conversation, assessment support, or partnership inquiry.',
};

export default async function ContactPage({searchParams}:{searchParams:Promise<{offering?:string}>}) {
  const slug = (await searchParams).offering;
  const product = typeof slug === 'string' && await marketingEnabled() ? getStorefrontProduct(slug) : null;
  return (
    <main className="ea-contact-premium">
      <header className="pl-nav pl-nav-light">
        <Link href="/" className="pl-brand" aria-label="Efficiency Architects home">
          <img src="/ea-logo.png" width={54} height={54} alt="" style={{borderRadius:0}} />
          <span>Efficiency Architects</span>
        </Link>
        <Link href="/assessment" className="pl-nav-link">
          Assessment
        </Link>
      </header>
      <section className="pl-contact-shell">
        <p className="pl-kicker" style={{color:'#24518c'}}>Contact Us</p>
        <h1>Start with a conversation.</h1>
        <p className="pl-contact-lead">
          {product ? <>Tell us your goals for <strong>{product.title}</strong>. Leave out sensitive information and private files. <Link style={{textDecoration:'underline'}} href={'/ea-storefront/product/'+product.slug}>Back to details</Link></> : 'Tell us what you want to accomplish and how we can help.'}
        </p>
        <div className="pl-contact-grid">
          <ContactForm key={product?.slug} offering={product?.title} />
          <aside className="pl-contact-aside">
            <h2>Other ways to connect</h2>
            <ul>
              <li>
                <strong>Discovery call</strong>
                <span>Share your context in the form and we will schedule time together.</span>
              </li>
              <li>
                <strong>Operational MRI&trade;</strong>
                <Link href="/assessment">Begin the assessment →</Link>
              </li>
              <li>
                <strong>Client stories</strong>
                <Link href="/story/selena">See a transformation story →</Link>
              </li>
            </ul>
          </aside>
        </div>
      </section>
    </main>
  );
}
