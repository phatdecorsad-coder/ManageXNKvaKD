ALTER TABLE "OfficeEvidence" ADD COLUMN "gpsObservedAt" TIMESTAMP(3);
ALTER TABLE "OfficeEvidence" ADD COLUMN "clientCapturedAt" TIMESTAMP(3);
CREATE INDEX "OfficeAttendance_status_actualIn_idx" ON "OfficeAttendance"("status", "actualIn");
ALTER TABLE "OfficeAttendance" ADD COLUMN "workName" TEXT;
ALTER TABLE "OfficeAttendance" ADD COLUMN "fixedPay" DECIMAL(20,2);
