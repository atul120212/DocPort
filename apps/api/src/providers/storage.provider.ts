import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';

export interface StorageProvider {
  createPrivateUploadUrl(params: {
    key: string;
    contentType: string;
    expiresInSeconds?: number;
  }): Promise<{ uploadUrl: string; key: string }>;

  createPrivateReadUrl(params: {
    key: string;
    expiresInSeconds?: number;
  }): Promise<string>;
}

@Injectable()
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client | null;
  private readonly privateBucket: string;
  private readonly defaultTtl: number;

  constructor() {
    this.privateBucket = process.env.S3_PRIVATE_BUCKET || 'adf-private';
    this.defaultTtl = Number(process.env.S3_SIGNED_URL_TTL_SECONDS || 300);
    const endpoint = process.env.S3_ENDPOINT;
    if (endpoint && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY) {
      this.client = new S3Client({
        region: process.env.S3_REGION || 'ap-south-1',
        endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY,
          secretAccessKey: process.env.S3_SECRET_KEY,
        },
      });
    } else {
      this.client = null;
    }
  }

  async createPrivateUploadUrl(params: {
    key: string;
    contentType: string;
    expiresInSeconds?: number;
  }): Promise<{ uploadUrl: string; key: string }> {
    if (!this.client) {
      return {
        uploadUrl: `http://localhost:9000/${this.privateBucket}/${params.key}?mockSigned=1`,
        key: params.key,
      };
    }
    const cmd = new PutObjectCommand({
      Bucket: this.privateBucket,
      Key: params.key,
      ContentType: params.contentType,
    });
    const uploadUrl = await getSignedUrl(this.client, cmd, {
      expiresIn: params.expiresInSeconds ?? this.defaultTtl,
    });
    return { uploadUrl, key: params.key };
  }

  async createPrivateReadUrl(params: { key: string; expiresInSeconds?: number }): Promise<string> {
    if (!this.client) {
      return `http://localhost:9000/${this.privateBucket}/${params.key}?mockSignedRead=1`;
    }
    const cmd = new GetObjectCommand({
      Bucket: this.privateBucket,
      Key: params.key,
    });
    return getSignedUrl(this.client, cmd, {
      expiresIn: params.expiresInSeconds ?? this.defaultTtl,
    });
  }
}
