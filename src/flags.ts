/**
 * Parts of the library that an application can leave out. The Vite plugin replaces this
 * file during the build, and the bundler removes the code that is not used then.
 */
export const HTML: boolean = true;
export const TRANS: boolean = true;
export const ERRORS: boolean = true;
export const WARNINGS: boolean = true;

/** Fails loudly: without escaping, for example, a page would be unsafe. */
export function turnedOff(feature: string): never {
  throw new Error(`"${feature}" is turned off in the features of swift-i18n/vite`);
}
