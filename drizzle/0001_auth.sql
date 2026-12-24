CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hashed" CHECK ("sessions"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email_enc" text NOT NULL,
	"email_lookup" text NOT NULL,
	"google_sub_lookup" text,
	"password_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_lookup_unique" UNIQUE("email_lookup"),
	CONSTRAINT "users_google_sub_lookup_unique" UNIQUE("google_sub_lookup"),
	CONSTRAINT "users_email_encrypted" CHECK ("users"."email_enc" ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]*[.][A-Za-z0-9_-]{22}$'),
	CONSTRAINT "users_email_lookup_format" CHECK ("users"."email_lookup" ~ '^[A-Za-z0-9_-]{43}$'),
	CONSTRAINT "users_google_sub_lookup_format" CHECK ("users"."google_sub_lookup" ~ '^[A-Za-z0-9_-]{43}$'),
	CONSTRAINT "users_password_hashed" CHECK ("users"."password_hash" like 'scrypt$%'),
	CONSTRAINT "users_has_login_method" CHECK ("users"."google_sub_lookup" is not null or "users"."password_hash" is not null)
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_user" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at" ON "sessions" USING btree ("expires_at");