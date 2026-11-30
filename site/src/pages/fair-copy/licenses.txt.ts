import type { APIRoute } from 'astro';
import { licensesText } from '../../fair-copy/licenses.js';

// The licenses of the open-source packages in Fair Copy, read from node_modules when the site is built.
// Astro builds from the site folder, which holds node_modules.
export const GET: APIRoute = () =>
  new Response(licensesText(process.cwd()), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
