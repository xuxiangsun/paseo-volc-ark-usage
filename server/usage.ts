import type { UsageInput } from "../shared/input.js";
import { execFile, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import {
  hashAccountKey,
  toneFromUsedPct,
  unavailable,
  usedPctOf,
  type UsageAccount,
  type UsageReport,
  type UsageWindow,
} from "@getpaseo/plugin/server/usage";

const execFileAsync = promisify(execFile);

// --- arkcli binary resolution ---

function platformName(): string | null {
  if (process.platform === "darwin") return "darwin";
  if (process.platform === "linux") return "linux";
  return null;
}

function archName(): string | null {
  if (process.arch === "arm64") return "arm64";
  if (process.arch === "x64") return "amd64";
  return null;
}

function whichInPath(command: string): string | null {
  const result = spawnSync("which", [command], { encoding: "utf8" });
  if (result.error || result.status !== 0 || !result.stdout) return null;
  const first = result.stdout.trim().split(/\r?\n/)[0].trim();
  return first || null;
}

function resolveArkcli(): string | null {
  const platform = platformName();
  const arch = archName();

  // 1) ~/.npm-global 的两种原生二进制布局
  if (platform && arch) {
    const root = join(homedir(), ".npm-global", "lib", "node_modules", "@volcengine", "ark-cli");
    const candidates = [
      join(root, "bin", `arkcli-${platform}-${arch}`),
      join(
        root,
        "node_modules",
        `@volcengine/ark-cli-${platform}-${arch}`,
        "bin",
        `arkcli-${platform}-${arch}`,
      ),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
  }

  // 2) PATH 里的 arkcli
  const inPath = whichInPath("arkcli");
  if (inPath) return inPath;

  // 3) ~/.local/bin/arkcli
  const local = join(homedir(), ".local", "bin", "arkcli");
  if (existsSync(local)) return local;

  return null;
}

// --- account configuration (~/.paseo-volc/accounts.json) ---

type AccountSpec = { label: string; home: string };

const AccountsFileSchema = z.array(
  z.object({ label: z.string().min(1), home: z.string().min(1) }),
);

function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

function hasArkcliStore(home: string): boolean {
  return existsSync(join(home, ".arkcli")) || existsSync(join(home, ".arkcli-bytecloud"));
}

function readAccountsFile(): AccountSpec[] | null {
  const file = join(homedir(), ".paseo-volc", "accounts.json");
  if (!existsSync(file)) return null;
  try {
    const parsed = AccountsFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.map((account) => ({ label: account.label, home: expandHome(account.home) }));
  } catch (err) {
    console.error(
      `[volc-ark] accounts.json 解析失败，回退自动发现: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

function autoDiscoverAccounts(): AccountSpec[] {
  const home = homedir();
  const accounts: AccountSpec[] = [];
  if (hasArkcliStore(home)) accounts.push({ label: "默认账号", home });

  const base = join(home, ".paseo-volc");
  let names: string[] = [];
  try {
    names = readdirSync(base, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return accounts;
  }
  for (const name of names) {
    const dir = join(base, name);
    if (hasArkcliStore(dir)) accounts.push({ label: name, home: dir });
  }
  return accounts;
}

function loadAccounts(): AccountSpec[] {
  return readAccountsFile() ?? autoDiscoverAccounts();
}

// --- arkcli `usage plan --format json` parsing ---

const PeriodSchema = z.object({
  label: z.string(),
  used: z.number().finite().optional(),
  total: z.number().finite().optional(),
  percent: z.number().finite().optional(),
  reset_at: z.string().optional(),
});

const ItemSchema = z.object({
  product: z.string().optional(),
  edition: z.string().optional(),
  periods: z.array(PeriodSchema).optional(),
});

const PlanResponseSchema = z.object({
  items: z.array(ItemSchema).optional(),
});

function idPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const PERIOD_LABELS: Record<string, string> = {
  "5h": "5 小时",
  weekly: "每周",
  monthly: "每月",
};

const SHORT_LABELS: Record<string, string> = {
  "5h": "5h",
  weekly: "wk",
  monthly: "mo",
};

function displayLabel(raw: string): string {
  return PERIOD_LABELS[raw] ?? raw;
}

function clampPct(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, value));
}

function windowForPeriod(period: z.infer<typeof PeriodSchema>): UsageWindow | null {
  const total = period.total;
  if (typeof total !== "number" || !Number.isFinite(total) || total <= 0) return null;
  const explicitUsed =
    typeof period.used === "number" && Number.isFinite(period.used) ? period.used : null;
  const pct = clampPct(period.percent) ?? usedPctOf(explicitUsed, total);
  return {
    id: `window_${idPart(period.label)}`,
    label: displayLabel(period.label),
    shortLabel: SHORT_LABELS[period.label] ?? period.label,
    summary: true,
    usedPct: pct,
    resetsAt: period.reset_at ?? null,
    tone: toneFromUsedPct(pct),
  };
}

async function runArkcli(input: UsageInput): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      input.arkcli,
      ["usage", "plan", "--format", "json"],
      {
        env: { ...process.env, HOME: input.home },
        timeout: 15_000,
        maxBuffer: 4 * 1024 * 1024,
        encoding: "utf8",
      },
    );
    return stdout;
  } catch (err) {
    throw new Error(`arkcli 查询失败: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function fetchUsage(input: UsageInput): Promise<UsageReport> {
  const stdout = await runArkcli(input);

  let parsed;
  try {
    parsed = PlanResponseSchema.parse(JSON.parse(stdout));
  } catch (err) {
    throw new Error(`arkcli 输出解析失败: ${err instanceof Error ? err.message : String(err)}`);
  }

  const items = parsed.items ?? [];
  const windows: UsageWindow[] = [];
  for (const item of items) {
    for (const period of item.periods ?? []) {
      const window = windowForPeriod(period);
      if (window) windows.push(window);
    }
  }

  if (windows.length === 0) {
    return unavailable({ kind: "no_quota", detail: "没有 Agent Plan 额度" });
  }

  return {
    status: "available",
    planLabel: items[0]?.edition === "personal" ? "Agent Plan 个人版" : undefined,
    windows,
    balances: [],
    details: [],
  };
}

type AccountIdentity = { label: string; userId: string | null };

const WhoAmIResponseSchema = z.object({
  logged_in: z.boolean(),
  name: z.string().optional(),
  user_id: z.string().optional(),
});

const identityCache = new Map<
  string,
  { identity: AccountIdentity | null; expiresAt: number }
>();

async function identifyAccount(
  account: AccountSpec,
  arkcli: string,
): Promise<AccountIdentity | null> {
  const cached = identityCache.get(account.home);
  if (cached && cached.expiresAt > Date.now()) return cached.identity;

  let identity: AccountIdentity | null = null;
  try {
    const { stdout } = await execFileAsync(arkcli, ["auth", "whoami", "--format", "json"], {
      env: { ...process.env, HOME: account.home },
      timeout: 5_000,
      maxBuffer: 1024 * 1024,
      encoding: "utf8",
    });
    const parsed = WhoAmIResponseSchema.parse(JSON.parse(stdout));
    const name = parsed.name?.trim();
    const userId = parsed.user_id?.trim() || null;
    if (parsed.logged_in && (name || userId)) {
      identity = { label: name || userId!, userId };
    }
  } catch {
    identity = null;
  }
  identityCache.set(account.home, {
    identity,
    expiresAt: Date.now() + (identity ? 300_000 : 60_000),
  });
  return identity;
}

export async function discover(): Promise<UsageAccount[]> {
  const arkcli = resolveArkcli();
  if (!arkcli) {
    console.error(
      "[volc-ark] 未安装 arkcli（已依次尝试 ~/.npm-global 两种布局、PATH、~/.local/bin/arkcli）",
    );
    return [];
  }
  const identified = await Promise.all(
    loadAccounts().map(async (account) => ({
      account,
      identity: await identifyAccount(account, arkcli),
    })),
  );
  const labelCounts = new Map<string, number>();
  return identified.map(({ account, identity }) => {
    const baseLabel = identity?.label || account.label;
    const count = (labelCounts.get(baseLabel) ?? 0) + 1;
    labelCounts.set(baseLabel, count);
    const suffix =
      count > 1 ? (identity?.userId ? `#${identity.userId.slice(-4)}` : ` (${count})`) : "";
    return {
      key: hashAccountKey(account.home),
      label: `${baseLabel}${suffix}`,
      input: { home: account.home, arkcli },
    };
  });
}
