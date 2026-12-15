// GENOM fix 3: real downloaders. Parsers run on small committed fixtures (tests/fixtures/sources).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import Database from "better-sqlite3";
import { createSchema } from "../scripts/importers/schema.mjs";
import { importSource, ENABLED_SOURCES } from "../scripts/importers/import.mjs";

const FX = new URL("./fixtures/sources/", import.meta.url).pathname;
const ROOT = new URL("../", import.meta.url).pathname;

function freshDb() {
  const path = join(mkdtempSync(join(tmpdir(), "genom-src-")), "u.db");
  createSchema(path);
  return path;
}
const meta = { url: "https://example.org/x", version: "2026-12-01" };
const all = (path, sql) => { const db = new Database(path, { readonly: true }); try { return db.prepare(sql).all(); } finally { db.close(); } };

describe("source importers", () => {
  it("clinvar: one row per variation, GRCh37 position preferred, rows without rsID skipped", async () => {
    const db = freshDb();
    const n = await importSource(db, "clinvar", [FX + "clinvar.tsv"], meta);
    assert.equal(n, 2);
    const rows = all(db, "select * from clinvar order by variation_id");
    assert.deepEqual(rows.map((r) => r.rsid), ["rs397704705", "rs397704709"]);
    assert.equal(rows[0].position, 4820844);
    assert.equal(rows[0].chromosome, "7");
    assert.equal(rows[0].gene, "AP5Z1");
    assert.equal(rows[0].clinical_significance, "Pathogenic/Likely pathogenic");
    assert.match(rows[0].condition, /spastic paraplegia type 48/);
    assert.equal(rows[0].ref_allele, "GGAT");
    assert.equal(rows[0].alt_allele, "TGCTGTAAACTGTAACTGTAAA");
    assert.equal(rows[1].review_status, "no assertion criteria provided");
  });

  it("gwas: single rsID rows with OR or beta, CI, risk allele and sample size", async () => {
    const db = freshDb();
    assert.equal(await importSource(db, "gwas", [FX + "gwas.tsv"], meta), 2);
    const [a, b] = all(db, "select * from gwas order by id");
    assert.equal(a.rsid, "rs1408537");
    assert.equal(a.odds_ratio, 2.17);
    assert.equal(a.beta, null);
    assert.equal(a.ci_lower, 1.55);
    assert.equal(a.ci_upper, 3.02);
    assert.equal(a.risk_allele, "C");
    assert.equal(a.p_value, 5e-6);
    assert.equal(a.pubmed_id, "28470677");
    assert.equal(a.chromosome, "10");
    assert.equal(a.position, 128882085);
    assert.equal(a.trait, "Survival in pancreatic cancer");
    assert.equal(b.rsid, "rs7412");
    assert.equal(b.gene, "APOE");
    assert.equal(b.beta, 0.05);
    assert.equal(b.odds_ratio, null);
    assert.equal(b.risk_allele, null);
    assert.equal(b.sample_size, 4600);
  });

  it("cpic: alleles with function, frequencies and defining rsIDs; one recommendation row per gene", async () => {
    const db = freshDb();
    const n = await importSource(db, "cpic", [FX + "cpic-allele.json", FX + "cpic-allele-definition.json", FX + "cpic-recommendation.json"], meta);
    assert.equal(n, 6);
    const al = all(db, "select * from cpic_alleles order by allele");
    assert.equal(al.length, 2);
    assert.equal(al[1].gene, "CYP2C19");
    assert.equal(al[1].allele, "*2");
    assert.equal(al[1].function, "No function");
    assert.equal(al[1].frequency_eur, 0.14685704);
    assert.equal(al[1].frequency_sas, 0.269916);
    assert.equal(al[1].frequency_amr, 0.104187496);
    assert.match(al[1].defining_rsids, /rs4244285/);
    const rec = all(db, "select * from cpic_recommendations where gene = 'CYP2C19' order by phenotype");
    assert.equal(rec.length, 2);
    assert.equal(rec[0].drug, "clomipramine");
    assert.equal(rec[0].phenotype, "Poor Metabolizer");
    assert.equal(rec[0].strength, "Optional");
    assert.match(rec[0].guideline_url, /^https:/);
    assert.equal(all(db, "select count(*) c from cpic_recommendations")[0].c, 4);
  });

  it("civic: gene from the molecular profile, evidence fields kept", async () => {
    const db = freshDb();
    assert.equal(await importSource(db, "civic", [FX + "civic.tsv"], meta), 3);
    const rows = all(db, "select * from civic order by id");
    assert.equal(rows[0].gene, "JAK2");
    assert.equal(rows[0].variant, "V617F");
    assert.equal(rows[0].disease, "Lymphoid Leukemia");
    assert.equal(rows[0].evidence_type, "Diagnostic");
    assert.equal(rows[0].evidence_level, "B");
    assert.equal(rows[0].rating, 4);
    assert.equal(rows[0].pubmed_id, "16081687");
    assert.equal(rows[2].gene, "BRAF");
    assert.equal(rows[2].drugs, "Dabrafenib,Trametinib");
  });

  it("hpo: gene to phenotype rows", async () => {
    const db = freshDb();
    assert.equal(await importSource(db, "hpo", [FX + "hpo.txt"], meta), 2);
    const [r] = all(db, "select * from hpo order by id");
    assert.deepEqual([r.gene, r.gene_id, r.hpo_id, r.disease_id], ["NAT2", "10", "HP:0000007", "OMIM:243400"]);
  });

  it("orphanet: one row per disorder-gene association, HGNC id, entities decoded", async () => {
    const db = freshDb();
    assert.equal(await importSource(db, "orphanet", [FX + "orphanet.xml"], meta), 3);
    const rows = all(db, "select * from orphanet order by id");
    assert.deepEqual([rows[0].gene, rows[0].gene_id, rows[0].orpha_code, rows[0].status], ["KIF7", "30497", "166024", "Assessed"]);
    assert.equal(rows[1].disease_name, "Alexander disease & variants");
    assert.match(rows[1].association_type, /gain of function/);
    assert.equal(rows[2].gene_id, null);
  });

  it("records source, version, url and row count in build_metadata", async () => {
    const db = freshDb();
    await importSource(db, "hpo", [FX + "hpo.txt"], meta);
    const [m] = all(db, "select * from build_metadata where source = 'hpo'");
    assert.equal(m.version, "2026-12-01");
    assert.equal(m.row_count, 2);
    assert.equal(m.download_url, "https://example.org/x");
  });

  it("a source that yields 0 rows fails", async () => {
    const db = freshDb();
    const empty = join(mkdtempSync(join(tmpdir(), "genom-src-")), "h.txt");
    writeFileSync(empty, readFileSync(FX + "hpo.txt", "utf8").split("\n")[0] + "\n");
    await assert.rejects(importSource(db, "hpo", [empty], meta), /0 rows/);
  });

  it("enables the six open sources; size and license gated ones stay off", () => {
    assert.deepEqual([...ENABLED_SOURCES].sort(), ["civic", "clinvar", "cpic", "gwas", "hpo", "orphanet"]);
  });
});

describe("build-database.sh", () => {
  function stubRun(downloaders, env, dir = mkdtempSync(join(tmpdir(), "genom-bdb-"))) {
    const dl = join(dir, "dl"); mkdirSync(dl, { recursive: true });
    const log = join(dir, "ran.log");
    rmSync(log, { force: true });
    for (const [name, body] of Object.entries(downloaders)) {
      writeFileSync(join(dl, "download-" + name + ".sh"), "#!/usr/bin/env bash\necho " + name + " >> " + log + "\n" + body + "\n");
    }
    const r = spawnSync("bash", [join(ROOT, "scripts/build-database.sh")], {
      env: { PATH: process.env.PATH, HOME: process.env.HOME, GENOM_DATA_DIR: join(dir, "data"), GENOM_DOWNLOADERS_DIR: dl, ...env },
      encoding: "utf8",
    });
    return { dir, code: r.status, ran: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [], out: r.stdout + r.stderr };
  }
  const ALL = ["clinvar", "gwas", "cpic", "alphamissense", "cadd", "gnomad", "hpo", "disgenet", "civic", "pharmgkb", "orphanet", "snpedia"];

  it("runs only the enabled sources by default", () => {
    const r = stubRun(Object.fromEntries(ALL.map((s) => [s, "exit 0"])), {});
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(r.ran.sort(), ["civic", "clinvar", "cpic", "gwas", "hpo", "orphanet"]);
  });

  it("publishes atomically: a failed rebuild leaves the previous database intact", () => {
    const clinvarOk = `node ${join(ROOT, "scripts/importers/import.mjs")} clinvar "$1" https://example.org/c 2026-12-01 ${FX}clinvar.tsv`;
    const first = stubRun({ clinvar: clinvarOk }, { GENOM_DB_SOURCES: "clinvar" });
    assert.equal(first.code, 0, first.out);
    const live = join(first.dir, "data", "helix-unified.db");
    const before = all(live, "select count(*) c from clinvar")[0].c;
    assert.equal(before, 2);
    assert.equal(all(live, "pragma journal_mode")[0].journal_mode, "delete");

    const second = stubRun({ clinvar: clinvarOk, cpic: "exit 1" }, { GENOM_DB_SOURCES: "clinvar,cpic" }, first.dir);
    assert.notEqual(second.code, 0);
    assert.equal(all(live, "select count(*) c from clinvar")[0].c, 2);
    assert.deepEqual(all(live, "select source, row_count from build_metadata"), [{ source: "clinvar", row_count: 2 }]);
    assert.deepEqual(readdirSync(join(first.dir, "data")).filter((f) => f.includes(".building")), []);
  });

  it("fails loudly when an enabled source fails", () => {
    const r = stubRun({ clinvar: "exit 0", cpic: "exit 1" }, { GENOM_DB_SOURCES: "clinvar,cpic" });
    assert.notEqual(r.code, 0);
    assert.match(r.out, /cpic/);
  });
});

describe("mcp-server queries match the build schema", () => {
  const src = readFileSync(join(ROOT, "src/mcp-server.mjs"), "utf8");
  it("uses the schema tables and columns for the enabled sources", () => {
    for (const gone of ["hpo_genes", "civic_variants", "cpic_allele_definitions", "cpic_diplotypes", "activity_value", "SELECT significance, phenotype"]) {
      assert.equal(src.includes(gone), false, gone);
    }
  });
  it("has a query_orphanet tool", () => {
    assert.match(src, /"query_orphanet"/);
    assert.match(src, /FROM orphanet WHERE gene = \?/);
  });
});

describe("mcp-server source tools follow the build", () => {
  async function toolNames(dbPath) {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
    const env = { PATH: process.env.PATH, HELIX_STATE_DIR: mkdtempSync(join(tmpdir(), "genom-mcp-")), UNIFIED_DB: dbPath };
    const transport = new StdioClientTransport({ command: process.execPath, args: [join(ROOT, "src/mcp-server.mjs")], env, stderr: "ignore" });
    const client = new Client({ name: "t", version: "1" });
    await client.connect(transport);
    try { return (await client.listTools()).tools.map((x) => x.name); } finally { await client.close(); }
  }

  it("registers only the tools whose source has rows in this database", async () => {
    const db = freshDb();
    await importSource(db, "hpo", [FX + "hpo.txt"], meta);
    const names = await toolNames(db);
    assert.ok(names.includes("query_hpo"));
    assert.ok(names.includes("query_genotype")); // non-annotation tools stay
    for (const off of ["query_alphamissense", "query_cadd", "query_pharmgkb", "query_disease_genes", "query_snpedia", "query_clinvar", "get_pharmacogenomics"]) {
      assert.equal(names.includes(off), false, off);
    }
  });

  it("registers a disabled-by-default source tool once its source is loaded", async () => {
    const db = freshDb();
    const w = new Database(db);
    w.prepare("insert into build_metadata (source, version, row_count) values ('alphamissense', 'x', 5), ('cpic', 'y', 3)").run();
    w.close();
    const names = await toolNames(db);
    assert.ok(names.includes("query_alphamissense"));
    assert.ok(names.includes("get_pharmacogenomics"));
    assert.equal(names.includes("query_hpo"), false);
  });
});
