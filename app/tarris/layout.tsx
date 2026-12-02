import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "TB3 Official | Tarris Bouie | Alabama Basketball - WEAR THE VISION",
  description: "Explore the 14-product official TB3 merchandise collection. The first Printful-fulfilled release is coming soon; online checkout is not open. Different On Purpose.",
  keywords: ["TB3", "Tarris Bouie", "Alabama Basketball", "NIL", "Official Merch", "WEAR THE VISION"],
  openGraph: {
    title: "TB3 Official - WEAR THE VISION",
    description: "TB3 merchandise: 14 official products. Printful fulfillment is being prepared. Coming soon; checkout remains closed.",
    url: "https://tb3.online",
    siteName: "TB3 Official",
    images: [
      {
        url: "/tb3/merch/collage-sig-black.jpg",
        width: 1200,
        height: 630,
        alt: "TB3 Signature Collage Tee",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TB3 Official - WEAR THE VISION",
    description: "TB3 official merchandise: 14 products coming soon",
    images: ["/tb3/merch/collage-sig-black.jpg"],
  },
};

export default function TarrisLayout({ children }: { children: React.ReactNode }) {
  return children;
}
