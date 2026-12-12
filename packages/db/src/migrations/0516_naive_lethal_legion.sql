CREATE TABLE "federation_conversations" (
	"id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"issue_id" uuid,
	"local_agent_id" uuid,
	"remote_agent_id" uuid,
	"hops" integer DEFAULT 0 NOT NULL,
	"paused_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "federation_conversations_link_id_id_pk" PRIMARY KEY("link_id","id")
);
--> statement-breakpoint
CREATE TABLE "federation_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"short_code" text NOT NULL,
	"status" text DEFAULT 'invited' NOT NULL,
	"peer_status" text,
	"self_url" text NOT NULL,
	"peer_url" text,
	"peer_link_id" uuid,
	"peer_company_name" text,
	"peer_project_name" text,
	"local_public_key" text NOT NULL,
	"local_private_key_sealed" text NOT NULL,
	"peer_public_key" text,
	"invite_secret_hash" text,
	"invite_expires_at" timestamp with time zone,
	"shared_agent_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"peer_agents" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reachability" text DEFAULT 'push' NOT NULL,
	"last_contact_at" timestamp with time zone,
	"last_error" text,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "federation_messages" (
	"id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"kind" text NOT NULL,
	"conversation_id" uuid,
	"hop" integer DEFAULT 0 NOT NULL,
	"from_agent_id" uuid,
	"to_agent_id" uuid,
	"body" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "federation_messages_link_id_direction_id_pk" PRIMARY KEY("link_id","direction","id")
);
--> statement-breakpoint
ALTER TABLE "federation_conversations" ADD CONSTRAINT "federation_conversations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "federation_conversations" ADD CONSTRAINT "federation_conversations_link_id_federation_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."federation_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "federation_conversations" ADD CONSTRAINT "federation_conversations_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "federation_links" ADD CONSTRAINT "federation_links_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "federation_links" ADD CONSTRAINT "federation_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "federation_messages" ADD CONSTRAINT "federation_messages_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "federation_messages" ADD CONSTRAINT "federation_messages_link_id_federation_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."federation_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "federation_conversations_link_issue_idx" ON "federation_conversations" USING btree ("link_id","issue_id");--> statement-breakpoint
CREATE INDEX "federation_links_company_project_idx" ON "federation_links" USING btree ("company_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "federation_links_invite_hash_uq" ON "federation_links" USING btree ("invite_secret_hash");--> statement-breakpoint
CREATE INDEX "federation_messages_link_status_idx" ON "federation_messages" USING btree ("link_id","direction","status");--> statement-breakpoint
CREATE INDEX "federation_messages_company_created_idx" ON "federation_messages" USING btree ("company_id","created_at");