-- CreateTable
CREATE TABLE `TableColumnLabel` (
    `id` VARCHAR(191) NOT NULL,
    `clinicId` VARCHAR(191) NOT NULL,
    `tableKey` VARCHAR(60) NOT NULL,
    `columnKey` VARCHAR(40) NOT NULL,
    `label` VARCHAR(40) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TableColumnLabel_clinicId_tableKey_idx`(`clinicId`, `tableKey`),
    UNIQUE INDEX `TableColumnLabel_clinicId_tableKey_columnKey_key`(`clinicId`, `tableKey`, `columnKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `TableColumnLabel` ADD CONSTRAINT `TableColumnLabel_clinicId_fkey` FOREIGN KEY (`clinicId`) REFERENCES `Clinic`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

