import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { once } from "node:events";

test(
  "verified account roles, plans and revisions isolate tenants on the actual API",
  { timeout: 45000 },
  async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "taskflow-auth-"));
    const reservation = net.createServer();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));
    const authPath = path.join(directory, "auth.cjs");
    await writeFile(
      authPath,
      `exports.resolveSession=async(req)=>{
    const token=req.headers.authorization;
    if(!token)return null;
    const accountId=token==='owner-b'?'tenant-b':token==='reserved'?'local':'tenant-a';
    return {authenticated:true,accountId,plan:token==='free'?'free':'pro',workspaces:token==='stranger'?{}:{shared:token==='viewer'?'viewer':'owner'},mode:'cloud'};
  };`,
    );
    const child = spawn(process.execPath, ["server.js"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(port),
        HOST: "127.0.0.1",
        DB_PATH: path.join(directory, "test.db"),
        STATIC_DIR: path.resolve("dist"),
        TASKFLOW_AUTH_MODULE: authPath,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Test server startup timed out")),
          20000,
        );
        child.once("error", (error) => {
          clearTimeout(timer);
          reject(error);
        });
        child.once("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`Test server exited: ${code}`));
        });
        child.stdout.on("data", (chunk) => {
          if (chunk.toString().includes("Taskflow running")) {
            clearTimeout(timer);
            resolve();
          }
        });
      });
      const request = (token, route, options = {}) =>
        fetch(`http://127.0.0.1:${port}${route}`, {
          ...options,
          headers: {
            ...(token ? { Authorization: token } : {}),
            "Content-Type": "application/json",
            "X-Taskflow-Account": token === "owner-b" ? "tenant-b" : "tenant-a",
            ...options.headers,
          },
        });
      assert.equal((await request(null, "/api/session")).status, 401);
      assert.equal((await request("reserved", "/api/session")).status, 401);
      const state = {
        tasks: [
          {
            id: 1,
            title: "Tenant A private task",
            date: "2026-12-21",
            priority: "high",
            done: false,
            reminder: "none",
          },
        ],
        workouts: [],
        notes: [],
        reminders: false,
      };
      const payload = JSON.stringify({ schemaVersion: 2, revision: 0, state });
      assert.equal(
        (
          await request("owner-a", "/api/workspaces/shared", {
            method: "PUT",
            body: payload,
          })
        ).status,
        200,
      );
      assert.equal(
        (await (await request("viewer", "/api/workspaces/shared")).json()).state
          .tasks.length,
        1,
      );
      assert.equal(
        (await (await request("owner-b", "/api/workspaces/shared")).json())
          .state.tasks.length,
        0,
      );
      assert.equal(
        (
          await request("viewer", "/api/workspaces/shared", {
            method: "PUT",
            body: payload,
          })
        ).status,
        403,
      );
      assert.equal(
        (await request("stranger", "/api/workspaces/shared")).status,
        403,
      );
      assert.equal(
        (await request("free", "/api/workspaces/shared")).status,
        403,
      );
      assert.equal(
        (
          await request("owner-a", "/api/workspaces/shared", {
            headers: { "X-Taskflow-Account": "tenant-b" },
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await request("owner-a", "/api/workspaces/shared", {
            method: "PUT",
            body: payload,
          })
        ).status,
        409,
      );
      assert.equal((await request("owner-a", "/api/state")).status, 403);
      const before = await (
        await request("owner-a", "/api/workspaces/shared")
      ).json();
      assert.equal(before.revision, 1);
      assert.equal(before.state.tasks[0].title, "Tenant A private task");
    } finally {
      const exit = once(child, "exit");
      child.kill("SIGTERM");
      await exit.catch(() => {});
      await rm(directory, { recursive: true, force: true });
    }
  },
);
