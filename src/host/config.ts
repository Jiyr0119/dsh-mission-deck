/**
 * Reading settings at call time.
 *
 * `z.<type>().volatile()` marks a field as live-editable: schemastery resolves it to a
 * getter object, not a plain value, so the settings form can write through without
 * remounting the plugin. Host code that receives the resolved config must therefore
 * read through the getter (and tolerate a plain value, which is what tests and older
 * schemastery versions produce).
 */

/** One live-editable settings field. */
export interface LiveField<T> {
  get(): T
}

/** A settings field: plain value or live getter. */
export type ConfigField<T> = T | LiveField<T>

/**
 * Read one settings field.
 * @param field - plain value, live getter, or `undefined`.
 * @param fallback - value used when the field is absent or its getter throws.
 * @returns the current value.
 */
export function readField<T>(field: ConfigField<T> | undefined, fallback: T): T {
  if (field === undefined) return fallback
  if (typeof field === 'object' && field !== null && typeof (field as LiveField<T>).get === 'function') {
    try {
      const value = (field as LiveField<T>).get()
      return value === undefined ? fallback : value
    } catch {
      return fallback
    }
  }
  return field as T
}
