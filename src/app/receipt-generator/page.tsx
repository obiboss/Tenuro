import type { Metadata } from "next";
import { ReceiptGeneratorLanding } from "@/components/public-tools/receipt-generator-landing";

const title = "House Rent Receipt in Nigeria: Free PDF Generator | BOPA";
const description =
  "Create a Nigerian house rent receipt, add payment details and rent dates, sign it, and download your first PDF free. No sign-up required.";
const image = {
  url: "https://boldverseproperty.com/images/receipt-generator-og.png",
  width: 1200,
  height: 630,
  alt: "Free House Rent Receipt Generator | Nigeria — BOPA fictional sample receipt",
};
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "https://boldverseproperty.com/receipt-generator" },
  openGraph: {
    title,
    description,
    url: "https://boldverseproperty.com/receipt-generator",
    type: "website",
    images: [image],
  },
  twitter: { card: "summary_large_image", title, description, images: [image] },
};

export default function ReceiptGeneratorPage() {
  return <ReceiptGeneratorLanding />;
}
