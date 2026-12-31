import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { S3Client as AwsS3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getServerEnv } from "@/lib/env";

let cachedClient: S3Client | null = null;

export function getS3Client(): S3Client {
  if (cachedClient) return cachedClient;

  const env = getServerEnv();

  cachedClient = new AwsS3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials:
      env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? {
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          }
        : undefined,
  });

  return cachedClient;
}

export function getS3Bucket(): string {
  return getServerEnv().S3_BUCKET;
}

/** Validates that the configured bucket is reachable. */
export async function checkS3Health(): Promise<boolean> {
  try {
    await getS3Client().send(new HeadBucketCommand({ Bucket: getS3Bucket() }));
    return true;
  } catch (error) {
    console.error("[s3] health check failed:", (error as Error).message);
    return false;
  }
}

export interface PresignUploadInput {
  key: string;
  contentType: string;
  expiresIn?: number;
}

/** Creates a short-lived presigned URL for uploading an object directly to S3. */
export async function createPresignedUploadUrl({
  key,
  contentType,
  expiresIn = 300,
}: PresignUploadInput): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: getS3Bucket(),
    Key: key,
    ContentType: contentType,
  });

  return getSignedUrl(getS3Client(), command, { expiresIn });
}

export interface PresignDownloadInput {
  key: string;
  expiresIn?: number;
}

/** Creates a short-lived presigned URL for downloading a private object. */
export async function createPresignedDownloadUrl({
  key,
  expiresIn = 300,
}: PresignDownloadInput): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: getS3Bucket(),
    Key: key,
  });

  return getSignedUrl(getS3Client(), command, { expiresIn });
}

/** Deletes an object from the configured bucket. */
export async function deleteS3Object(key: string): Promise<void> {
  await getS3Client().send(
    new DeleteObjectCommand({ Bucket: getS3Bucket(), Key: key }),
  );
}
