import {
  bigint,
  bigserial,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---- Auth (roles exist from day one so staff/customers can be added later) ----
export const roleEnum = pgEnum("role", ["admin", "staff", "customer"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  totpSecret: text("totp_secret"),
  totpLastStep: bigint("totp_last_step", { mode: "number" }),
  role: roleEnum("role").notNull().default("customer"),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: ts("locked_until"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    // sha256 of the cookie token; the raw token is never stored
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_expires_idx").on(t.expiresAt)],
);

// ---- Uploads ----
export const batchStatusEnum = pgEnum("batch_status", ["pending", "ready"]);
export const fileStatusEnum = pgEnum("file_status", ["pending", "ready"]);

export const batches = pgTable(
  "batches",
  {
    id: uuid("id").primaryKey(),
    code: text("code").notNull().unique(),
    customerName: text("customer_name").notNull(),
    note: text("note"),
    status: batchStatusEnum("status").notNull().default("pending"),
    uploadSecretHash: text("upload_secret_hash").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    readyAt: ts("ready_at"),
    expiresAt: ts("expires_at"),
    ttlOverrideS: integer("ttl_override_s"),
    printedAt: ts("printed_at"),
    ipHash: text("ip_hash"),
    lang: text("lang").notNull().default("en"),
  },
  (t) => [
    index("batches_status_created_idx").on(t.status, t.createdAt),
    index("batches_expires_idx").on(t.expiresAt),
  ],
);

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    originalName: text("original_name").notNull(),
    ext: text("ext").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    r2Key: text("r2_key").notNull(),
    status: fileStatusEnum("status").notNull().default("pending"),
  },
  (t) => [index("files_batch_idx").on(t.batchId)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: ts("at").notNull().defaultNow(),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    target: text("target"),
    detail: jsonb("detail"),
  },
  (t) => [index("events_at_idx").on(t.at)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull(),
});
