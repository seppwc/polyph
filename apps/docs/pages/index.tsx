import { useEffect } from "react";
import { useRouter } from "next/router";
import Head from "next/head";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    void router.replace("/docs");
  }, [router]);

  return (
    <Head>
      <title>Polyph</title>
      <meta
        name="description"
        content="Polyph is a TypeScript frontend framework built for AI to write."
      />
      <meta property="og:title" content="Polyph" />
      <meta
        property="og:description"
        content="Polyph is a TypeScript frontend framework built for AI to write."
      />
      <meta name="twitter:card" content="summary" />
      <meta name="apple-mobile-web-app-title" content="Polyph" />
      <link
        rel="icon"
        type="image/svg+xml"
        href={`${router.basePath}/favicon.svg`}
      />
      <meta httpEquiv="refresh" content={`0;url=${router.basePath}/docs`} />
    </Head>
  );
}
