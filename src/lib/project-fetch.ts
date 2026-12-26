import { fetchBookmarkMeta } from "./metadata-fetch";
import { parseGitHubRepo } from "./projects-core";

/**
 * 开源项目元信息抓取：
 * - GitHub 仓库优先请求公开 REST API（获取 name / description / language / stargazers_count / homepage / topics）
 * - 非 GitHub 或 API 限流/失败时降级到通用网页 meta 抓取
 * - 任何网络异常均静默返回 null，确保完全离线也能保存项目
 */

const GITHUB_TIMEOUT_MS = 5_000;

export interface FetchedProjectMeta {
  name: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  stars: number | null;
  topics: string[];
}

export async function fetchProjectMeta(repoUrl: string): Promise<FetchedProjectMeta | null> {
  const gh = parseGitHubRepo(repoUrl);
  if (gh) {
    const fromApi = await fetchGitHubApi(gh.owner, gh.repo).catch(() => null);
    if (fromApi) return fromApi;
  }

  // 非 GitHub 或 GitHub API 失败：降级抓取 HTML og:title / og:description
  const meta = await fetchBookmarkMeta(repoUrl).catch(() => null);
  if (!meta) return null;
  return {
    name: gh ? `${gh.owner}/${gh.repo}` : meta.title,
    description: meta.description,
    homepage: null,
    language: null,
    stars: null,
    topics: [],
  };
}

async function fetchGitHubApi(owner: string, repo: string): Promise<FetchedProjectMeta | null> {
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "Inkwell-Local-App/1.0",
      },
    },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    full_name?: unknown;
    description?: unknown;
    homepage?: unknown;
    language?: unknown;
    stargazers_count?: unknown;
    topics?: unknown;
  };

  const fullName = typeof data.full_name === "string" && data.full_name.trim() ? data.full_name.trim() : `${owner}/${repo}`;
  const description = typeof data.description === "string" && data.description.trim() ? data.description.trim().slice(0, 400) : null;
  const rawHome = typeof data.homepage === "string" ? data.homepage.trim() : "";
  const homepage = rawHome && /^https?:\/\//i.test(rawHome) ? rawHome : null;
  const language = typeof data.language === "string" && data.language.trim() ? data.language.trim() : null;
  const stars = typeof data.stargazers_count === "number" && Number.isFinite(data.stargazers_count) ? data.stargazers_count : null;
  const topics = Array.isArray(data.topics)
    ? data.topics.filter((t): t is string => typeof t === "string" && t.trim().length > 0).slice(0, 6)
    : [];

  return {
    name: fullName,
    description,
    homepage,
    language,
    stars,
    topics,
  };
}
