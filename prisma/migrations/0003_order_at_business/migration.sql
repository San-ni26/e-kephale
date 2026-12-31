-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'AT_BUSINESS';

-- AlterTable
ALTER TABLE "delivery_orders" ADD COLUMN     "atBusinessAt" TIMESTAMP(3);
