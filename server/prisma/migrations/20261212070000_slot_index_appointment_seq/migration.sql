-- DropForeignKey
ALTER TABLE `AppointmentSlot` DROP FOREIGN KEY `AppointmentSlot_doctorId_fkey`;

-- DropIndex
DROP INDEX `AppointmentSlot_doctorId_startsAt_key` ON `AppointmentSlot`;

-- AlterTable
ALTER TABLE `AppointmentSlot` ADD COLUMN `slotIndex` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `Clinic` ADD COLUMN `appointmentSeq` INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX `AppointmentSlot_doctorId_startsAt_slotIndex_key` ON `AppointmentSlot`(`doctorId`, `startsAt`, `slotIndex`);

-- AddForeignKey
ALTER TABLE `AppointmentSlot` ADD CONSTRAINT `AppointmentSlot_doctorId_fkey` FOREIGN KEY (`doctorId`) REFERENCES `Doctor`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
