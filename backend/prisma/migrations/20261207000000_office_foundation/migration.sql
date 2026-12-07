CREATE TABLE "OfficeDepartment" ("id" TEXT NOT NULL PRIMARY KEY,"code" TEXT NOT NULL,"name" TEXT NOT NULL,"active" BOOLEAN NOT NULL DEFAULT true);
CREATE UNIQUE INDEX "OfficeDepartment_code_key" ON "OfficeDepartment"("code");
CREATE TABLE "OfficeMembership" ("id" TEXT NOT NULL PRIMARY KEY,"userId" TEXT NOT NULL,"departmentId" TEXT NOT NULL,"employeeCode" TEXT NOT NULL,"employeeName" TEXT NOT NULL,"manager" BOOLEAN NOT NULL DEFAULT false,"approved" BOOLEAN NOT NULL DEFAULT false,"hourlyRate" DECIMAL(20,2) NOT NULL DEFAULT 0 CHECK ("hourlyRate">=0));
CREATE UNIQUE INDEX "OfficeMembership_userId_departmentId_key" ON "OfficeMembership"("userId","departmentId");
CREATE UNIQUE INDEX "OfficeMembership_departmentId_employeeCode_key" ON "OfficeMembership"("departmentId","employeeCode");
ALTER TABLE "OfficeMembership" ADD CONSTRAINT "OfficeMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OfficeMembership" ADD CONSTRAINT "OfficeMembership_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "OfficeDepartment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
