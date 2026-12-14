CREATE TABLE "issue_background_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"agent_id" uuid,
	"started_by_run_id" uuid,
	"command" text NOT NULL,
	"cwd" text NOT NULL,
	"status" text NOT NULL,
	"pid" integer,
	"exit_code" integer,
	"output_tail" text,
	"log_path" text,
	"timeout_sec" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "issue_background_jobs" ADD CONSTRAINT "issue_background_jobs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_background_jobs" ADD CONSTRAINT "issue_background_jobs_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_background_jobs" ADD CONSTRAINT "issue_background_jobs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_background_jobs" ADD CONSTRAINT "issue_background_jobs_started_by_run_id_heartbeat_runs_id_fk" FOREIGN KEY ("started_by_run_id") REFERENCES "public"."heartbeat_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issue_background_jobs_issue_status_idx" ON "issue_background_jobs" USING btree ("issue_id","status");--> statement-breakpoint
CREATE INDEX "issue_background_jobs_status_created_idx" ON "issue_background_jobs" USING btree ("status","created_at");