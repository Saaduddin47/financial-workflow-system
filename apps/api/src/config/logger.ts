import { ConsoleLogger } from '@nestjs/common';
import { getEnv } from './env.js';

/** One JSON object per line in production, so logs can be searched by field. */
export const createLogger = () => new ConsoleLogger({ json: getEnv().NODE_ENV === 'production' });
