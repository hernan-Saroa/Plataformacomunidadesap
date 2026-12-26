BEGIN;

ALTER TABLE certification.additional_certificate_requests
  ADD COLUMN IF NOT EXISTS verification_token uuid,
  ADD COLUMN IF NOT EXISTS issued_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS additional_certificate_token
  ON certification.additional_certificate_requests(verification_token)
  WHERE verification_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS certification.additional_certificate_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES certification.additional_certificate_requests(id),
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS additional_verifications_by_request
  ON certification.additional_certificate_verifications(request_id, verified_at DESC, id DESC);

COMMIT;
