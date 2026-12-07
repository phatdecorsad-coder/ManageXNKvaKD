CREATE TABLE "OfficeLocation" ("id" TEXT PRIMARY KEY,"departmentId" TEXT NOT NULL REFERENCES "OfficeDepartment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,"code" TEXT NOT NULL,"name" TEXT NOT NULL,"address" TEXT NOT NULL,"mapsUrl" TEXT,"active" BOOLEAN NOT NULL DEFAULT true);
CREATE UNIQUE INDEX "OfficeLocation_departmentId_code_key" ON "OfficeLocation"("departmentId","code");
CREATE TABLE "OfficeShift" ("id" TEXT PRIMARY KEY,"membershipId" TEXT NOT NULL REFERENCES "OfficeMembership"("id") ON DELETE RESTRICT ON UPDATE CASCADE,"locationId" TEXT NOT NULL REFERENCES "OfficeLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,"startsAt" TIMESTAMP(3) NOT NULL,"endsAt" TIMESTAMP(3) NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK ("endsAt">"startsAt"));
CREATE INDEX "OfficeShift_membershipId_startsAt_idx" ON "OfficeShift"("membershipId","startsAt");
CREATE INDEX "OfficeShift_locationId_startsAt_idx" ON "OfficeShift"("locationId","startsAt");
