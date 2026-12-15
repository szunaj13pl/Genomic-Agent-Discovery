// Annotation database schema (moved out of build-database.sh so the importers and tests share it).
import Database from "better-sqlite3";

export function createSchema(path) {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('cache_size = -64000'); // 64MB cache
  
  // ---------------------------------------------------------------
  // ClinVar: Clinical variant interpretations
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS clinvar (
      variation_id     INTEGER PRIMARY KEY,
      rsid             TEXT,
      gene             TEXT,
      chromosome       TEXT,
      position         INTEGER,
      ref_allele       TEXT,
      alt_allele       TEXT,
      clinical_significance TEXT,
      review_status    TEXT,
      condition        TEXT,
      last_evaluated   TEXT,
      origin           TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_clinvar_rsid ON clinvar (rsid);
    CREATE INDEX IF NOT EXISTS idx_clinvar_gene ON clinvar (gene);
    CREATE INDEX IF NOT EXISTS idx_clinvar_chr_pos ON clinvar (chromosome, position);
    CREATE INDEX IF NOT EXISTS idx_clinvar_significance ON clinvar (clinical_significance);
  `);
  
  // ---------------------------------------------------------------
  // GWAS Catalog: Genome-wide association study results
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS gwas (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      rsid             TEXT,
      gene             TEXT,
      chromosome       TEXT,
      position         INTEGER,
      trait             TEXT,
      p_value          REAL,
      odds_ratio       REAL,
      beta             REAL,
      ci_lower         REAL,
      ci_upper         REAL,
      risk_allele      TEXT,
      study_accession  TEXT,
      pubmed_id        TEXT,
      sample_size      INTEGER,
      ancestry         TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_gwas_rsid ON gwas (rsid);
    CREATE INDEX IF NOT EXISTS idx_gwas_gene ON gwas (gene);
    CREATE INDEX IF NOT EXISTS idx_gwas_trait ON gwas (trait);
    CREATE INDEX IF NOT EXISTS idx_gwas_chr_pos ON gwas (chromosome, position);
  `);
  
  // ---------------------------------------------------------------
  // CPIC: Pharmacogenomics drug dosing guidelines
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS cpic_alleles (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      gene             TEXT NOT NULL,
      allele           TEXT NOT NULL,
      function         TEXT,
      activity_score   REAL,
      defining_rsids   TEXT,
      frequency_eur    REAL,
      frequency_afr    REAL,
      frequency_eas    REAL,
      frequency_sas    REAL,
      frequency_amr    REAL
    );
    CREATE INDEX IF NOT EXISTS idx_cpic_alleles_gene ON cpic_alleles (gene);
  
    CREATE TABLE IF NOT EXISTS cpic_recommendations (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      gene             TEXT NOT NULL,
      drug             TEXT NOT NULL,
      phenotype        TEXT,
      activity_score   TEXT,
      recommendation   TEXT,
      strength         TEXT,
      cpic_level       TEXT,
      guideline_url    TEXT,
      last_updated     TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_cpic_rec_gene ON cpic_recommendations (gene);
    CREATE INDEX IF NOT EXISTS idx_cpic_rec_drug ON cpic_recommendations (drug);
  `);
  
  // ---------------------------------------------------------------
  // AlphaMissense: DeepMind pathogenicity predictions
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS alphamissense (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      chromosome       TEXT NOT NULL,
      position         INTEGER NOT NULL,
      ref_allele       TEXT NOT NULL,
      alt_allele       TEXT NOT NULL,
      gene             TEXT,
      transcript       TEXT,
      protein_change   TEXT,
      score            REAL NOT NULL,
      classification   TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_am_chr_pos ON alphamissense (chromosome, position);
    CREATE INDEX IF NOT EXISTS idx_am_gene ON alphamissense (gene);
  `);
  
  // ---------------------------------------------------------------
  // CADD: Combined Annotation Dependent Depletion scores
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS cadd (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      chromosome       TEXT NOT NULL,
      position         INTEGER NOT NULL,
      ref_allele       TEXT NOT NULL,
      alt_allele       TEXT NOT NULL,
      raw_score        REAL,
      phred_score      REAL
    );
    CREATE INDEX IF NOT EXISTS idx_cadd_chr_pos ON cadd (chromosome, position);
  `);
  
  // ---------------------------------------------------------------
  // gnomAD: Population allele frequencies
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS gnomad (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      rsid             TEXT,
      chromosome       TEXT NOT NULL,
      position         INTEGER NOT NULL,
      ref_allele       TEXT NOT NULL,
      alt_allele       TEXT NOT NULL,
      gene             TEXT,
      af_total         REAL,
      af_eur           REAL,
      af_afr           REAL,
      af_eas           REAL,
      af_sas           REAL,
      af_amr           REAL,
      af_mid           REAL,
      homozygote_count INTEGER,
      filter_status    TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_gnomad_rsid ON gnomad (rsid);
    CREATE INDEX IF NOT EXISTS idx_gnomad_chr_pos ON gnomad (chromosome, position);
    CREATE INDEX IF NOT EXISTS idx_gnomad_gene ON gnomad (gene);
  `);
  
  // ---------------------------------------------------------------
  // HPO: Human Phenotype Ontology gene associations
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS hpo (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      gene             TEXT NOT NULL,
      gene_id          TEXT,
      hpo_id           TEXT NOT NULL,
      hpo_name         TEXT,
      disease_id       TEXT,
      disease_name     TEXT,
      frequency        TEXT,
      source           TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_hpo_gene ON hpo (gene);
    CREATE INDEX IF NOT EXISTS idx_hpo_id ON hpo (hpo_id);
    CREATE INDEX IF NOT EXISTS idx_hpo_disease ON hpo (disease_id);
  `);
  
  // ---------------------------------------------------------------
  // DisGeNET: Disease-gene associations
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS disgenet (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      gene             TEXT NOT NULL,
      gene_id          TEXT,
      disease_id       TEXT NOT NULL,
      disease_name     TEXT,
      score            REAL,
      evidence_index   REAL,
      source           TEXT,
      pmid             TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_disgenet_gene ON disgenet (gene);
    CREATE INDEX IF NOT EXISTS idx_disgenet_disease ON disgenet (disease_id);
  `);
  
  // ---------------------------------------------------------------
  // CIViC: Clinical Interpretation of Variants in Cancer
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS civic (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      gene             TEXT NOT NULL,
      variant          TEXT,
      rsid             TEXT,
      disease          TEXT,
      drugs            TEXT,
      evidence_type    TEXT,
      evidence_level   TEXT,
      evidence_direction TEXT,
      clinical_significance TEXT,
      rating           INTEGER,
      source_url       TEXT,
      pubmed_id        TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_civic_gene ON civic (gene);
    CREATE INDEX IF NOT EXISTS idx_civic_rsid ON civic (rsid);
    CREATE INDEX IF NOT EXISTS idx_civic_disease ON civic (disease);
  `);
  
  // ---------------------------------------------------------------
  // PharmGKB: Pharmacogenomics Knowledge Base
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS pharmgkb (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      gene             TEXT NOT NULL,
      rsid             TEXT,
      drug             TEXT,
      phenotype        TEXT,
      significance     TEXT,
      evidence_level   TEXT,
      annotation_text  TEXT,
      source_url       TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pharmgkb_gene ON pharmgkb (gene);
    CREATE INDEX IF NOT EXISTS idx_pharmgkb_rsid ON pharmgkb (rsid);
    CREATE INDEX IF NOT EXISTS idx_pharmgkb_drug ON pharmgkb (drug);
  `);
  
  // ---------------------------------------------------------------
  // Orphanet: Rare disease gene associations
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS orphanet (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      gene             TEXT NOT NULL,
      gene_id          TEXT,
      orpha_code       TEXT NOT NULL,
      disease_name     TEXT,
      association_type TEXT,
      status           TEXT,
      source           TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_orphanet_gene ON orphanet (gene);
    CREATE INDEX IF NOT EXISTS idx_orphanet_orpha ON orphanet (orpha_code);
  `);
  
  // ---------------------------------------------------------------
  // SNPedia: Community-curated SNP annotations
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS snpedia (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      rsid             TEXT NOT NULL,
      magnitude        REAL,
      repute           TEXT,
      summary          TEXT,
      genotype         TEXT,
      genotype_summary TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_snpedia_rsid ON snpedia (rsid);
  `);
  
  // ---------------------------------------------------------------
  // Gene info: Quick gene lookup table
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS gene_info (
      gene_symbol      TEXT PRIMARY KEY,
      gene_id          TEXT,
      full_name        TEXT,
      chromosome       TEXT,
      start_pos        INTEGER,
      end_pos          INTEGER,
      strand           TEXT,
      gene_type        TEXT,
      summary          TEXT
    );
  `);
  
  // ---------------------------------------------------------------
  // Build metadata: Track what was built and when
  // ---------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS build_metadata (
      source           TEXT PRIMARY KEY,
      version          TEXT,
      row_count        INTEGER,
      built_at         TEXT,
      download_url     TEXT,
      checksum         TEXT
    );
  `);
  db.close();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createSchema(process.argv[2]);
  console.log("  [OK]    Database schema initialized");
}
