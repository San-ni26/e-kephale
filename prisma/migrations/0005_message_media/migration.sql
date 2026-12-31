-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'IMAGE', 'VIDEO', 'AUDIO');

-- AlterTable
ALTER TABLE "messages"
ADD COLUMN     "kind" "MessageKind" NOT NULL DEFAULT 'TEXT',
ADD COLUMN     "mediaKey" TEXT,
ADD COLUMN     "mimeType" TEXT,
ADD COLUMN     "mediaSize" INTEGER,
ALTER COLUMN "content" SET DEFAULT '';
