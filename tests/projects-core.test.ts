import { describe, expect, it } from "vitest";
import {
  fallbackProjectName,
  formatStars,
  nextProjectStatus,
  normalizeProjectUrl,
  parseGitHubRepo,
  parseProjectStatus,
} from "@/lib/projects-core";

describe("projects-core", () => {
  it("parses GitHub shorthand and full URLs", () => {
    expect(parseGitHubRepo("vercel/next.js")).toEqual({ owner: "vercel", repo: "next.js" });
    expect(parseGitHubRepo("https://github.com/shadcn-ui/ui/issues")).toEqual({
      owner: "shadcn-ui",
      repo: "ui",
    });
    expect(parseGitHubRepo("github.com/tiptap/tiptap.git")).toEqual({
      owner: "tiptap",
      repo: "tiptap",
    });
    expect(parseGitHubRepo("https://gitlab.com/foo/bar")).toBeNull();
  });

  it("normalizes shorthand and arbitrary repo URLs", () => {
    expect(normalizeProjectUrl("oven-sh/bun")).toBe("https://github.com/oven-sh/bun");
    expect(normalizeProjectUrl("gitlab.com/org/repo/")).toBe("https://gitlab.com/org/repo");
    expect(normalizeProjectUrl("not a url")).toBeNull();
    expect(normalizeProjectUrl("")).toBeNull();
  });

  it("infers fallback names and formats stars", () => {
    expect(fallbackProjectName("https://github.com/zed-industries/zed")).toBe("zed-industries/zed");
    expect(fallbackProjectName("https://codeberg.org/forgejo/forgejo")).toBe("forgejo/forgejo");
    expect(formatStars(420)).toBe("420");
    expect(formatStars(1540)).toBe("1.5k");
    expect(formatStars(42000)).toBe("42k");
    expect(formatStars(null)).toBe("");
  });

  it("cycles and validates project statuses", () => {
    expect(nextProjectStatus("watching")).toBe("trying");
    expect(nextProjectStatus("trying")).toBe("using");
    expect(nextProjectStatus("using")).toBe("archived");
    expect(nextProjectStatus("archived")).toBe("watching");
    expect(parseProjectStatus("using")).toBe("using");
    expect(parseProjectStatus("unknown")).toBeNull();
  });
});
