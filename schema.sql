PRAGMA foreign_keys = OFF;
DROP TABLE IF EXISTS orgs; DROP TABLE IF EXISTS users; DROP TABLE IF EXISTS sessions; DROP TABLE IF EXISTS teams;
DROP TABLE IF EXISTS virtual_numbers; DROP TABLE IF EXISTS dispositions; DROP TABLE IF EXISTS lead_stages; DROP TABLE IF EXISTS lead_sources;
DROP TABLE IF EXISTS leads; DROP TABLE IF EXISTS lead_notes; DROP TABLE IF EXISTS campaigns; DROP TABLE IF EXISTS campaign_agents;
DROP TABLE IF EXISTS campaign_contacts; DROP TABLE IF EXISTS calls; DROP TABLE IF EXISTS blocked_numbers; DROP TABLE IF EXISTS tasks;
DROP TABLE IF EXISTS notifications; DROP TABLE IF EXISTS break_reasons; DROP TABLE IF EXISTS org_documents;

CREATE TABLE orgs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, parent_id INTEGER, type TEXT NOT NULL DEFAULT 'organization',
  name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', brand_color TEXT DEFAULT '#0f9d8a',
  kyc_status TEXT NOT NULL DEFAULT 'pending', enforce_hours INTEGER NOT NULL DEFAULT 1,
  record_calls INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL);
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, team_id INTEGER, name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'agent',
  status TEXT NOT NULL DEFAULT 'active', presence TEXT NOT NULL DEFAULT 'offline', break_reason TEXT,
  extension TEXT, phone TEXT, timezone TEXT DEFAULT 'Asia/Dubai', avatar_color TEXT DEFAULT '#0f9d8a',
  ringtone TEXT DEFAULT 'classic', auto_answer INTEGER DEFAULT 0, show_recordings INTEGER DEFAULT 1,
  lang TEXT DEFAULT 'en', last_heartbeat TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, ua TEXT, ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), last_seen TEXT NOT NULL DEFAULT (datetime('now')), logged_out_at TEXT
);
CREATE TABLE virtual_numbers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, number TEXT NOT NULL, label TEXT,
  type TEXT DEFAULT 'local', status TEXT DEFAULT 'active', team_id INTEGER, compliance_blocked INTEGER DEFAULT 0,
  trade_licence_ref TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE dispositions (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT DEFAULT 'neutral');
CREATE TABLE lead_stages (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0);
CREATE TABLE lead_sources (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL);
CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, company TEXT,
  stage_id INTEGER, source_id INTEGER, owner_id INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE lead_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL, user_id INTEGER NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'draft', number_id INTEGER, created_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE campaign_agents (campaign_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (campaign_id, user_id));
CREATE TABLE campaign_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id INTEGER NOT NULL, name TEXT, phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, last_called_at TEXT
);
CREATE TABLE calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, user_id INTEGER, contact_name TEXT, party TEXT NOT NULL,
  direction TEXT NOT NULL, call_type TEXT NOT NULL DEFAULT 'manual', virtual_number TEXT, status TEXT NOT NULL DEFAULT 'in_progress',
  disposition TEXT, notes TEXT, talk_seconds INTEGER NOT NULL DEFAULT 0, disconnected_by TEXT, hangup_cause TEXT, block_reason TEXT,
  recording_key TEXT, recording_notice INTEGER DEFAULT 1, campaign_id INTEGER, lead_id INTEGER, campaign_contact_id INTEGER,
  started_at TEXT NOT NULL DEFAULT (datetime('now')), ended_at TEXT
);
CREATE TABLE blocked_numbers (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, phone TEXT NOT NULL, reason TEXT, source TEXT NOT NULL DEFAULT 'internal', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, user_id INTEGER NOT NULL, title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'call', due_at TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, lead_id INTEGER
);
CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT, body TEXT, read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE break_reasons (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL);
CREATE TABLE org_documents (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL, r2_key TEXT NOT NULL, size INTEGER, uploaded_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE INDEX idx_calls_org_started ON calls(org_id, started_at);
CREATE INDEX idx_calls_user ON calls(user_id, started_at);
CREATE INDEX idx_calls_party ON calls(party, started_at);
CREATE INDEX idx_leads_org ON leads(org_id);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_blocked_phone ON blocked_numbers(phone);
