-- Existing users retain their original role. Add only the extra grants.
ALTER TABLE "User" ADD COLUMN "additionalRoles" "Role"[] NOT NULL DEFAULT ARRAY[]::"Role"[];
ALTER TABLE "User" ADD CONSTRAINT "User_additionalRoles_no_admin_or_primary"
  CHECK (NOT ('ADMIN'::"Role" = ANY ("additionalRoles")) AND NOT ("role" = ANY ("additionalRoles")));
