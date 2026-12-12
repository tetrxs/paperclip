CREATE TABLE "federation_learnings" (
	"id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"origin" text NOT NULL,
	"text" text NOT NULL,
	"author_name" text NOT NULL,
	"author_agent_id" uuid,
	"author_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "federation_learnings_link_id_id_pk" PRIMARY KEY("link_id","id")
);
--> statement-breakpoint
ALTER TABLE "federation_learnings" ADD CONSTRAINT "federation_learnings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "federation_learnings" ADD CONSTRAINT "federation_learnings_link_id_federation_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."federation_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "federation_learnings_link_created_idx" ON "federation_learnings" USING btree ("link_id","created_at");