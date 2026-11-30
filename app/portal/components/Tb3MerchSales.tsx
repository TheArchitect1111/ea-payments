'use client';
/**
 * TB3 merchant reporting remains private and fail-closed until the PayPal Live
 * ledger is connected and verified. Never advertise Bonfire as a TB3 provider.
 * This component is only rendered for the Tarris portal.
 */
export default function Tb3MerchSales({report=false}:{report?:boolean}) {
  return (
    <section className="ep-panel" aria-label="TB3 merchandise sales">
      <div className="ep-panel-head">
        <h2 className="ep-panel-title">TB3 merchandise sales</h2>
      </div>
      <p className="ep-placeholder-text">
        PayPal Live order reporting will appear here after the TB3 merchant connection,
        protected ledger, and authorization checks are certified.
      </p>
      <p className="ep-placeholder-text">
        TB3 merchandise is fulfilled exclusively through Printful.
        Online checkout and live order reporting are not open yet.
      </p>
      {report ? <p className="ep-placeholder-text">
        Reports will become available after verified orders are recorded.
      </p> : null}
    </section>
  );
}
