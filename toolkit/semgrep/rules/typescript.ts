// Test cases for typescript.yaml. Run: semgrep --test toolkit/semgrep/rules
// Each `ruleid:` line must be flagged by that rule; each `ok:` line must not be.
/* eslint-disable */
import { exec, execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import _ from "lodash";
import jwt from "jsonwebtoken";

declare const prisma: any;
declare const db: any;
declare const knex: any;
declare const sql: any;
declare const Prisma: any;
declare const req: any;
declare const res: any;
declare const request: any;
declare const axios: any;
declare const NextResponse: any;
declare const schema: any;
declare function redirect(url: string): never;
declare function safeJoin(base: string, p: string): string;
declare function assertSafeUrl(u: string): string;
declare function isAllowedRedirect(u: string): string;
declare function escapeRegExp(s: string): string;

async function rawSql(id: string, name: string) {
  // ruleid: groundwork-prisma-raw-unsafe
  await prisma.$queryRawUnsafe(`SELECT * FROM users WHERE id = ${id}`);
  // ruleid: groundwork-prisma-raw-unsafe
  await prisma.$executeRawUnsafe("DELETE FROM users WHERE id = " + id);
  // ruleid: groundwork-prisma-raw-unsafe
  const fragment = Prisma.raw(name);
  // ok: groundwork-prisma-raw-unsafe
  await prisma.$queryRaw`SELECT * FROM users WHERE id = ${id}`;

  // ruleid: groundwork-sql-string-interpolation
  await db.query(`SELECT * FROM users WHERE name = '${name}'`);
  // ruleid: groundwork-sql-string-interpolation
  await db.query("SELECT * FROM users WHERE id = " + id);
  // ok: groundwork-sql-string-interpolation
  await db.query("SELECT * FROM users WHERE id = $1", [id]);
  // ok: groundwork-sql-string-interpolation
  await sql`SELECT * FROM users WHERE id = ${id}`;

  // ruleid: groundwork-knex-raw-interpolation
  await knex("users").whereRaw(`name = '${name}'`);
  // ruleid: groundwork-knex-raw-interpolation
  await knex.raw("SELECT * FROM t WHERE id = " + id);
  // ok: groundwork-knex-raw-interpolation
  await knex.raw("SELECT * FROM t WHERE id = ?", [id]);
  return fragment;
}

async function ormQueries() {
  // ruleid: groundwork-orm-user-controlled-query
  await prisma.user.findMany({ where: req.body });
  // ruleid: groundwork-orm-user-controlled-query
  await prisma.user.findMany({ take: 10, orderBy: req.query.sort });
  // ruleid: groundwork-orm-user-controlled-query
  await prisma.post.findUnique({ where: { id: 1 }, include: req.body.include });
  // ok: groundwork-orm-user-controlled-query
  await prisma.user.findUnique({ where: { id: req.params.id } });
  // ok: groundwork-orm-user-controlled-query
  await prisma.user.findMany({ orderBy: { createdAt: "desc" } });
}

async function deepMerge(target: object) {
  const input = req.body;
  // ruleid: groundwork-unsafe-deep-merge-user-input
  _.merge(target, input);
  // ruleid: groundwork-unsafe-deep-merge-user-input
  _.set(target, req.body.path, 1);
  const data = await request.json();
  // ruleid: groundwork-unsafe-deep-merge-user-input
  _.defaultsDeep(target, data);
  // ok: groundwork-unsafe-deep-merge-user-input
  _.merge(target, schema.parse(req.body));
  // ok: groundwork-unsafe-deep-merge-user-input
  _.merge(target, { a: 1 });
}

function commands(file: string) {
  // ruleid: groundwork-child-process-injection
  exec(`convert ${file} out.png`);
  // ruleid: groundwork-child-process-injection
  exec("ls " + file);
  // ruleid: groundwork-child-process-injection
  spawn("sh", ["-c", file], { shell: true });
  // ok: groundwork-child-process-injection
  execFile("convert", [file, "out.png"]);
  // ok: groundwork-child-process-injection
  spawn("convert", [file, "out.png"]);
  // ok: groundwork-child-process-injection
  exec("ls -la");
}

function files() {
  const name = req.params.name;
  // ruleid: groundwork-path-traversal-user-input
  fs.readFileSync(path.join("/uploads", name));
  // ruleid: groundwork-path-traversal-user-input
  res.sendFile(req.query.file);
  // ok: groundwork-path-traversal-user-input
  fs.readFileSync(path.join("/uploads", path.basename(name)));
  // ok: groundwork-path-traversal-user-input
  fs.readFileSync(safeJoin("/uploads", name));
  // ok: groundwork-path-traversal-user-input
  fs.readFileSync("/etc/app/config.json");
}

function regexes() {
  // ruleid: groundwork-regexp-from-user-input
  const re = new RegExp(req.query.pattern);
  // ok: groundwork-regexp-from-user-input
  const safe = new RegExp(escapeRegExp(req.query.pattern));
  // ok: groundwork-regexp-from-user-input
  const fixed = new RegExp("^[a-z]+$");
  return [re, safe, fixed];
}

async function outbound() {
  // ruleid: groundwork-fetch-user-url
  await fetch(req.body.webhookUrl);
  const target = request.nextUrl.searchParams.get("url");
  // ruleid: groundwork-fetch-user-url
  await axios.get(target);
  // ok: groundwork-fetch-user-url
  await fetch(assertSafeUrl(req.body.webhookUrl));
  // ok: groundwork-fetch-user-url
  await fetch("https://api.example.com/v1/status");
}

function tls() {
  // ruleid: groundwork-tls-verification-disabled
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  // ruleid: groundwork-tls-verification-disabled
  const agentOptions = { keepAlive: true, rejectUnauthorized: false };
  // ok: groundwork-tls-verification-disabled
  const strict = { keepAlive: true, rejectUnauthorized: true };
  return [agentOptions, strict];
}

function redirects() {
  // ruleid: groundwork-open-redirect
  res.redirect(req.query.next);
  // ruleid: groundwork-open-redirect
  res.redirect(302, req.query.returnTo);
  const returnTo = request.nextUrl.searchParams.get("returnTo");
  // ruleid: groundwork-open-redirect
  NextResponse.redirect(returnTo);
  // ok: groundwork-open-redirect
  res.redirect(isAllowedRedirect(req.query.next));
  // ok: groundwork-open-redirect
  res.redirect("/dashboard");
}

function tokens(token: string, key: string) {
  // ruleid: groundwork-jwt-decode-for-auth
  const claims = jwt.decode(token);
  // ruleid: groundwork-jwt-verify-algorithms-not-pinned
  jwt.verify(token, key);
  // ruleid: groundwork-jwt-verify-algorithms-not-pinned
  jwt.verify(token, key, { audience: "api" });
  // ok: groundwork-jwt-verify-algorithms-not-pinned
  jwt.verify(token, key, { algorithms: ["RS256"], audience: "api" });
  return claims;
}

async function bulkWrites(tenantId: string) {
  // ruleid: groundwork-prisma-unscoped-bulk-write
  await prisma.order.deleteMany();
  // ruleid: groundwork-prisma-unscoped-bulk-write
  await prisma.order.deleteMany({ where: {} });
  // ruleid: groundwork-prisma-unscoped-bulk-write
  await prisma.order.updateMany({ data: { archived: true } });
  // ok: groundwork-prisma-unscoped-bulk-write
  await prisma.order.updateMany({ where: { tenantId }, data: { archived: true } });
  // ok: groundwork-prisma-unscoped-bulk-write
  await prisma.order.deleteMany({ where: { tenantId, archived: true } });
}

export { rawSql, ormQueries, deepMerge, commands, files, regexes, outbound, tls, redirects, tokens, bulkWrites };

// --- Variants found by the verification pass (2026-12-01) ---

async function sqlVariants(req: any, dataSource: any, id: string) {
  const q = `SELECT * FROM users WHERE id = ${id}`;
  // ruleid: groundwork-sql-string-interpolation
  await dataSource.query(q);
  // ruleid: groundwork-sql-string-interpolation
  await this.db.query(`DELETE FROM t WHERE id = ${id}`);
  // ok: groundwork-sql-string-interpolation
  await dataSource.query("SELECT * FROM users WHERE id = $1", [id]);
}

function execVariants(name: string) {
  const cmd = `tar -czf ${name}.tgz .`;
  // ruleid: groundwork-child-process-injection
  execSync(cmd);
  // ruleid: groundwork-child-process-injection
  child_process.spawnSync("sh", ["-c", name], { shell: true });
  // ruleid: groundwork-child-process-injection
  execFile(name, { shell: true });
  // ok: groundwork-child-process-injection
  child_process.execFile("tar", ["-czf", `${name}.tgz`, "."]);
}

function jwtCallback(token: string, key: string) {
  // ruleid: groundwork-jwt-verify-algorithms-not-pinned
  jwt.verify(token, key, (err: any, decoded: any) => decoded);
  // ok: groundwork-jwt-verify-algorithms-not-pinned
  jwt.verify(token, key, { algorithms: ["RS256"] }, (err: any, decoded: any) => decoded);
}

async function frameworkSources(ctx: any, request: Request, res: any) {
  // ruleid: groundwork-path-traversal-user-input
  fs.readFileSync(ctx.request.body.file);
  // ruleid: groundwork-fetch-user-url
  await fetch(ctx.query.url);
  const target = new URL(request.url).searchParams.get("next");
  // ruleid: groundwork-open-redirect
  return Response.redirect(target);
}
