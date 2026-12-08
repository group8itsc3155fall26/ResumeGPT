import { expect, it, vi } from "vitest";

// Stub the Gemini SDK so the GEMINI_API_KEY path can be asserted without a network call.
const genai = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", () => ({
  ApiError: class ApiError extends Error {
    constructor(readonly status: number, message: string) {
      super(message);
    }
  },
  GoogleGenAI: class {
    models = { generateContent: genai.generateContent };
  },
  ThinkingLevel: { LOW: "LOW" },
}));

import type { Project } from "../src/server/db";
import { AiError, draftResume, selectProjects, toResumeContent } from "../src/server/resumeDraft";

const project = (id: number, title: string, skills: string[]): Project => ({
  id,
  title,
  course: "ITSC 3155",
  semester: "Fall 2026",
  description: `${title} description.`,
  skills,
  highlight: null,
  source: "Personal",
});

const api = project(1, "REST API Client", ["Python", "Testing"]);
const web = project(2, "Web App", ["React", "TypeScript", "python"]);
const db = project(3, "Database", ["SQL"]);

it("selects projects that use a selected skill, ignoring case, best matches first", () => {
  expect(selectProjects([api, web, db], ["PYTHON", "react"]).map((p) => p.id)).toEqual([2, 1]);
  expect(selectProjects([api, web, db], ["Leadership"])).toEqual([]);
});

it("keeps only real projects and allowed skills from the AI response", () => {
  const { title, content } = toResumeContent(
    {
      title: "Software Intern Resume",
      skills: ["python", "Kubernetes", "React"],
      projects: [
        { projectId: 2, bullets: ["Built a React app."] },
        { projectId: 99, bullets: ["Invented project."] },
        { projectId: 2, bullets: ["Duplicate."] },
      ],
    },
    "Software intern",
    ["Python"],
    [api, web],
  );

  expect(title).toBe("Software Intern Resume");
  expect(content.projects).toEqual([
    { projectId: 2, title: "Web App", course: "ITSC 3155", semester: "Fall 2026", bullets: ["Built a React app."] },
  ]);
  expect(content.skills).toEqual(["Python", "React"]);
});

it("rejects an AI response with no usable projects", () => {
  expect(() => toResumeContent({ projects: [] }, "Role", ["Python"], [api])).toThrow(AiError);
});

/** Runs draftResume against a stubbed fetch with LLM_BASE_URL set, then restores both. */
async function withCompatEndpoint(
  reply: () => Response,
  run: (calls: { url: string; init: RequestInit }[]) => Promise<void>,
) {
  const original = globalThis.fetch;
  const saved = { ...process.env };
  const calls: { url: string; init: RequestInit }[] = [];
  process.env.LLM_BASE_URL = "http://127.0.0.1:9999/v1/";
  process.env.LLM_MODEL = "test-model";
  delete process.env.GEMINI_API_KEY;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return reply();
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
    process.env = saved;
  }
}

it("drafts through an OpenAI-compatible endpoint when LLM_BASE_URL is set", async () => {
  await withCompatEndpoint(
    () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: "Software Intern Resume",
                  skills: ["react"],
                  projects: [{ projectId: 2, bullets: ["Built a React app."] }],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    async (calls) => {
      const { title, content } = await draftResume("Software intern", ["React"], [web]);
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe("http://127.0.0.1:9999/v1/chat/completions");
      expect(JSON.parse(String(calls[0].init.body)).model).toBe("test-model");
      expect(title).toBe("Software Intern Resume");
      expect(content.projects.map((project) => project.title)).toEqual(["Web App"]);
    },
  );
});

it("maps a rate-limited endpoint to a retryable AiError", async () => {
  await withCompatEndpoint(
    () => new Response("slow down", { status: 429 }),
    async () => {
      await expect(draftResume("Software intern", ["React"], [web])).rejects.toMatchObject({
        status: 503,
        retryable: true,
      });
    },
  );
});

it("uses the Gemini SDK when only GEMINI_API_KEY is set", async () => {
  const saved = { ...process.env };
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_MODEL;
  delete process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY = "test-gemini-key";
  genai.generateContent.mockResolvedValue({
    text: JSON.stringify({
      title: "Gemini Resume",
      skills: ["react"],
      projects: [{ projectId: 2, bullets: ["Built a React app."] }],
    }),
    usageMetadata: { thoughtsTokenCount: 1, candidatesTokenCount: 2 },
  });
  try {
    const { title, content } = await draftResume("Software intern", ["React"], [web]);
    expect(genai.generateContent).toHaveBeenCalledTimes(1);
    expect(genai.generateContent.mock.calls[0][0].model).toBe("gemini-3.8-flash");
    expect(title).toBe("Gemini Resume");
    expect(content.projects.map((project) => project.title)).toEqual(["Web App"]);
  } finally {
    process.env = saved;
    genai.generateContent.mockReset();
  }
});
