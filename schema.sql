-- Finance Tracker schema for TiDB / MySQL. Run once in TiDB Cloud's SQL Editor
-- or with any MySQL client pointed at your connection string.

DROP TABLE IF EXISTS transactions;
DROP TABLE IF EXISTS budgets;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  first_name    VARCHAR(100) NOT NULL,
  last_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY users_email_lower_idx ((LOWER(email)))
);

CREATE TABLE transactions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  amount      DECIMAL(12,2) NOT NULL,
  type        ENUM('income','expense') NOT NULL,
  category    VARCHAR(60) NOT NULL,
  note        VARCHAR(255) DEFAULT NULL,
  occurred_on DATE NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tx_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  KEY tx_user_date (user_id, occurred_on),
  KEY tx_user_type (user_id, type)
);

CREATE TABLE budgets (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  user_id  INT NOT NULL,
  category VARCHAR(60) NOT NULL,
  amount   DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_budget_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  -- One budget per category per user. This is what lets the upsert use
  -- INSERT ... ON DUPLICATE KEY UPDATE instead of stacking duplicate rows.
  UNIQUE KEY budget_user_category (user_id, category)
);

SELECT 'Schema ready. Tables: users, transactions, budgets.' AS status;
