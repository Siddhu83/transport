-- DropIndex
DROP INDEX "User_assignedBusId_key";

-- AlterTable
ALTER TABLE "Bus" ADD COLUMN     "inchargeId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "phoneNumber" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Bus_inchargeId_key" ON "Bus"("inchargeId");

-- CreateIndex
CREATE INDEX "User_assignedBusId_idx" ON "User"("assignedBusId");

-- AddForeignKey
ALTER TABLE "Bus" ADD CONSTRAINT "Bus_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bus" ADD CONSTRAINT "Bus_inchargeId_fkey" FOREIGN KEY ("inchargeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
