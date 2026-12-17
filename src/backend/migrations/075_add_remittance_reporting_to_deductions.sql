ALTER TABLE deductions
  ADD COLUMN IF NOT EXISTS include_in_remittance_report BOOLEAN;

UPDATE deductions
SET include_in_remittance_report =
  UPPER(code) <> 'TAX'
  AND (
    LOWER(name) LIKE '%pension%'
    OR LOWER(name) LIKE '%coop%'
    OR LOWER(name) LIKE '%contribution%'
  )
WHERE include_in_remittance_report IS NULL;

ALTER TABLE deductions
  ALTER COLUMN include_in_remittance_report SET DEFAULT FALSE,
  ALTER COLUMN include_in_remittance_report SET NOT NULL;
