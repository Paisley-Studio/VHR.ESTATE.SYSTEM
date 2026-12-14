// Cloudflare Pages Function: every /api/* request is handled by the Worker app in /worker.
import { handle } from '../../worker/src/index.js';

export const onRequest = (context) => handle(context.request, context.env, context);
