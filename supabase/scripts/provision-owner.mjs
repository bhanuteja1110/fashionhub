#!/usr/bin/env node
/**
 * SPREAD E-Commerce Platform — Secure Initial Owner Provisioning CLI
 *
 * Usage:
 *   OWNER_EMAIL=owner@example.com OWNER_PASSWORD=StrongPassword123 OWNER_NAME="Store Owner" npm run provision:owner
 *
 * Loads `.env.local` or `.env` from the workspace root if present (without overriding existing env vars).
 * Uses SUPABASE_SERVICE_ROLE_KEY to securely create or promote an owner account.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function hydrateEnvironment() {
  const cwd = process.cwd();
  loadEnvFile(path.join(cwd, ".env.local"));
  loadEnvFile(path.join(cwd, ".env"));
}

async function findUserByEmail(supabase, targetEmail) {
  const normalized = targetEmail.toLowerCase();
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) {
      throw new Error(`Failed to list Supabase auth users: ${error.message}`);
    }
    const users = data?.users ?? [];
    const match = users.find(
      (user) => (user.email ?? "").toLowerCase() === normalized
    );
    if (match) return match;
    if (users.length < perPage) return null;
    page += 1;
  }
}

async function main() {
  hydrateEnvironment();

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ownerEmail = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
  const ownerPassword = process.env.OWNER_PASSWORD || "";
  const ownerName = (process.env.OWNER_NAME || "SPREAD Store Owner").trim();
  const ownerPhone = (process.env.OWNER_PHONE || "").trim() || null;
  const shouldUpdatePassword = process.argv.includes("--update-password");

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "[provision-owner] Missing NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) or SUPABASE_SERVICE_ROLE_KEY."
    );
    process.exit(1);
  }

  if (!ownerEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ownerEmail)) {
    console.error(
      "[provision-owner] Missing or invalid OWNER_EMAIL environment variable."
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  console.log(`[provision-owner] Checking account for ${ownerEmail}...`);
  let user = await findUserByEmail(supabase, ownerEmail);

  if (!user) {
    if (!ownerPassword || ownerPassword.length < 8) {
      console.error(
        "[provision-owner] User does not exist yet. Provide OWNER_PASSWORD (minimum 8 characters) to create the initial owner account."
      );
      process.exit(1);
    }

    const { data, error } = await supabase.auth.admin.createUser({
      email: ownerEmail,
      password: ownerPassword,
      email_confirm: true,
      user_metadata: {
        full_name: ownerName,
      },
    });

    if (error || !data.user) {
      console.error(
        `[provision-owner] Failed to create auth user: ${error?.message ?? "Unknown error"}`
      );
      process.exit(1);
    }

    user = data.user;
    console.log(`[provision-owner] Created auth user (${user.id}).`);
  } else {
    console.log(`[provision-owner] Found existing auth user (${user.id}).`);

    if (shouldUpdatePassword && ownerPassword) {
      if (ownerPassword.length < 8) {
        console.error(
          "[provision-owner] OWNER_PASSWORD must be at least 8 characters when using --update-password."
        );
        process.exit(1);
      }
      const { error: updateAuthError } =
        await supabase.auth.admin.updateUserById(user.id, {
          password: ownerPassword,
          email_confirm: true,
        });
      if (updateAuthError) {
        console.error(
          `[provision-owner] Failed to update user password: ${updateAuthError.message}`
        );
        process.exit(1);
      }
      console.log("[provision-owner] Updated password for existing user.");
    }
  }

  // Promote / upsert profile with role='owner' using service_role privileges
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: ownerEmail,
        full_name: ownerName,
        phone: ownerPhone,
        role: "owner",
      },
      { onConflict: "id" }
    )
    .select("id, email, full_name, role")
    .single();

  if (profileError) {
    console.error(
      `[provision-owner] Failed to promote profile to owner: ${profileError.message}`
    );
    process.exit(1);
  }

  console.log("[provision-owner] Owner account ready:");
  console.log(`  ID:    ${profile.id}`);
  console.log(`  Email: ${profile.email}`);
  console.log(`  Name:  ${profile.full_name}`);
  console.log(`  Role:  ${profile.role}`);
}

main().catch((err) => {
  console.error("[provision-owner] Unexpected failure:", err?.message || err);
  process.exit(1);
});
