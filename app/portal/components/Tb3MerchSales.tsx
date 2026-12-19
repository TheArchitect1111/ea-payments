export default function Tb3MerchSales(
  { report = false }: { report?: boolean }
) {
  return (
    <section className="ep-panel" aria-label="TB3 merchandise sales">
      <div className="ep-panel-head">
        <h2 className="ep-panel-title">
          {report ? 'Merchandise reporting' : 'Merchandise sales'}
        </h2>
      </div>
      <p>Fulfillment provider: Printful.</p>
      <p>Sales reporting is pending verified payment integration.</p>
    </section>
  );
}
