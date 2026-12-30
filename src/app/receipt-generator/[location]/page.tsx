import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReceiptGeneratorLanding } from "@/components/public-tools/receipt-generator-landing";
import {
  getReceiptGeneratorLocation,
  receiptGeneratorLocations,
} from "@/lib/receipt-generator-locations";

type LocationPageProps = {
  params: Promise<{
    location: string;
  }>;
};

export function generateStaticParams() {
  return receiptGeneratorLocations.map((location) => ({
    location: location.slug,
  }));
}

export async function generateMetadata({
  params,
}: LocationPageProps): Promise<Metadata> {
  const { location } = await params;
  const page = getReceiptGeneratorLocation(location);

  if (!page) {
    return {
      title: "Receipt Generator | BOPA",
    };
  }

  return {
    title: page.title,

    description: page.description,

    keywords: [
      page.seoKeyword,
      `rent receipt ${page.label}`,
      `landlord receipt ${page.label}`,
      `rent receipt generator ${page.state}`,
      "rent receipt Nigeria",
    ],

    alternates: {
      canonical: `https://boldverseproperty.com/receipt-generator/${page.slug}`,
    },

    openGraph: {
      title: `${page.title} | BOPA`,
      description: page.description,
      url: `https://boldverseproperty.com/receipt-generator/${page.slug}`,
      type: "website",
    },

    twitter: {
      card: "summary_large_image",
      title: `${page.title} | BOPA`,
      description: page.description,
    },
  };
}

export default async function LocalReceiptGeneratorPage({
  params,
}: LocationPageProps) {
  const { location } = await params;
  const page = getReceiptGeneratorLocation(location);

  if (!page) {
    notFound();
  }

  return <ReceiptGeneratorLanding location={page} />;
}
