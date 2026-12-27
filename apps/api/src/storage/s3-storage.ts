import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getS3Settings } from '../config/env.js';
import { LINK_SECONDS, StorageService } from './storage.service.js';

function createClient(endpoint: string): S3Client {
  const { S3_REGION, S3_ACCESS_KEY, S3_SECRET_KEY } = getS3Settings();
  return new S3Client({
    endpoint,
    region: S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
  });
}

/** Private document storage on any S3-compatible service. */
@Injectable()
export class S3Storage extends StorageService implements OnModuleInit {
  private readonly bucket = getS3Settings().S3_BUCKET;
  private readonly client = createClient(getS3Settings().S3_ENDPOINT);
  /** Only signs links. A signature is valid for one address, so it needs the public one. */
  private readonly linkClient = createClient(
    getS3Settings().S3_PUBLIC_ENDPOINT ?? getS3Settings().S3_ENDPOINT,
  );

  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (!(error instanceof S3ServiceException) || error.$metadata.httpStatusCode !== 404) {
        throw error;
      }
      await this.createBucket();
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ServerSideEncryption: 'AES256',
      }),
    );
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  link(key: string, fileName: string, contentType: string): Promise<string> {
    return getSignedUrl(
      this.linkClient,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentType: contentType,
        ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      }),
      { expiresIn: LINK_SECONDS },
    );
  }

  private async createBucket(): Promise<void> {
    try {
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      // Another instance starting at the same moment may have created it first.
      if (!(error instanceof S3ServiceException) || error.name !== 'BucketAlreadyOwnedByYou') {
        throw error;
      }
    }
  }
}
