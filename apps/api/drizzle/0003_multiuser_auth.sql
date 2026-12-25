CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"avatar_url" text,
	"role" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "oauth_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_account_id" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"login" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"refresh_token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "sessions_refresh_token_hash_unique" UNIQUE("refresh_token_hash")
);
--> statement-breakpoint
CREATE TABLE "auth_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" text NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_codes_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "api_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_prefix" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "api_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_codes" ADD CONSTRAINT "auth_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_provider_account_unique" UNIQUE("provider","provider_account_id");
--> statement-breakpoint
INSERT INTO "users" ("id","email","name","role") VALUES ('00000000-0000-4000-8000-000000000001','legacy-owner@work-reports.local','Owner','admin') ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "user_id" uuid REFERENCES "users"("id") ON DELETE cascade;
--> statement-breakpoint
UPDATE "events" SET "user_id" = '00000000-0000-4000-8000-000000000001' WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "events" DROP CONSTRAINT "events_hash_unique";
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_user_hash_unique" UNIQUE("user_id","hash");
--> statement-breakpoint
DROP INDEX "events_t_idx";
--> statement-breakpoint
CREATE INDEX "events_user_t_idx" ON "events" USING btree ("user_id","t");
--> statement-breakpoint
ALTER TABLE "config" ADD COLUMN "user_id" uuid REFERENCES "users"("id") ON DELETE cascade;
--> statement-breakpoint
UPDATE "config" SET "user_id" = '00000000-0000-4000-8000-000000000001' WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "config" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "config" DROP CONSTRAINT "config_pkey";
--> statement-breakpoint
ALTER TABLE "config" ADD PRIMARY KEY ("user_id");
--> statement-breakpoint
ALTER TABLE "config" DROP COLUMN "id";
--> statement-breakpoint
ALTER TABLE "key_meta" ADD COLUMN "user_id" uuid REFERENCES "users"("id") ON DELETE cascade;
--> statement-breakpoint
UPDATE "key_meta" SET "user_id" = '00000000-0000-4000-8000-000000000001' WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "key_meta" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "key_meta" DROP CONSTRAINT "key_meta_pkey";
--> statement-breakpoint
ALTER TABLE "key_meta" ADD PRIMARY KEY ("user_id","key");
--> statement-breakpoint
ALTER TABLE "daily_entries" ADD COLUMN "user_id" uuid REFERENCES "users"("id") ON DELETE cascade;
--> statement-breakpoint
UPDATE "daily_entries" SET "user_id" = '00000000-0000-4000-8000-000000000001' WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "daily_entries" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "daily_entries" DROP CONSTRAINT "daily_entries_date_key_pk";
--> statement-breakpoint
ALTER TABLE "daily_entries" ADD PRIMARY KEY ("user_id","date","key");
--> statement-breakpoint
ALTER TABLE "month_keys" ADD COLUMN "user_id" uuid REFERENCES "users"("id") ON DELETE cascade;
--> statement-breakpoint
UPDATE "month_keys" SET "user_id" = '00000000-0000-4000-8000-000000000001' WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "month_keys" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "month_keys" DROP CONSTRAINT "month_keys_month_key_pk";
--> statement-breakpoint
ALTER TABLE "month_keys" ADD PRIMARY KEY ("user_id","month","key");
--> statement-breakpoint
ALTER TABLE "months" ADD COLUMN "user_id" uuid REFERENCES "users"("id") ON DELETE cascade;
--> statement-breakpoint
UPDATE "months" SET "user_id" = '00000000-0000-4000-8000-000000000001' WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "months" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "months" DROP CONSTRAINT "months_pkey";
--> statement-breakpoint
ALTER TABLE "months" ADD PRIMARY KEY ("user_id","month");
