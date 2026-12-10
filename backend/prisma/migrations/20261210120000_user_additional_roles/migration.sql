ALTER TABLE "User" ADD COLUMN "additionalRoles" "Role"[] NOT NULL DEFAULT ARRAY[]::"Role"[];
