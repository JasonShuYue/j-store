export function shallowEqualKeys<T extends Record<string, any>>(
  obj1: T,
  obj2: T,
  keys?: (keyof T | string)[],
): boolean {
  if (Object.is(obj1, obj2)) return true;

  if (
    !obj1 ||
    !obj2 ||
    typeof obj1 !== 'object' ||
    typeof obj2 !== 'object'
  ) {
    return false;
  }

  if (keys && keys.length > 0) {
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i] as keyof T;
      if (!Object.is(obj1[key], obj2[key])) {
        return false;
      }
    }
    return true;
  }

  const keys1 = Object.keys(obj1);
  const keys2 = Object.keys(obj2);
  if (keys1.length !== keys2.length) return false;

  for (let i = 0; i < keys1.length; i++) {
    const key = keys1[i];
    if (
      !Object.prototype.hasOwnProperty.call(obj2, key) ||
      !Object.is(obj1[key], obj2[key])
    ) {
      return false;
    }
  }

  return true;
}
