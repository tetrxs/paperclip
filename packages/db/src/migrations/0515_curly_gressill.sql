CREATE TABLE "board_notify_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"endpoint_id" uuid NOT NULL,
	"recipient_user_id" text NOT NULL,
	"provider_channel_id" text NOT NULL,
	"provider_message_id" text NOT NULL,
	"kind" text NOT NULL,
	"issue_id" uuid,
	"interaction_id" uuid,
	"option_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "board_notify_messages" ADD CONSTRAINT "board_notify_messages_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_notify_messages" ADD CONSTRAINT "board_notify_messages_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_notify_messages_endpoint_message_uq" ON "board_notify_messages" USING btree ("endpoint_id","provider_message_id");--> statement-breakpoint
CREATE INDEX "board_notify_messages_company_issue_idx" ON "board_notify_messages" USING btree ("company_id","issue_id");