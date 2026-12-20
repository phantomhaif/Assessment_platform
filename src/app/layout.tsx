import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n/context";
import { getPlatformDescription, getPlatformTitle } from "@/lib/brand";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "@/lib/i18n/routing";

async function getRequestLocale() {
  const requestHeaders = await headers()
  const localeHeader = requestHeaders.get("x-locale")
  if (isLocale(localeHeader)) return localeHeader

  const cookieStore = await cookies()
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value
  return isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()

  return {
    title: getPlatformTitle(locale),
    description: getPlatformDescription(locale),
    icons: {
      icon: "/favicon.png",
      apple: "/favicon.png",
    },
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getRequestLocale()

  return (
    <html lang={locale} translate="no" className="notranslate" suppressHydrationWarning>
      <body className="antialiased">
        <I18nProvider initialLocale={locale}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
