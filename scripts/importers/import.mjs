// GENOM: imports one downloaded source into the annotation database and records it in build_metadata.
// CLI: node import.mjs <source> <db_path> <download_url> <version> <input...>   ("-" reads stdin)
import Database from "better-sqlite3";
import { createReadStream, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

/** Open downloads enabled by default. Off: gnomad, alphamissense (size), cadd, disgenet, snpedia, pharmgkb (license check pending). */
export const ENABLED_SOURCES = ["clinvar", "gwas", "cpic", "civic", "hpo", "orphanet"];

const num = (s) => { const n = Number(String(s ?? "").replace(/,/g, "")); return s === "" || s == null || !Number.isFinite(n) ? null : n; };
const str = (s) => (s == null || s === "" || s === "-" || s === "na" || s === "NR" ? null : s);

// ---- line parsers: (fields, header index) -> row or null --------------------------------------------
const clinvar = {
  table: "clinvar",
  cols: ["variation_id", "rsid", "gene", "chromosome", "position", "ref_allele", "alt_allele", "clinical_significance", "review_status", "condition", "last_evaluated", "origin"],
  // A variant appears once per assembly. Keep one row per VariationID with the GRCh37 position (consumer chips are GRCh37).
  sql: (cols) => `INSERT INTO clinvar (${cols}) VALUES (${cols.map((c) => "@" + c)}) ON CONFLICT(variation_id) DO UPDATE SET
    chromosome = excluded.chromosome, position = excluded.position, ref_allele = excluded.ref_allele, alt_allele = excluded.alt_allele
    WHERE @assembly = 'GRCh37'`,
  row(f, h) {
    const rs = f[h["RS# (dbSNP)"]];
    if (!rs || rs === "-1") return null;
    return {
      variation_id: num(f[h.VariationID]), rsid: "rs" + rs, gene: str(f[h.GeneSymbol]), chromosome: str(f[h.Chromosome]),
      position: num(f[h.PositionVCF]) ?? num(f[h.Start]), ref_allele: str(f[h.ReferenceAlleleVCF]), alt_allele: str(f[h.AlternateAlleleVCF]),
      clinical_significance: str(f[h.ClinicalSignificance]), review_status: str(f[h.ReviewStatus]), condition: str(f[h.PhenotypeList]),
      last_evaluated: str(f[h.LastEvaluated]), origin: str(f[h.OriginSimple]), assembly: f[h.Assembly],
    };
  },
};

const gwas = {
  table: "gwas",
  cols: ["rsid", "gene", "chromosome", "position", "trait", "p_value", "odds_ratio", "beta", "ci_lower", "ci_upper", "risk_allele", "study_accession", "pubmed_id", "sample_size", "ancestry"],
  row(f, h) {
    const rsid = f[h.SNPS];
    if (!/^rs\d+$/.test(rsid ?? "")) return null; // haplotypes, interactions and positional ids are skipped
    const ciText = f[h["95% CI (TEXT)"]] ?? "";
    const isBeta = /increase|decrease/i.test(ciText);
    const ci = ciText.match(/\[(-?[\d.]+)\s*-\s*(-?[\d.]+)\]/);
    const effect = num(f[h["OR or BETA"]]);
    const risk = (f[h["STRONGEST SNP-RISK ALLELE"]] ?? "").split("-").pop();
    const sizes = (f[h["INITIAL SAMPLE SIZE"]] ?? "").match(/\d[\d,]*/g) ?? [];
    return {
      rsid, gene: str(f[h.MAPPED_GENE]), chromosome: str(f[h.CHR_ID]), position: num(f[h.CHR_POS]), trait: str(f[h["DISEASE/TRAIT"]]),
      p_value: num(f[h["P-VALUE"]]), odds_ratio: isBeta ? null : effect, beta: isBeta ? effect : null,
      ci_lower: ci ? Number(ci[1]) : null, ci_upper: ci ? Number(ci[2]) : null,
      risk_allele: /^[ACGT]+$/.test(risk) ? risk : null, study_accession: str(f[h["STUDY ACCESSION"]]), pubmed_id: str(f[h.PUBMEDID]),
      sample_size: sizes.length ? sizes.reduce((n, s) => n + Number(s.replace(/,/g, "")), 0) : null, ancestry: null,
    };
  },
};

const civic = {
  table: "civic",
  cols: ["gene", "variant", "rsid", "disease", "drugs", "evidence_type", "evidence_level", "evidence_direction", "clinical_significance", "rating", "source_url", "pubmed_id"],
  row(f, h) {
    // ponytail: gene = first token of the molecular profile; multi-gene profiles keep only the first gene.
    const [gene, ...rest] = (f[h.molecular_profile] ?? "").split(" ");
    if (!gene) return null;
    return {
      gene, variant: rest.join(" ") || null, rsid: null, disease: str(f[h.disease]), drugs: str(f[h.therapies]),
      evidence_type: str(f[h.evidence_type]), evidence_level: str(f[h.evidence_level]), evidence_direction: str(f[h.evidence_direction]),
      clinical_significance: str(f[h.significance]), rating: num(f[h.rating]), source_url: str(f[h.evidence_civic_url]),
      pubmed_id: f[h.source_type] === "PubMed" ? str(f[h.citation_id]) : null,
    };
  },
};

const hpo = {
  table: "hpo",
  cols: ["gene", "gene_id", "hpo_id", "hpo_name", "disease_id", "disease_name", "frequency", "source"],
  row(f, h) {
    if (!f[h.gene_symbol] || !f[h.hpo_id]) return null;
    return {
      gene: f[h.gene_symbol], gene_id: str(f[h.ncbi_gene_id]), hpo_id: f[h.hpo_id], hpo_name: str(f[h.hpo_name]),
      disease_id: str(f[h.disease_id]), disease_name: null, frequency: str(f[h.frequency]), source: "HPO genes_to_phenotype",
    };
  },
};

// ---- whole-file parsers --------------------------------------------------------------------------------
const xml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const tag = (block, name) => { const m = block.match(new RegExp("<" + name + "(?: [^>]*)?>([^<]*)</" + name + ">")); return m ? xml(m[1].trim()) : null; };

/** Orphanet product 6 (en_product6.xml): disorder-gene associations. */
export function orphanetRows(text) {
  const rows = [];
  for (const d of text.split("<Disorder ").slice(1)) {
    const code = tag(d, "OrphaCode");
    const name = tag(d.split("<DisorderGeneAssociationList")[0], "Name");
    for (const a of d.split("<DisorderGeneAssociation>").slice(1)) {
      const gene = a.split("</Gene>")[0];
      const hgnc = gene.match(/<Source>HGNC<\/Source>\s*<Reference>([^<]+)<\/Reference>/);
      const typ = a.split("<DisorderGeneAssociationType")[1] ?? "";
      const st = a.split("<DisorderGeneAssociationStatus")[1] ?? "";
      const symbol = tag(gene, "Symbol");
      if (!symbol || !code) continue;
      rows.push({ gene: symbol, gene_id: hgnc ? hgnc[1] : null, orpha_code: code, disease_name: name,
        association_type: tag(typ, "Name"), status: tag(st, "Name"), source: "Orphanet product 6" });
    }
  }
  return rows;
}

const FREQ = { eur: ["European"], afr: ["Sub-Saharan African", "African American/Afro-Caribbean"], eas: ["East Asian"], sas: ["Central/South Asian"], amr: ["Latino"] };

/** CPIC API: allele (function, frequencies) joined with allele_definition (defining rsIDs). */
export function cpicAlleleRows(alleles, definitions) {
  const defs = new Map(definitions.map((d) => [d.genesymbol + "\t" + d.name,
    [...new Set((d.allele_location_value ?? []).map((v) => v.sequence_location?.dbsnpid).filter(Boolean))].join(",")]));
  return alleles.map((a) => {
    const fr = a.frequency ?? {};
    const pick = (keys) => { for (const k of keys) if (typeof fr[k] === "number") return fr[k]; return null; };
    return {
      gene: a.genesymbol, allele: a.name, function: a.clinicalfunctionalstatus ?? null, activity_score: num(a.activityvalue),
      defining_rsids: defs.get(a.genesymbol + "\t" + a.name) || null,
      frequency_eur: pick(FREQ.eur), frequency_afr: pick(FREQ.afr), frequency_eas: pick(FREQ.eas), frequency_sas: pick(FREQ.sas), frequency_amr: pick(FREQ.amr),
    };
  });
}

/** CPIC API recommendation: one row per gene in the lookup key. */
export function cpicRecommendationRows(recs) {
  return recs.flatMap((r) => Object.keys(r.lookupkey ?? {}).map((gene) => ({
    gene, drug: r.drug?.name ?? "unknown", phenotype: r.phenotypes?.[gene] ?? null, activity_score: r.activityscore?.[gene] ?? null,
    recommendation: r.drugrecommendation ?? null, strength: r.classification ?? null, cpic_level: null,
    guideline_url: r.guideline?.url ?? null, last_updated: null,
  })));
}

const ALLELE_COLS = ["gene", "allele", "function", "activity_score", "defining_rsids", "frequency_eur", "frequency_afr", "frequency_eas", "frequency_sas", "frequency_amr"];
const REC_COLS = ["gene", "drug", "phenotype", "activity_score", "recommendation", "strength", "cpic_level", "guideline_url", "last_updated"];
const insertSql = (table, cols) => `INSERT INTO ${table} (${cols}) VALUES (${cols.map((c) => "@" + c)})`;

async function* lines(path) {
  const rl = createInterface({ input: path === "-" ? process.stdin : createReadStream(path), crlfDelay: Infinity });
  yield* rl;
}

/** Imports a source from its downloaded files. Returns the row count; throws when the source yields 0 rows. */
export async function importSource(dbPath, source, inputs, meta) {
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = OFF");
  try {
    let count = 0;
    const tsv = { clinvar, gwas, civic, hpo }[source];
    if (tsv) {
      db.exec("DELETE FROM " + tsv.table);
      const ins = db.prepare(tsv.sql ? tsv.sql(tsv.cols) : insertSql(tsv.table, tsv.cols));
      let h = null, batch = [];
      const flush = db.transaction((rows) => { for (const r of rows) ins.run(r); });
      for await (const line of lines(inputs[0])) {
        if (!line) continue;
        const f = line.split("\t");
        if (!h) { h = Object.fromEntries(f.map((name, i) => [name.replace(/^#/, ""), i])); continue; }
        const row = tsv.row(f, h);
        if (row) batch.push(row);
        if (batch.length >= 5000) { flush(batch); batch = []; }
      }
      flush(batch);
      count = db.prepare("SELECT count(*) c FROM " + tsv.table).get().c;
    } else if (source === "orphanet") {
      const rows = orphanetRows(readFileSync(inputs[0], "utf8"));
      db.exec("DELETE FROM orphanet");
      const ins = db.prepare(insertSql("orphanet", ["gene", "gene_id", "orpha_code", "disease_name", "association_type", "status", "source"]));
      db.transaction(() => { for (const r of rows) ins.run(r); })();
      count = rows.length;
    } else if (source === "cpic") {
      const [alleles, defs, recs] = inputs.map((p) => JSON.parse(readFileSync(p, "utf8")));
      const a = cpicAlleleRows(alleles, defs), r = cpicRecommendationRows(recs);
      if (!a.length || !r.length) throw new Error("cpic: 0 rows (alleles " + a.length + ", recommendations " + r.length + ")");
      db.exec("DELETE FROM cpic_alleles; DELETE FROM cpic_recommendations");
      const ia = db.prepare(insertSql("cpic_alleles", ALLELE_COLS)), ir = db.prepare(insertSql("cpic_recommendations", REC_COLS));
      db.transaction(() => { for (const x of a) ia.run(x); for (const x of r) ir.run(x); })();
      count = a.length + r.length;
    } else {
      throw new Error("unknown source " + source);
    }
    if (count === 0) throw new Error(source + ": 0 rows");
    db.prepare("INSERT OR REPLACE INTO build_metadata (source, version, row_count, built_at, download_url) VALUES (?, ?, ?, ?, ?)")
      .run(source, meta.version, count, new Date().toISOString(), meta.url);
    return count;
  } finally {
    db.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [source, dbPath, url, version, ...inputs] = process.argv.slice(2);
  importSource(dbPath, source, inputs.length ? inputs : ["-"], { url, version }).then(
    (n) => console.log(`    ${source}: ${n} rows (version ${version})`),
    (e) => { console.error(`    [FAIL] ${source}: ${e.message}`); process.exit(1); },
  );
}
