-- CreateEnum
CREATE TYPE "ControlEvidenceStatus" AS ENUM ('draft', 'approved');

-- CreateTable
CREATE TABLE "ControlEvidence" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "evidenceRequirementId" TEXT,
    "suggestionKey" TEXT,
    "title" TEXT NOT NULL,
    "description" VARCHAR(4000),
    "status" "ControlEvidenceStatus" NOT NULL DEFAULT 'draft',
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "validUntil" DATE,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "ControlEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ControlEvidenceFile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "controlEvidenceId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ControlEvidenceFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ControlEvidence_organizationId_requirementId_idx" ON "ControlEvidence"("organizationId", "requirementId");

-- CreateIndex
CREATE UNIQUE INDEX "ControlEvidenceFile_controlEvidenceId_fileId_key" ON "ControlEvidenceFile"("controlEvidenceId", "fileId");

-- AddForeignKey
ALTER TABLE "ControlEvidence" ADD CONSTRAINT "ControlEvidence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ControlEvidence" ADD CONSTRAINT "ControlEvidence_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ControlEvidence" ADD CONSTRAINT "ControlEvidence_evidenceRequirementId_fkey" FOREIGN KEY ("evidenceRequirementId") REFERENCES "EvidenceRequirement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ControlEvidenceFile" ADD CONSTRAINT "ControlEvidenceFile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ControlEvidenceFile" ADD CONSTRAINT "ControlEvidenceFile_controlEvidenceId_fkey" FOREIGN KEY ("controlEvidenceId") REFERENCES "ControlEvidence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ControlEvidenceFile" ADD CONSTRAINT "ControlEvidenceFile_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "File"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- RLS (generado con tenantPolicySql de src/rls-sql.ts)
ALTER TABLE "ControlEvidence" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ControlEvidence" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));
ALTER TABLE "ControlEvidenceFile" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ControlEvidenceFile" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));
