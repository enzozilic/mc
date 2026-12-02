-- CreateEnum
CREATE TYPE "TrustAccessStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "TrustAccessRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "trustReportId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "reason" TEXT,
    "ndaVersion" TEXT NOT NULL,
    "ndaAcceptedAt" TIMESTAMP(3) NOT NULL,
    "ipHash" TEXT,
    "status" "TrustAccessStatus" NOT NULL DEFAULT 'pending',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "shareLinkId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrustAccessRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrustAccessRequest_organizationId_status_idx" ON "TrustAccessRequest"("organizationId", "status");

-- CreateIndex
CREATE INDEX "TrustAccessRequest_trustReportId_email_idx" ON "TrustAccessRequest"("trustReportId", "email");

-- AddForeignKey
ALTER TABLE "TrustAccessRequest" ADD CONSTRAINT "TrustAccessRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrustAccessRequest" ADD CONSTRAINT "TrustAccessRequest_trustReportId_fkey" FOREIGN KEY ("trustReportId") REFERENCES "TrustReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrustAccessRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustAccessRequest" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));
