import Link from "next/link";
import { notFound } from "next/navigation";
import { isTb3ProductPurchaseReady, tb3MerchCatalog } from "@/lib/tb3/merch-catalog";
import { getPayPalRuntime } from "@/lib/tb3/paypal-runtime";
import PayPalCheckout from "./PayPalCheckout";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ product?: string | string[] }> }) {
  const runtime = getPayPalRuntime();
  if (!runtime || runtime.sandboxTestItem) notFound();
  const { product } = await searchParams;
  if (product !== undefined && (typeof product !== "string" || !tb3MerchCatalog.some(
    (item) => item.id === product && isTb3ProductPurchaseReady(item),
  ))) notFound();
  return (
    <main style={{ maxWidth: 760, margin: "40px auto", padding: 20 }}>
      <h1>TB3 merchandise checkout</h1>
      <Link href="/tarris#merch">Back to merchandise</Link>
      {runtime.config.mode === "sandbox" ? (
        <p>
          Sandbox testing only. Shipping and fulfillment are simulated. No real
          Printful order will be created.
        </p>
      ) : null}
      <PayPalCheckout key={product} selectedProductId={product} />
    </main>
  );
}
