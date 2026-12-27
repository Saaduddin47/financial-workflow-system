import { Module } from '@nestjs/common';
import { getEnv } from '../config/env.js';
import { BlobStorage } from './blob-storage.js';
import { S3Storage } from './s3-storage.js';
import { StorageService } from './storage.service.js';

@Module({
  providers: [
    {
      provide: StorageService,
      useFactory: () =>
        getEnv().DOCUMENT_STORAGE === 'vercel-blob' ? new BlobStorage() : new S3Storage(),
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
