/**
 * Minimal method + path router. Paths are exact strings; the handler receives
 * `{ req, res, url, params }` and owns the response.
 */
export function createRouter(routes) {
  const byMethod = new Map();
  for (const route of routes) {
    const key = route.method.toUpperCase();
    const list = byMethod.get(key) || [];
    list.push(route);
    byMethod.set(key, list);
  }

  return {
    match(method, pathname) {
      const list = byMethod.get(method.toUpperCase()) || [];
      for (const route of list) {
        if (route.path === pathname) return route;
      }
      return null;
    },
    routes,
  };
}
