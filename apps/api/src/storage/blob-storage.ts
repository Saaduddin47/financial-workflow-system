import { Injectable } from '@nestjs/common';
import { del, issueSignedToken, presignUrl, put } from '@vercel/blob';
import { LINK_SECONDS, StorageService } from './storage.service.js';

/** Vercel's private file storage, which signs the app in by itself. */
@Injectable()
export class BlobStorage extends StorageService {
  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await put(key, body, { access: 'private', contentType, addRandomSuffix: false });
  }

  async delete(key: string): Promise<void> {
    await del(key);
  }

  async link(key: string): Promise<string> {
    const validUntil = Date.now() + LINK_SECONDS * 1_000;
    const token = await issueSignedToken({ pathname: key, operations: ['get'], validUntil });
    const { presignedUrl } = await presignUrl(token, {
      operation: 'get',
      pathname: key,
      access: 'private',
      validUntil,
    });
    return presignedUrl;
  }
}
