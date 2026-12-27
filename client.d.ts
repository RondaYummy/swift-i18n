declare module "virtual:swift-i18n" {
  import type { Options } from "swift-i18n";

  /** Languages and loaders for all files in the locales folder, see `swift-i18n/vite`. */
  export const options: Options & Required<Pick<Options, "supportedLangs" | "loader">>;
}
