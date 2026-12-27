import { MAX_DOCUMENT_BYTES } from '@finance/shared';

/** Some hosts accept less per request than the API does. Set when the app is built. */
const hostLimitMb = Number(import.meta.env.VITE_MAX_DOCUMENT_MB) || Infinity;

export const UPLOAD_LIMIT_BYTES = Math.min(MAX_DOCUMENT_BYTES, hostLimitMb * 1024 * 1024);
