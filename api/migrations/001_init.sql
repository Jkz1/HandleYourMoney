CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE accounts (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  type            TEXT NOT NULL CHECK (type IN ('cash','bank','ewallet','credit','investment','other')),
  initial_balance BIGINT NOT NULL DEFAULT 0,
  color           TEXT NOT NULL DEFAULT '#3b82f6',
  archived        BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE TABLE categories (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('income','expense')),
  color      TEXT NOT NULL DEFAULT '#64748b',
  icon       TEXT NOT NULL DEFAULT '📦',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, name)
);

CREATE TABLE recurring (
  id             BIGSERIAL PRIMARY KEY,
  user_id        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('income','expense','transfer')),
  amount         BIGINT NOT NULL CHECK (amount > 0),
  account_id     BIGINT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  to_account_id  BIGINT REFERENCES accounts(id) ON DELETE RESTRICT,
  category_id    BIGINT REFERENCES categories(id) ON DELETE SET NULL,
  note           TEXT NOT NULL DEFAULT '',
  frequency      TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly','yearly')),
  interval_n     INT NOT NULL DEFAULT 1 CHECK (interval_n >= 1 AND interval_n <= 365),
  start_date     DATE NOT NULL,
  next_date      DATE NOT NULL,
  end_date       DATE,
  auto_post      BOOLEAN NOT NULL DEFAULT true,
  active         BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX recurring_due_idx ON recurring(active, next_date);

CREATE TABLE transactions (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('income','expense','transfer')),
  amount        BIGINT NOT NULL CHECK (amount > 0),
  date          DATE NOT NULL,
  note          TEXT NOT NULL DEFAULT '',
  tags          TEXT[] NOT NULL DEFAULT '{}',
  account_id    BIGINT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  to_account_id BIGINT REFERENCES accounts(id) ON DELETE RESTRICT,
  category_id   BIGINT REFERENCES categories(id) ON DELETE SET NULL,
  recurring_id  BIGINT REFERENCES recurring(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'transfer' AND to_account_id IS NOT NULL AND to_account_id <> account_id AND category_id IS NULL)
      OR (kind <> 'transfer' AND to_account_id IS NULL))
);
CREATE INDEX tx_user_date_idx ON transactions(user_id, date DESC, id DESC);
CREATE INDEX tx_account_idx ON transactions(account_id);
CREATE INDEX tx_to_account_idx ON transactions(to_account_id);
CREATE INDEX tx_category_idx ON transactions(category_id);

CREATE TABLE budgets (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  period      CHAR(7) NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount      BIGINT NOT NULL CHECK (amount > 0),
  UNIQUE (user_id, category_id, period)
);

CREATE TABLE goals (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  target_amount BIGINT NOT NULL CHECK (target_amount > 0),
  deadline      DATE,
  color         TEXT NOT NULL DEFAULT '#10b981',
  icon          TEXT NOT NULL DEFAULT '🎯',
  note          TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE goal_contributions (
  id      BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id BIGINT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  amount  BIGINT NOT NULL CHECK (amount <> 0),
  date    DATE NOT NULL,
  note    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX goal_contrib_idx ON goal_contributions(goal_id);

CREATE TABLE debts (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('debt','receivable')),
  person     TEXT NOT NULL,
  principal  BIGINT NOT NULL CHECK (principal > 0),
  date       DATE NOT NULL,
  due_date   DATE,
  note       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE debt_payments (
  id      BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  debt_id BIGINT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
  amount  BIGINT NOT NULL CHECK (amount > 0),
  date    DATE NOT NULL,
  note    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX debt_pay_idx ON debt_payments(debt_id);
