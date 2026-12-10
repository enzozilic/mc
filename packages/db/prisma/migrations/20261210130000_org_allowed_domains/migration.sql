ALTER TABLE "Organization" ADD COLUMN "allowedDomains" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Organization" ADD COLUMN "domainRole" "MemberRole" NOT NULL DEFAULT 'viewer';
CREATE INDEX "Organization_allowedDomains_idx" ON "Organization" USING GIN ("allowedDomains");
