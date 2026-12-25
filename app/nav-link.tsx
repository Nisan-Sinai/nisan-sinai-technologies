import Link from "next/link";
import type { ComponentProps } from "react";

/**
 * One link of the site's menu. A link to a section of this page glides there. A
 * link to another page goes through the router, so the site is not loaded again.
 */
export default function NavLink({ href, ...rest }: ComponentProps<"a"> & { href: string }) {
  return href.startsWith("#") ? <a href={href} {...rest} /> : <Link href={href} {...rest} />;
}
