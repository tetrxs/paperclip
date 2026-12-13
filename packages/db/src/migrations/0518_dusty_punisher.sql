CREATE TABLE "mention_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"comment_id" uuid,
	"author_agent_id" uuid,
	"author_user_id" text,
	"status" text NOT NULL,
	"reason" text NOT NULL,
	"issue_status" text NOT NULL,
	"run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "mention_deliveries" ADD CONSTRAINT "mention_deliveries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mention_deliveries" ADD CONSTRAINT "mention_deliveries_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mention_deliveries" ADD CONSTRAINT "mention_deliveries_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mention_deliveries" ADD CONSTRAINT "mention_deliveries_comment_id_issue_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."issue_comments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mention_deliveries" ADD CONSTRAINT "mention_deliveries_author_agent_id_agents_id_fk" FOREIGN KEY ("author_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mention_deliveries" ADD CONSTRAINT "mention_deliveries_run_id_heartbeat_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."heartbeat_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mention_deliveries_issue_agent_status_idx" ON "mention_deliveries" USING btree ("issue_id","agent_id","status");--> statement-breakpoint
CREATE INDEX "mention_deliveries_run_idx" ON "mention_deliveries" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "mention_deliveries_company_issue_created_idx" ON "mention_deliveries" USING btree ("company_id","issue_id","created_at");