import type { Metadata } from "next";
import NotFoundPage from "./not-found-page";
import { SiteShell, viewport } from "./site-shell";
import { getContent } from "@/lib/content";

export const metadata: Metadata = {
  title: `${getContent("he").notFound.title} | ${getContent("en").notFound.title}`,
};
export { viewport };

export default function GlobalNotFound() {
  return (
    <SiteShell locale="he">
      <NotFoundPage locales={["he", "en"]} />
    </SiteShell>
  );
}
