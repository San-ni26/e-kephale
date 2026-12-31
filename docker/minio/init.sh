#!/bin/sh
# e-Kephale — MinIO bootstrap
# Creates a private bucket and a dedicated least-privilege application user.
# Idempotent: safe to re-run on every `docker compose up`.

set -eu

: "${MINIO_ROOT_USER:?MINIO_ROOT_USER is required}"
: "${MINIO_ROOT_PASSWORD:?MINIO_ROOT_PASSWORD is required}"
: "${S3_BUCKET:?S3_BUCKET is required}"
: "${S3_ACCESS_KEY_ID:?S3_ACCESS_KEY_ID is required}"
: "${S3_SECRET_ACCESS_KEY:?S3_SECRET_ACCESS_KEY is required}"

mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null

# Create the bucket (ignore if it already exists) and make it private.
mc mb --ignore-existing "local/${S3_BUCKET}" >/dev/null
mc anonymous set none "local/${S3_BUCKET}" >/dev/null || true

# Policy scoped strictly to the application bucket.
cat > /tmp/ekephale-app-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetBucketLocation", "s3:ListBucket"],
      "Resource": ["arn:aws:s3:::${S3_BUCKET}"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::${S3_BUCKET}/*"]
    }
  ]
}
EOF

mc admin policy create local ekephale-app /tmp/ekephale-app-policy.json >/dev/null 2>&1 || true
mc admin user add local "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null 2>&1 || true
mc admin policy attach local ekephale-app --user "$S3_ACCESS_KEY_ID" >/dev/null 2>&1 || true

echo "MinIO: bucket '${S3_BUCKET}' privé + utilisateur applicatif '${S3_ACCESS_KEY_ID}' prêt."
