CREATE TABLE "budget_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"item_key" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"label_enc" text NOT NULL,
	"amount_enc" text NOT NULL,
	"person_id" uuid,
	"start_month" text,
	"end_month" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_items_budget_item_key" UNIQUE("budget_id","item_key"),
	CONSTRAINT "budget_items_position" CHECK ("budget_items"."position" >= 0),
	CONSTRAINT "budget_items_kind" CHECK ("budget_items"."kind" in ('income', 'expense', 'allowance', 'living', 'fund', 'refund', 'goal')),
	CONSTRAINT "budget_items_label_encrypted" CHECK ("budget_items"."label_enc" ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]*[.][A-Za-z0-9_-]{22}$'),
	CONSTRAINT "budget_items_amount_encrypted" CHECK ("budget_items"."amount_enc" ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]*[.][A-Za-z0-9_-]{22}$'),
	CONSTRAINT "budget_items_start_month_format" CHECK ("budget_items"."start_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "budget_items_end_month_format" CHECK ("budget_items"."end_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "budget_items_month_order" CHECK ("budget_items"."start_month" <= "budget_items"."end_month")
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"effective_month" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budgets_household_id_id" UNIQUE("household_id","id"),
	CONSTRAINT "budgets_month_version" UNIQUE("household_id","effective_month","version"),
	CONSTRAINT "budgets_effective_month_format" CHECK ("budgets"."effective_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "budgets_version_positive" CHECK ("budgets"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name_enc" text NOT NULL,
	"start_month" text NOT NULL,
	"timezone" text DEFAULT 'Asia/Seoul' NOT NULL,
	"currency" text DEFAULT 'KRW' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "households_name_encrypted" CHECK ("households"."name_enc" ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]*[.][A-Za-z0-9_-]{22}$'),
	CONSTRAINT "households_start_month_format" CHECK ("households"."start_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" uuid PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"display_name_enc" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_household_id_id" UNIQUE("household_id","id"),
	CONSTRAINT "people_display_name_encrypted" CHECK ("people"."display_name_enc" ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]*[.][A-Za-z0-9_-]{22}$')
);
--> statement-breakpoint
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_budget_fk" FOREIGN KEY ("household_id","budget_id") REFERENCES "public"."budgets"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_person_fk" FOREIGN KEY ("household_id","person_id") REFERENCES "public"."people"("household_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_items_household_budget" ON "budget_items" USING btree ("household_id","budget_id");