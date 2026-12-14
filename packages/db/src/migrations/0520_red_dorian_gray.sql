CREATE TABLE "connection_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"status" text NOT NULL,
	"first_seen_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"failure_count" integer DEFAULT 1 NOT NULL,
	"last_error_code" text,
	"last_error_message" text,
	"notified_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connection_incidents" ADD CONSTRAINT "connection_incidents_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_incidents" ADD CONSTRAINT "connection_incidents_connection_id_tool_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."tool_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "connection_incidents_open_connection_uq" ON "connection_incidents" USING btree ("connection_id") WHERE "connection_incidents"."status" = 'open';--> statement-breakpoint
CREATE INDEX "connection_incidents_company_status_idx" ON "connection_incidents" USING btree ("company_id","status");