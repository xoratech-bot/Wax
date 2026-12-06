import type { Metadata } from "next";
import DesignPreview from "./DesignPreview";

// A working preview with sample data: kept out of search results and out of the site navigation.
export const metadata: Metadata = {
  title: "Design preview — Wax",
  robots: { index: false, follow: false },
};

export default function DesignPage() {
  return <DesignPreview />;
}