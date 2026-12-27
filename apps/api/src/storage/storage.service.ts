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
import { getEnv } from '../config/env.js';

const LINK_SECONDS = 60;

function createClient(endpoint: string): S3Client {
  const { S3_REGION, S3_ACCESS_KEY, S3_SECRET_KEY } = getEnv();
  return new S3Client({
    endpoint,
    region: S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
  });
}

/** Private document storage on any S3-compatible service. */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly bucket = getEnv().S3_BUCKET;
  private readonly client = createClient(getEnv().S3_ENDPOINT);
  /** Only signs links. A signature is valid for one address, so it needs the public one. */
  private readonly linkClient = createClient(getEnv().S3_PUBLIC_ENDPOINT ?? getEnv().S3_ENDPOINT);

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

  /** Anyone holding the link can open the file until it expires, so check access first. */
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
