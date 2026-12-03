import type { Metadata } from "next";

import type { BlogConfig } from "../core/config-schema";
import { formatPageTitle, getSiteMetadataBase } from "./helpers";

export function buildSearchMetadata(config: BlogConfig, query?: string): Metadata {
  return {
    metadataBase: getSiteMetadataBase(config),
    title: formatPageTitle(config, query ? `Search: ${query}` : "Search"),
    robots: {
      index: false,
      follow: true,
    },
  };
}
