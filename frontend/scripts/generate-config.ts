#!/usr/bin/env tsx

import { existsSync, mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import * as z from "zod";
import {
  EnvSchema,
  envToConfig,
} from "../projects/webapp/src/app/core/config/config.schema";

// Writes config.json, which the app loads at startup, from the PUBLIC_* variables.
const envPath = process.env.DOTENV_CONFIG_PATH || ".env";
if (existsSync(envPath)) process.loadEnvFile(envPath);

const outputPath = join(__dirname, "../projects/webapp/public/config.json");

const env = EnvSchema.safeParse(process.env);
if (!env.success) {
  console.error(`❌ Variables d'environnement invalides (${envPath}):`);
  console.error(z.prettifyError(env.error));
  console.error("💡 .env.example liste toutes les variables requises");
  process.exit(1);
}

const applicationConfig = envToConfig(env.data);
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, JSON.stringify(applicationConfig, null, 2));

console.log(`✅ config.json généré depuis ${envPath}`);
console.log(`   Environnement: ${applicationConfig.environment}`);
console.log(`   Supabase: ${applicationConfig.supabase.url}`);
console.log(`   Backend: ${applicationConfig.backend.apiUrl}`);
console.log(
  `   PostHog: ${applicationConfig.postHog.enabled ? applicationConfig.postHog.host : "désactivé"}`,
);
