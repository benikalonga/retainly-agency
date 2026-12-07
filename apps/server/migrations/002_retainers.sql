-- Retainers: monthly hour banks, tickets, work logs and month statements. Money in minor units.

CREATE TABLE IF NOT EXISTS retainers (
  client_code VARCHAR(32) NOT NULL PRIMARY KEY,
  monthly_minutes INT UNSIGNED NOT NULL,
  rollover_cap_pct TINYINT UNSIGNED NOT NULL,
  overage_rate BIGINT NOT NULL CHECK (overage_rate > 0),
  increment_minutes TINYINT UNSIGNED NOT NULL,
  start_month CHAR(7) NOT NULL,
  rollover_balance INT UNSIGNED NOT NULL DEFAULT 0,
  last_closed_month CHAR(7) NULL,
  created_by VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tickets (
  id CHAR(36) NOT NULL PRIMARY KEY,
  client_code VARCHAR(32) NOT NULL,
  ref VARCHAR(32) NOT NULL,
  priority CHAR(2) NOT NULL,
  summary VARCHAR(140) NOT NULL,
  status ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
  opened_at DATETIME(3) NOT NULL,
  due_at DATETIME(3) NOT NULL,
  first_response_at DATETIME(3) NULL,
  resolved_at DATETIME(3) NULL,
  logged_minutes INT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_ticket_ref (client_code, ref),
  CONSTRAINT fk_ticket_retainer FOREIGN KEY (client_code) REFERENCES retainers (client_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS work_logs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  ticket_id CHAR(36) NOT NULL,
  client_code VARCHAR(32) NOT NULL,
  staff_code VARCHAR(64) NOT NULL,
  worked_on DATE NOT NULL,
  raw_minutes SMALLINT UNSIGNED NOT NULL,
  billed_minutes SMALLINT UNSIGNED NOT NULL,
  note VARCHAR(200) NOT NULL DEFAULT '',
  CONSTRAINT fk_log_ticket FOREIGN KEY (ticket_id) REFERENCES tickets (id),
  KEY idx_log_client_day (client_code, worked_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One immutable statement per client and month; the overage becomes an invoice line.
CREATE TABLE IF NOT EXISTS month_statements (
  client_code VARCHAR(32) NOT NULL,
  month CHAR(7) NOT NULL,
  rollover_in INT UNSIGNED NOT NULL,
  available_minutes INT UNSIGNED NOT NULL,
  used_minutes INT UNSIGNED NOT NULL,
  overage_minutes INT UNSIGNED NOT NULL,
  overage_amount BIGINT NOT NULL,
  rollover_out INT UNSIGNED NOT NULL,
  expired_minutes INT UNSIGNED NOT NULL,
  closed_by VARCHAR(64) NOT NULL,
  closed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (client_code, month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
