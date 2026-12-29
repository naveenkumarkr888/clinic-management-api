-- The files are kept in UPLOAD_DIR under stored_name. original_name is only used for downloads.
CREATE TABLE IF NOT EXISTS medical_reports (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id    INT UNSIGNED NOT NULL,
  title         VARCHAR(150) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name   VARCHAR(50) NOT NULL,
  mime_type     VARCHAR(50) NOT NULL,
  size_bytes    INT UNSIGNED NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_medical_reports_stored_name (stored_name),
  KEY idx_medical_reports_patient (patient_id),
  CONSTRAINT fk_medical_reports_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
