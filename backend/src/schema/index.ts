import {
  pgTable, uuid, text, boolean, integer, numeric, timestamp, jsonb, inet,
  index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// ─── USERS ───────────────────────────────────────────────────────────────────
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').unique().notNull(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── PROJECTS ────────────────────────────────────────────────────────────────
export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── MODEL CONFIGS ───────────────────────────────────────────────────────────
export const modelConfigs = pgTable('model_configs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  apiKeyEnc: text('api_key_enc'),
  baseUrl: text('base_url'),
  temperature: numeric('temperature', { precision: 3, scale: 2 }).default('0.7'),
  maxTokens: integer('max_tokens').default(4096),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── AGENTS (ANCHOR TEMPLATES) ───────────────────────────────────────────────
export const agents = pgTable('agents', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  role: text('role').notNull(),
  systemPrompt: text('system_prompt').notNull(),
  modelConfigId: uuid('model_config_id').notNull().references(() => modelConfigs.id),
  isLegend: boolean('is_legend').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  oneLegendPerProject: uniqueIndex('one_legend_per_project')
    .on(table.projectId)
    .where(sql`${table.isLegend} = true`),
}));

// ─── SESSIONS ────────────────────────────────────────────────────────────────
export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id),
  status: text('status').notNull().default('pending'),
  userInput: text('user_input').notNull(),
  clarification: text('clarification'),
  mergeStrategy: text('merge_strategy'),
  mergedOutput: text('merged_output'),
  totalTokens: integer('total_tokens').default(0),
  totalCostUsd: numeric('total_cost_usd', { precision: 10, scale: 6 }).default('0'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  projectIdx: index('idx_sessions_project').on(table.projectId),
}));

// ─── TASKS ───────────────────────────────────────────────────────────────────
export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  dependsOn: uuid('depends_on').array(),
  priority: integer('priority').default(3),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  sessionIdx: index('idx_tasks_session').on(table.sessionId),
}));

// ─── TASK ASSIGNMENTS ────────────────────────────────────────────────────────
export const taskAssignments = pgTable('task_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id),
  sessionId: uuid('session_id').notNull().references(() => sessions.id),
  instruction: text('instruction').notNull(),
  output: text('output'),
  status: text('status').notNull().default('pending'),
  tokensUsed: integer('tokens_used').default(0),
  costUsd: numeric('cost_usd', { precision: 10, scale: 6 }).default('0'),
  errorMessage: text('error_message'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  sessionIdx: index('idx_ta_session').on(table.sessionId),
}));

// ─── MESSAGES ────────────────────────────────────────────────────────────────
export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').references(() => agents.id),
  role: text('role').notNull(),
  content: text('content').notNull(),
  isContextInjection: boolean('is_context_injection').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  sessionIdx: index('idx_messages_session').on(table.sessionId, table.createdAt),
}));

// ─── AUDIT LOG ───────────────────────────────────────────────────────────────
export const auditLog = pgTable('audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id),
  sessionId: uuid('session_id').references(() => sessions.id),
  action: text('action').notNull(),
  payload: jsonb('payload'),
  ipAddress: inet('ip_address'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  userIdx: index('idx_audit_user').on(table.userId, table.createdAt),
}));

// ─── ANCHOR MEMORY ───────────────────────────────────────────────────────────
export const anchorMemory = pgTable('anchor_memory', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── RELATIONS ───────────────────────────────────────────────────────────────
export const usersRelations = relations(users, ({ many }) => ({
  projects: many(projects),
  modelConfigs: many(modelConfigs),
  sessions: many(sessions),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  user: one(users, { fields: [projects.userId], references: [users.id] }),
  agents: many(agents),
  sessions: many(sessions),
}));

export const modelConfigsRelations = relations(modelConfigs, ({ one, many }) => ({
  user: one(users, { fields: [modelConfigs.userId], references: [users.id] }),
  agents: many(agents),
}));

export const agentsRelations = relations(agents, ({ one, many }) => ({
  project: one(projects, { fields: [agents.projectId], references: [projects.id] }),
  modelConfig: one(modelConfigs, { fields: [agents.modelConfigId], references: [modelConfigs.id] }),
  taskAssignments: many(taskAssignments),
  anchorMemory: many(anchorMemory),
}));

export const sessionsRelations = relations(sessions, ({ one, many }) => ({
  project: one(projects, { fields: [sessions.projectId], references: [projects.id] }),
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
  tasks: many(tasks),
  taskAssignments: many(taskAssignments),
  messages: many(messages),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  session: one(sessions, { fields: [tasks.sessionId], references: [sessions.id] }),
  taskAssignments: many(taskAssignments),
}));

export const taskAssignmentsRelations = relations(taskAssignments, ({ one }) => ({
  task: one(tasks, { fields: [taskAssignments.taskId], references: [tasks.id] }),
  agent: one(agents, { fields: [taskAssignments.agentId], references: [agents.id] }),
  session: one(sessions, { fields: [taskAssignments.sessionId], references: [sessions.id] }),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  session: one(sessions, { fields: [messages.sessionId], references: [sessions.id] }),
  agent: one(agents, { fields: [messages.agentId], references: [agents.id] }),
}));

export const anchorMemoryRelations = relations(anchorMemory, ({ one }) => ({
  agent: one(agents, { fields: [anchorMemory.agentId], references: [agents.id] }),
  project: one(projects, { fields: [anchorMemory.projectId], references: [projects.id] }),
}));
