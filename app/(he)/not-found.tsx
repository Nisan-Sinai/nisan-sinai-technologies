import type { Metadata } from "next";
import NotFoundPage from "../not-found-page";
import { getContent } from "@/lib/content";

export const metadata: Metadata = {
  title: getContent("he").notFound.title,
  robots: { index: false },
};

export default function NotFound() {
  return <NotFoundPage locales={["he"]} />;
}
