/**
 * Card dictionaries. Kept in the bundle so the card renders before the locale service
 * answers (and on a host without one).
 */
/** Locale ids this plugin ships. */
export declare const LOCALE_IDS: readonly ["en", "zh"];
/** One dictionary: key -> sentence. */
export type Dictionary = Record<string, string>;
/** All dictionaries, keyed by locale id. */
export declare const DICTS: Record<(typeof LOCALE_IDS)[number], Dictionary>;
