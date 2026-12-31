-- AlterTable
ALTER TABLE "products" ADD COLUMN     "imageKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
