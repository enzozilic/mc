/** Método + ruta con los ids normalizados: /api/v1/documents/:id/versions. */
export function routeBucket(req: Request): string {
  const path = new URL(req.url).pathname
    .split('/')
    .map((seg) => (/^c[a-z0-9]{20,}$/.test(seg) ? ':id' : seg))
    .join('/');
  return `${req.method}:${path}`;
}
