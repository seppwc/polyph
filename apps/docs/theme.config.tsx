import React from "react";
import { useRouter } from "next/router";
import { DocsThemeConfig, useConfig } from "nextra-theme-docs";
import { Logo } from "./components/logo";

const DEFAULT_DESCRIPTION =
  "Polyph is a TypeScript frontend framework built for AI to write.";

const config: DocsThemeConfig = {
  logo: <Logo strokeWidth={8} className="polyph-nav-logo" />,
  logoLink: "/",
  project: {
    link: "https://github.com/seppwc/polyph",
  },
  chat: {
    icon: null,
  },
  sidebar: {
    autoCollapse: true,
    toggleButton: true,
  },
  docsRepositoryBase: "https://github.com/seppwc/polyph/tree/main/apps/docs",
  footer: {
    text: (
      <span>
        MIT {new Date().getFullYear()} ©{" "}
        <a href="https://github.com/seppwc/polyph" target="_blank">
          Polyph
        </a>
        .
      </span>
    ),
  },
  useNextSeoProps() {
    const { asPath } = useRouter();
    if (asPath === "/" || asPath === "/docs" || asPath === "/docs/") {
      return {
        titleTemplate: "%s",
      };
    }
    return {
      titleTemplate: "%s - Polyph",
    };
  },
  head() {
    const { frontMatter } = useConfig();
    const { basePath } = useRouter();
    const description = frontMatter.description || DEFAULT_DESCRIPTION;

    return (
      <>
        <meta name="msapplication-TileColor" content="#FFA132" />
        <meta httpEquiv="Content-Language" content="en" />
        {!frontMatter.description && (
          <meta name="description" content={description} />
        )}
        <meta name="twitter:card" content="summary" />
        <meta property="og:description" content={description} />
        <meta name="apple-mobile-web-app-title" content="Polyph" />
        <link
          rel="icon"
          type="image/svg+xml"
          href={`${basePath}/favicon.svg`}
        />
      </>
    );
  },
  primaryHue: { light: 38, dark: 38 },
  primarySaturation: { light: 90, dark: 90 },
};

export default config;
