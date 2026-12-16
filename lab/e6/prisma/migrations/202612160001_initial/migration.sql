CREATE TABLE Bundle (
  id VARCHAR(40) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE `Show` (
  id VARCHAR(40) PRIMARY KEY,
  bundleId VARCHAR(40) NOT NULL,
  label VARCHAR(120) NOT NULL,
  team VARCHAR(20) NOT NULL,
  priceCents INT NULL,
  state VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  revision INT NOT NULL DEFAULT 1,
  CONSTRAINT show_bundle_fk FOREIGN KEY (bundleId) REFERENCES Bundle(id),
  CONSTRAINT show_state_ck CHECK (state IN ('OPEN','CLOSED','VOID')),
  INDEX Show_team_state_id_idx (team,state,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE Access (
  actor VARCHAR(30) NOT NULL,
  team VARCHAR(20) NOT NULL,
  PRIMARY KEY (actor,team),
  INDEX Access_team_idx (team)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE Party (
  id VARCHAR(30) PRIMARY KEY,
  label VARCHAR(80) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE Obligation (
  id VARCHAR(40) PRIMARY KEY,
  showId VARCHAR(40) NOT NULL,
  book VARCHAR(20) NOT NULL,
  kind VARCHAR(20) NOT NULL,
  creditorId VARCHAR(30) NOT NULL,
  cents INT NOT NULL,
  CONSTRAINT obligation_show_fk FOREIGN KEY (showId) REFERENCES `Show`(id),
  CONSTRAINT obligation_party_fk FOREIGN KEY (creditorId) REFERENCES Party(id),
  CONSTRAINT obligation_cents_ck CHECK (cents > 0),
  CONSTRAINT obligation_book_ck CHECK (book IN ('NINE','EXTERNAL'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE Payment (
  intent VARCHAR(50) PRIMARY KEY,
  obligationId VARCHAR(40) NOT NULL,
  recipientId VARCHAR(30) NULL,
  freeName VARCHAR(80) NULL,
  cents INT NOT NULL,
  CONSTRAINT payment_obligation_fk FOREIGN KEY (obligationId) REFERENCES Obligation(id),
  CONSTRAINT payment_party_fk FOREIGN KEY (recipientId) REFERENCES Party(id),
  CONSTRAINT payment_cents_ck CHECK (cents > 0),
  CONSTRAINT payment_recipient_ck CHECK ((recipientId IS NULL) <> (freeName IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE Snapshot (
  showId VARCHAR(40) NOT NULL,
  version INT NOT NULL,
  data JSON NOT NULL,
  PRIMARY KEY (showId,version),
  CONSTRAINT snapshot_show_fk FOREIGN KEY (showId) REFERENCES `Show`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE Outbox (
  id VARCHAR(80) PRIMARY KEY,
  showId VARCHAR(40) NOT NULL,
  actor VARCHAR(30) NOT NULL,
  revision INT NOT NULL,
  channel VARCHAR(12) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'READY',
  attempts INT NOT NULL DEFAULT 0,
  retryAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT outbox_show_fk FOREIGN KEY (showId) REFERENCES `Show`(id),
  INDEX Outbox_status_retryAt_id_idx (status,retryAt,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE MockReceipt (
  id VARCHAR(80) PRIMARY KEY,
  channel VARCHAR(12) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE Document (
  showId VARCHAR(40) NOT NULL,
  kind VARCHAR(20) NOT NULL,
  version INT NOT NULL,
  hash CHAR(64) NOT NULL,
  bytes INT NOT NULL,
  draft JSON NOT NULL,
  PRIMARY KEY (showId,kind,version),
  CONSTRAINT document_show_fk FOREIGN KEY (showId) REFERENCES `Show`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE ImportRecord (
  hash CHAR(64) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
