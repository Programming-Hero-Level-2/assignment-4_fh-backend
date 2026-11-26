-- AlterTable
ALTER TABLE "orders" ALTER COLUMN "orderNumber" DROP DEFAULT,
ALTER COLUMN "orderNumber" SET DATA TYPE TEXT;
DROP SEQUENCE "orders_orderNumber_seq";
