-- ============================================================================
-- SEHARGA / Harmonisasi-Harga-6100 (BPS Provinsi Kalimantan Barat)
-- Skema Database Supabase Idempotent (Aman Dijalankan Ulang)
-- Target Project: https://frrxpctbmwprwiyejibg.supabase.co
-- Kompatibel baik untuk project baru maupun project yang sudah punya tabel lama
-- ============================================================================

-- 0. Ekstensi UUID
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tabel Pengguna Wilayah (Admin Provinsi & 14 Admin Kab/Kota)
CREATE TABLE IF NOT EXISTS public.wilayah_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_kabkota text NOT NULL,
  nama_wilayah text NOT NULL,
  role text NOT NULL DEFAULT 'kabkota',
  token_akses text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pastikan semua kolom tersedia jika tabel wilayah_users sudah ada sebelumnya
ALTER TABLE public.wilayah_users ADD COLUMN IF NOT EXISTS kode_kabkota text;
ALTER TABLE public.wilayah_users ADD COLUMN IF NOT EXISTS nama_wilayah text;
ALTER TABLE public.wilayah_users ADD COLUMN IF NOT EXISTS role text DEFAULT 'kabkota';
ALTER TABLE public.wilayah_users ADD COLUMN IF NOT EXISTS token_akses text;
ALTER TABLE public.wilayah_users ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
ALTER TABLE public.wilayah_users ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.wilayah_users ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Constraint unik kode_kabkota (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.wilayah_users'::regclass
      AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%(kode_kabkota)%'
  ) THEN
    ALTER TABLE public.wilayah_users
      ADD CONSTRAINT wilayah_users_kode_kabkota_key UNIQUE (kode_kabkota);
  END IF;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Lewati UNIQUE(kode_kabkota) pada wilayah_users karena ada data duplikat lama.';
END $$;

-- Seed default wilayah_users (ON CONFLICT DO NOTHING agar tidak menimpa sandi yang sudah diubah)
INSERT INTO public.wilayah_users (kode_kabkota, nama_wilayah, role, token_akses, is_active)
VALUES
  ('61.00', 'BPS Provinsi Kalimantan Barat', 'provinsi', 'prov6100', true),
  ('61.71', 'Kota Pontianak', 'kabkota', 'bps6171', true),
  ('61.72', 'Kota Singkawang', 'kabkota', 'bps6172', true),
  ('61.01', 'Kabupaten Sambas', 'kabkota', 'bps6101', true),
  ('61.02', 'Kabupaten Mempawah', 'kabkota', 'bps6102', true),
  ('61.03', 'Kabupaten Sanggau', 'kabkota', 'bps6103', true),
  ('61.04', 'Kabupaten Ketapang', 'kabkota', 'bps6104', true),
  ('61.05', 'Kabupaten Sintang', 'kabkota', 'bps6105', true),
  ('61.06', 'Kabupaten Kapuas Hulu', 'kabkota', 'bps6106', true),
  ('61.07', 'Kabupaten Bengkayang', 'kabkota', 'bps6107', true),
  ('61.08', 'Kabupaten Landak', 'kabkota', 'bps6108', true),
  ('61.09', 'Kabupaten Sekadau', 'kabkota', 'bps6109', true),
  ('61.10', 'Kabupaten Melawi', 'kabkota', 'bps6110', true),
  ('61.11', 'Kabupaten Kayong Utara', 'kabkota', 'bps6111', true),
  ('61.12', 'Kabupaten Kubu Raya', 'kabkota', 'bps6112', true)
ON CONFLICT (kode_kabkota) DO NOTHING;

-- 2. Tabel Master Snapshot Sinkronisasi Lintas Perangkat (wilayah_datasets)
CREATE TABLE IF NOT EXISTS public.wilayah_datasets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_kabkota text NOT NULL,
  dataset_type text NOT NULL CHECK (dataset_type IN ('harmonisasi', 'ihk', 'hpbs')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pastikan semua kolom tersedia jika tabel wilayah_datasets versi lama sudah ada
ALTER TABLE public.wilayah_datasets ADD COLUMN IF NOT EXISTS kode_kabkota text;
ALTER TABLE public.wilayah_datasets ADD COLUMN IF NOT EXISTS dataset_type text;
ALTER TABLE public.wilayah_datasets ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.wilayah_datasets ADD COLUMN IF NOT EXISTS updated_by text;
ALTER TABLE public.wilayah_datasets ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.wilayah_datasets'::regclass
      AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%(kode_kabkota, dataset_type)%'
  ) THEN
    ALTER TABLE public.wilayah_datasets
      ADD CONSTRAINT wilayah_datasets_kode_type_key UNIQUE (kode_kabkota, dataset_type);
  END IF;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Lewati UNIQUE(kode_kabkota, dataset_type) pada wilayah_datasets karena ada data duplikat lama.';
END $$;

CREATE INDEX IF NOT EXISTS idx_wilayah_datasets_type_updated
  ON public.wilayah_datasets (dataset_type, updated_at DESC);

-- 3. Tabel Granular Harmonisasi Transmisi 4 Tingkat Harga (harmonisasi_records)
CREATE TABLE IF NOT EXISTS public.harmonisasi_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id text NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  month_label text NOT NULL,
  commodity_id text NOT NULL,
  commodity_no integer NOT NULL,
  commodity_name text NOT NULL,
  commodity_category text NOT NULL,
  unit text NOT NULL DEFAULT 'kg',
  region_id text NOT NULL,
  region_code text NOT NULL,
  region_name text NOT NULL,
  produsen_desa_status text NOT NULL DEFAULT 'KOSONG',
  konsumen_desa_status text NOT NULL DEFAULT 'KOSONG',
  perdagangan_besar_status text NOT NULL DEFAULT 'KOSONG',
  konsumen_status text NOT NULL DEFAULT 'KOSONG',
  overall_status text NOT NULL DEFAULT 'KOSONG',
  hpg double precision,
  hkd double precision,
  hpb double precision,
  hk double precision,
  catatan text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pastikan semua kolom tersedia jika tabel harmonisasi_records versi lama sudah ada
-- (Solusi error 42703: column "region_code" does not exist)
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS period_id text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS year integer;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS month integer;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS month_label text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS commodity_id text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS commodity_no integer;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS commodity_name text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS commodity_category text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS unit text DEFAULT 'kg';
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS region_id text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS region_code text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS region_name text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS produsen_desa_status text DEFAULT 'KOSONG';
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS konsumen_desa_status text DEFAULT 'KOSONG';
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS perdagangan_besar_status text DEFAULT 'KOSONG';
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS konsumen_status text DEFAULT 'KOSONG';
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS overall_status text DEFAULT 'KOSONG';
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS hpg double precision;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS hkd double precision;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS hpb double precision;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS hk double precision;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS catatan text;
ALTER TABLE public.harmonisasi_records ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.harmonisasi_records'::regclass
      AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%(period_id, commodity_id, region_id)%'
  ) THEN
    ALTER TABLE public.harmonisasi_records
      ADD CONSTRAINT harmonisasi_records_unique_key UNIQUE (period_id, commodity_id, region_id);
  END IF;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Lewati UNIQUE(period_id, commodity_id, region_id) pada harmonisasi_records karena ada data duplikat lama.';
END $$;

CREATE INDEX IF NOT EXISTS idx_harmonisasi_records_period
  ON public.harmonisasi_records (period_id);
CREATE INDEX IF NOT EXISTS idx_harmonisasi_records_region
  ON public.harmonisasi_records (region_code);

-- 4. Tabel Granular IHK Konsumen 5 Kota (ihk_inflasi_records)
CREATE TABLE IF NOT EXISTS public.ihk_inflasi_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id text NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  month_label text NOT NULL,
  city_id text NOT NULL,
  city_code text NOT NULL,
  city_name text NOT NULL,
  commodity_no integer,
  commodity_code text NOT NULL,
  commodity_name text NOT NULL,
  category text NOT NULL,
  unit text,
  ihk_value double precision NOT NULL DEFAULT 0,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pastikan semua kolom tersedia jika tabel ihk_inflasi_records versi lama sudah ada
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS period_id text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS year integer;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS month integer;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS month_label text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS city_id text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS city_code text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS city_name text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS commodity_no integer;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS commodity_code text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS commodity_name text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS unit text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS ihk_value double precision DEFAULT 0;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.ihk_inflasi_records ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ihk_inflasi_records'::regclass
      AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%(period_id, city_code, commodity_code)%'
  ) THEN
    ALTER TABLE public.ihk_inflasi_records
      ADD CONSTRAINT ihk_inflasi_records_unique_key UNIQUE (period_id, city_code, commodity_code);
  END IF;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Lewati UNIQUE(period_id, city_code, commodity_code) pada ihk_inflasi_records karena ada data duplikat lama.';
END $$;

CREATE INDEX IF NOT EXISTS idx_ihk_inflasi_records_period
  ON public.ihk_inflasi_records (period_id);
CREATE INDEX IF NOT EXISTS idx_ihk_inflasi_records_city
  ON public.ihk_inflasi_records (city_code);

-- 5. Tabel Granular Relatif Harga V-HPBS / SHPB 14 Kab/Kota (hpbs_pedagang_records)
CREATE TABLE IF NOT EXISTS public.hpbs_pedagang_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id text NOT NULL,
  period_title text,
  respondent_id text NOT NULL,
  kode_kabkota text NOT NULL,
  kabkota_name text NOT NULL,
  kode_responden text,
  responden_name text NOT NULL,
  kode_komoditas text NOT NULL,
  komoditas_name text NOT NULL,
  kualitas text,
  satuan_standar text DEFAULT 'kg',
  kuesioner text NOT NULL DEFAULT 'V-HPBS.1',
  m1_prev double precision NOT NULL DEFAULT 0,
  m2_prev double precision NOT NULL DEFAULT 0,
  m1_curr double precision NOT NULL DEFAULT 0,
  m2_curr double precision NOT NULL DEFAULT 0,
  geo_prev double precision NOT NULL DEFAULT 0,
  geo_curr double precision NOT NULL DEFAULT 0,
  rh double precision NOT NULL DEFAULT 100,
  status text NOT NULL DEFAULT 'STABIL',
  catatan_m1 text,
  catatan_m2 text,
  is_adjusted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pastikan semua kolom tersedia jika tabel hpbs_pedagang_records versi lama sudah ada
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS period_id text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS period_title text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS respondent_id text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS kode_kabkota text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS kabkota_name text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS kode_responden text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS responden_name text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS kode_komoditas text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS komoditas_name text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS kualitas text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS satuan_standar text DEFAULT 'kg';
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS kuesioner text DEFAULT 'V-HPBS.1';
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS m1_prev double precision DEFAULT 0;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS m2_prev double precision DEFAULT 0;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS m1_curr double precision DEFAULT 0;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS m2_curr double precision DEFAULT 0;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS geo_prev double precision DEFAULT 0;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS geo_curr double precision DEFAULT 0;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS rh double precision DEFAULT 100;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS status text DEFAULT 'STABIL';
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS catatan_m1 text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS catatan_m2 text;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS is_adjusted boolean DEFAULT false;
ALTER TABLE public.hpbs_pedagang_records ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.hpbs_pedagang_records'::regclass
      AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%(period_id, respondent_id, kode_komoditas)%'
  ) THEN
    ALTER TABLE public.hpbs_pedagang_records
      ADD CONSTRAINT hpbs_pedagang_records_unique_key UNIQUE (period_id, respondent_id, kode_komoditas);
  END IF;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Lewati UNIQUE(period_id, respondent_id, kode_komoditas) pada hpbs_pedagang_records karena ada data duplikat lama.';
END $$;

CREATE INDEX IF NOT EXISTS idx_hpbs_pedagang_records_period
  ON public.hpbs_pedagang_records (period_id);
CREATE INDEX IF NOT EXISTS idx_hpbs_pedagang_records_kabkota
  ON public.hpbs_pedagang_records (kode_kabkota);

-- 6. Grants untuk role anon & authenticated
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.wilayah_users,
  public.wilayah_datasets,
  public.harmonisasi_records,
  public.ihk_inflasi_records,
  public.hpbs_pedagang_records
TO anon, authenticated;

-- 7. Row Level Security (RLS) & Policies (Idempotent)
-- Catatan: Aplikasi ini memakai autentikasi tabel kustom `wilayah_users` (bukan Supabase Auth JWT),
-- sehingga frontend memerlukan akses baca/tulis pada role anon & authenticated agar tidak terkena HTTP 401/403.
-- Jika ke depannya bermigrasi ke Supabase Auth, perketat policy menggunakan auth.uid() / JWT claims.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'wilayah_users',
    'wilayah_datasets',
    'harmonisasi_records',
    'ihk_inflasi_records',
    'hpbs_pedagang_records'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS "allow_select_all" ON public.%I;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "allow_insert_all" ON public.%I;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "allow_update_all" ON public.%I;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "allow_delete_all" ON public.%I;', tbl);

    EXECUTE format(
      'CREATE POLICY "allow_select_all" ON public.%I FOR SELECT TO anon, authenticated USING (true);',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY "allow_insert_all" ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (true);',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY "allow_update_all" ON public.%I FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY "allow_delete_all" ON public.%I FOR DELETE TO anon, authenticated USING (true);',
      tbl
    );
  END LOOP;
END $$;

-- 8. Daftarkan tabel wilayah_datasets ke publikasi Supabase Realtime (Idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'wilayah_datasets'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.wilayah_datasets;
    END IF;
  END IF;
END $$;

-- 9. Tingkatkan statement_timeout untuk mencegah HTTP 500 / Kode 57014 pada batch sinkronisasi besar
DO $$
BEGIN
  ALTER ROLE anon SET statement_timeout = '30s';
  ALTER ROLE authenticated SET statement_timeout = '30s';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Lewati ALTER ROLE statement_timeout karena hak akses terbatas.';
END $$;

-- 10. Refresh schema & config cache PostgREST
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
