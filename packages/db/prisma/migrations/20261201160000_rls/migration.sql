-- Generado por packages/db/src/rls-sql.ts. Ver docs/ARCHITECTURE.md §4.

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'atalaya_app') THEN
    CREATE ROLE atalaya_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

GRANT atalaya_app TO CURRENT_USER;

GRANT USAGE ON SCHEMA public TO atalaya_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO atalaya_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO atalaya_app;

REVOKE ALL ON "_prisma_migrations" FROM atalaya_app;

REVOKE ALL ON "Account" FROM atalaya_app;

REVOKE ALL ON "Session" FROM atalaya_app;

REVOKE ALL ON "VerificationToken" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "Plan" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "Framework" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "FrameworkVersion" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "Requirement" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "RequirementAttribute" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "EvidenceRequirement" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "RequirementMapping" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "ActivityPhase" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "ActivityTemplate" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "ActivityTemplateRequirement" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "CheckDefinition" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "CheckRequirement" FROM atalaya_app;

REVOKE INSERT, UPDATE, DELETE ON "RiskCatalogItem" FROM atalaya_app;

REVOKE DELETE ON "User" FROM atalaya_app;

-- Audit log append-only

REVOKE UPDATE, DELETE ON "AuditLog" FROM atalaya_app;

-- Organization: visible si es la activa o si el usuario es miembro

ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "Organization" TO atalaya_app USING ("id" = current_setting('app.org_id', true) OR EXISTS (SELECT 1 FROM "Membership" m WHERE m."organizationId" = "Organization"."id" AND m."userId" = current_setting('app.user_id', true))) WITH CHECK ("id" = current_setting('app.org_id', true));

REVOKE INSERT, DELETE ON "Organization" FROM atalaya_app;

ALTER TABLE "OrganizationSettings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OrganizationSettings" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Membership" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true) OR "userId" = current_setting('app.user_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Invitation" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "SecurityCommitteeMember" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "SecurityCommitteeMember" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "OrgFramework" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OrgFramework" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Lead" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Lead" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AuditLog" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "DomainEvent" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DomainEvent" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Notification" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "UserPreference" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "UserPreference" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "OrgSequence" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OrgSequence" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "File" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "File" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Comment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Comment" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "OrgActivity" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OrgActivity" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ActivityTransition" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ActivityTransition" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ActivityLink" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ActivityLink" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Document" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Document" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "DocumentVersion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DocumentVersion" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "DocumentReview" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DocumentReview" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "DocumentRequirement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DocumentRequirement" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ControlApplicability" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ControlApplicability" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "EvidenceLink" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "EvidenceLink" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ControlStatus" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ControlStatus" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Department" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Department" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Person" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Person" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Asset" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Asset" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Risk" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Risk" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "RiskAsset" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "RiskAsset" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "RiskTreatmentControl" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "RiskTreatmentControl" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "MatrixSnapshot" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "MatrixSnapshot" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "AccessGrant" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AccessGrant" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "AccessReviewCampaign" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AccessReviewCampaign" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "AccessReviewItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AccessReviewItem" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ImportJob" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ImportJob" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Task" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Task" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TaskAssignmentRule" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TaskAssignmentRule" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "OnboardingStep" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OnboardingStep" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Integration" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Integration" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "CheckResult" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "CheckResult" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "MonitoredDomain" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "MonitoredDomain" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Device" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Device" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "IngestToken" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "IngestToken" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrustReport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustReport" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrustReportFramework" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustReportFramework" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrustReportDocument" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustReportDocument" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrustCategory" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustCategory" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrustItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustItem" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrustFaq" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustFaq" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrustCustomReport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrustCustomReport" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ShareLink" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ShareLink" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ShareLinkVisit" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ShareLinkVisit" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "AuditExport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AuditExport" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "PentestProject" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "PentestProject" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "PentestFinding" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "PentestFinding" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "ScanSchedule" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ScanSchedule" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Training" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Training" TO atalaya_app USING ("organizationId" IS NULL OR "organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "QuizQuestion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "QuizQuestion" TO atalaya_app USING ("organizationId" IS NULL OR "organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrainingCampaign" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrainingCampaign" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "TrainingAssignment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TrainingAssignment" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "Incident" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Incident" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "IncidentEvent" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "IncidentEvent" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "IncidentAsset" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "IncidentAsset" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "AiConversation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AiConversation" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "AiMessage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AiMessage" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));

ALTER TABLE "DocumentChunk" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DocumentChunk" TO atalaya_app USING ("organizationId" = current_setting('app.org_id', true)) WITH CHECK ("organizationId" = current_setting('app.org_id', true));
