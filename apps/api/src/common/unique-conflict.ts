import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

/** Turns a database uniqueness violation into a clear 409 response. */
export async function withUniqueConflict<T>(
  messages: Record<string, string>,
  task: () => Promise<T>,
): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const details = JSON.stringify(error.meta ?? {});
      const field = Object.keys(messages).find((name) => details.includes(name));
      throw new ConflictException(field ? messages[field] : 'This record already exists');
    }
    throw error;
  }
}
