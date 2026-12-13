/** Deep copy that keeps prototypes (so class instances stay instances). Plain data only: no Maps, Sets or DOM. */
export function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(deepClone) as T;
  const copy = Object.create(Object.getPrototypeOf(value));
  for (const key of Object.keys(value)) copy[key] = deepClone((value as Record<string, unknown>)[key]);
  return copy;
}
