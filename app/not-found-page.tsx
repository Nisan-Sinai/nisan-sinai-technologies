import Brand from "./brand";
import SiteFooter from "./site-footer";
import { getContent } from "@/lib/content";
import { directionOf, forwardArrow, localePath, type Locale } from "@/lib/i18n";

/**
 * The 404 page. The first language is the page's own. A URL that matches no
 * route has no language, so that page is given both.
 */
export default function NotFoundPage({ locales }: { locales: Locale[] }) {
  const { brand } = getContent(locales[0]);

  return (
    <>
      <main className="legal-page">
        <article>
          <a className="brand" href={localePath(locales[0], "/")} title={brand.homeAria}>
            <Brand locale={locales[0]} />
          </a>
          {locales.map((locale, index) => {
            const copy = getContent(locale).notFound;
            const home = localePath(locale, "/");
            const Heading = index === 0 ? "h1" : "h2";
            return (
              <div className="not-found-message" lang={locale} dir={directionOf(locale)} key={locale}>
                <Heading>{copy.title}</Heading>
                <p>{copy.text}</p>
                <div className="hero-actions">
                  <a className="button button-primary" href={home}>
                    {copy.home}
                    <span aria-hidden="true">{forwardArrow(locale)}</span>
                  </a>
                  <a className="button button-secondary" href={`${home}#contact`}>
                    {copy.contact}
                  </a>
                </div>
              </div>
            );
          })}
        </article>
      </main>
      <SiteFooter locale={locales[0]} />
    </>
  );
}
