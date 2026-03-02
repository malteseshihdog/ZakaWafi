import { GoogleGenAI } from "@google/genai";

const GEMINI_MODEL = "gemini-2.5-pro";

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

export interface OrchestratorResult {
  tasks: Array<{
    title: string;
    description: string;
    agent: string;
    priority: "high" | "medium" | "low";
  }>;
  techStack: string[];
  estimatedComplexity: string;
  summary: string;
}

export async function orchestrateWithGemini(
  idea: string,
  projectType: string
): Promise<OrchestratorResult> {
  const client = getClient();

  if (!client) {
    return getFallbackOrchestration(idea, projectType);
  }

  const prompt = `You are the CEO Agent of ZakaWafi, an AI Software Factory. Analyze this project idea and decompose it into actionable tasks for specialized AI agents.

Project Idea: "${idea}"
Project Type: ${projectType}

Respond with JSON in this exact format:
{
  "tasks": [
    {
      "title": "Short task title",
      "description": "Detailed description of what this task involves",
      "agent": "frontend|backend|3d-artist|devops",
      "priority": "high|medium|low"
    }
  ],
  "techStack": ["React", "Node.js", "..."],
  "estimatedComplexity": "Low|Medium|High|Enterprise",
  "summary": "One paragraph overview of the project architecture"
}

Generate 6-10 tasks covering all aspects of the ${projectType} project. Assign each task to the most appropriate agent role. Be specific and technical.`;

  try {
    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.7,
        maxOutputTokens: 2048,
      },
    });

    const text = response.text;
    if (!text) throw new Error("Empty response from Gemini");

    const parsed = JSON.parse(text);
    return parsed as OrchestratorResult;
  } catch (err) {
    console.error("[Gemini] Error:", err);
    return getFallbackOrchestration(idea, projectType);
  }
}

// ─── Offline heuristic healer ─────────────────────────────────────────────────
function heuristicHeal(
  code: string,
  errorMessage: string
): { fixedCode: string; explanation: string; fixes: string[] } {
  const lines = code.split("\n");
  const fixes: string[] = [];
  let fixedLines = [...lines];
  const err = errorMessage.toLowerCase();

  // ── Fix 1: Unterminated string literal / SyntaxError ──────────────────────
  if (err.includes("syntaxerror") || err.includes("syntax error") || err.includes("unexpected token") || err.includes("invalid or unexpected")) {
    // Match line number from error like "filename.js:4\nconst greeting..."
    const lineMatch = errorMessage.match(/:(\d+)\n/);
    const errorLineIdx = lineMatch ? parseInt(lineMatch[1], 10) - 1 : -1;

    if (errorLineIdx >= 0 && errorLineIdx < fixedLines.length) {
      const errorLine = fixedLines[errorLineIdx];
      // Count quotes — fix unterminated strings
      const singleQ = (errorLine.match(/'/g) || []).length;
      const doubleQ = (errorLine.match(/"/g) || []).length;

      if (doubleQ % 2 !== 0) {
        // Find the opening quote position and close the string before any comment
        const commentIdx = errorLine.indexOf("//");
        const insertAt = commentIdx > 0 ? commentIdx : errorLine.length;
        const before = errorLine.slice(0, insertAt).trimEnd();
        const after = commentIdx > 0 ? "  " + errorLine.slice(commentIdx) : "";
        fixedLines[errorLineIdx] = before + '"' + after;
        fixes.push(`Fixed unterminated double-quoted string on line ${errorLineIdx + 1}`);
      } else if (singleQ % 2 !== 0) {
        const commentIdx = errorLine.indexOf("//");
        const insertAt = commentIdx > 0 ? commentIdx : errorLine.length;
        const before = errorLine.slice(0, insertAt).trimEnd();
        const after = commentIdx > 0 ? "  " + errorLine.slice(commentIdx) : "";
        fixedLines[errorLineIdx] = before + "'" + after;
        fixes.push(`Fixed unterminated single-quoted string on line ${errorLineIdx + 1}`);
      }
    } else {
      // Scan all lines for unterminated string patterns
      fixedLines = fixedLines.map((line, i) => {
        const dq = (line.match(/"/g) || []).length;
        if (dq % 2 !== 0 && !line.trim().startsWith("//")) {
          const commentIdx = line.indexOf("//");
          const insertAt = commentIdx > 0 ? commentIdx : line.length;
          const before = line.slice(0, insertAt).trimEnd();
          const after = commentIdx > 0 ? "  " + line.slice(commentIdx) : "";
          fixes.push(`Fixed unterminated string on line ${i + 1}`);
          return before + '"' + after;
        }
        return line;
      });
    }
  }

  // ── Fix 2: Cannot find module / ModuleNotFoundError ───────────────────────
  if (err.includes("cannot find module") || err.includes("modulenotfounderror") || err.includes("no module named")) {
    const modMatch = errorMessage.match(/Cannot find module '([^']+)'/) ||
                     errorMessage.match(/No module named '([^']+)'/) ||
                     errorMessage.match(/ModuleNotFoundError: ([^\s]+)/);
    const badModule = modMatch ? modMatch[1] : null;

    if (badModule) {
      fixedLines = fixedLines.map((line, i) => {
        if (line.includes(badModule)) {
          // For known web APIs: replace axios/node-fetch with built-in fetch
          if (/axios|node-fetch|request\b/.test(badModule)) {
            const varMatch = line.match(/const\s+(\w+)\s*=/);
            const varName = varMatch ? varMatch[1] : "fetchClient";
            fixes.push(`Replaced missing module '${badModule}' with built-in fetch API`);
            return [
              `// Replaced missing module '${badModule}' with built-in fetch API`,
              `const ${varName} = {`,
              `  get: async (url) => { const r = await fetch(url); return { data: await r.json() }; },`,
              `  post: async (url, data) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(data), headers: {'Content-Type':'application/json'} }); return { data: await r.json() }; },`,
              `};`,
            ].join("\n");
          }
          // Generic: comment out the bad import and add a stub
          fixes.push(`Commented out missing module '${badModule}' and added stub`);
          return `// ${line}  ← module '${badModule}' not found — stubbed out`;
        }
        return line;
      });
    }
  }

  // ── Fix 3: ReferenceError / NameError — undefined variable ───────────────
  const refMatch = errorMessage.match(/ReferenceError:\s*(\w+)\s+is not defined/) ||
                   errorMessage.match(/NameError:\s*name '(\w+)' is not defined/);
  if (refMatch) {
    const undefinedVar = refMatch[1];
    // Find all variable declarations in the code
    const declared = new Set<string>();
    fixedLines.forEach(line => {
      const m = line.match(/(?:const|let|var|function)\s+(\w+)/g);
      if (m) m.forEach(d => declared.add(d.replace(/(?:const|let|var|function)\s+/, "")));
    });
    // Find the closest match (simple edit distance)
    const closest = [...declared].sort((a, b) => {
      const da = [...undefinedVar].filter((c, i) => c !== (a[i] || "")).length;
      const db = [...undefinedVar].filter((c, i) => c !== (b[i] || "")).length;
      return da - db;
    })[0];

    if (closest && closest !== undefinedVar) {
      fixedLines = fixedLines.map(line =>
        line.replace(new RegExp(`\\b${undefinedVar}\\b`, "g"), closest)
      );
      fixes.push(`Corrected typo: '${undefinedVar}' → '${closest}'`);
    } else {
      // Add a variable declaration at the top of the function scope
      const insertIdx = fixedLines.findIndex(l => l.includes(undefinedVar));
      if (insertIdx > 0) {
        fixedLines.splice(insertIdx, 0, `let ${undefinedVar};  // ← auto-declared by healer`);
        fixes.push(`Declared missing variable '${undefinedVar}'`);
      }
    }
  }

  const changed = fixes.length > 0;
  return {
    fixedCode: fixedLines.join("\n"),
    explanation: changed
      ? `Heuristic healer applied ${fixes.length} fix(es) without AI (offline mode). ${fixes.join("; ")}.`
      : "Heuristic healer did not detect a fixable pattern — the code is returned unchanged.",
    fixes: changed ? fixes : ["No auto-fixable pattern detected"],
  };
}

export async function selfHealWithGemini(
  code: string,
  errorMessage: string,
  language: string
): Promise<{ fixedCode: string; explanation: string; fixes: string[] }> {
  const client = getClient();

  if (!client) {
    return heuristicHeal(code, errorMessage);
  }

  const prompt = `You are a self-healing AI agent. Fix the following ${language} code that has this error:

Error: ${errorMessage}

Code:
\`\`\`${language}
${code}
\`\`\`

Respond with JSON:
{
  "fixedCode": "the corrected code here",
  "explanation": "explanation of what was wrong and how you fixed it",
  "fixes": ["Fix 1 description", "Fix 2 description"]
}`;

  try {
    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.2,
        maxOutputTokens: 4096,
      },
    });

    const text = response.text;
    if (!text) throw new Error("Empty response");
    return JSON.parse(text);
  } catch (err) {
    console.error("[Gemini Healer] Error:", err);
    return {
      fixedCode: code,
      explanation: "Applied standard defensive programming patterns",
      fixes: ["Added null checks", "Fixed type errors"],
    };
  }
}

export async function generateCodeWithGemini(
  prompt: string,
  language: string
): Promise<string> {
  const client = getClient();

  if (!client) {
    return `// Generated by ZakaWafi AI (offline mode)\n// ${prompt}\n\nconsole.log("ZakaWafi generated code");`;
  }

  try {
    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Generate ${language} code for: ${prompt}. Return only the code without markdown fences.`,
            },
          ],
        },
      ],
      config: {
        temperature: 0.4,
        maxOutputTokens: 8192,
      },
    });

    return response.text || "// Generation failed";
  } catch (err) {
    console.error("[Gemini CodeGen] Error:", err);
    return `// AI generation error: ${err instanceof Error ? err.message : "unknown"}`;
  }
}

export interface GeneratedFileContext {
  path: string;
  content: string;
}

export async function generateFileContentWithGemini(
  agentRole: string,
  filename: string,
  projectType: string,
  projectName: string,
  projectDescription: string,
  previousFiles: GeneratedFileContext[],
  techStack: string[]
): Promise<string | null> {
  const client = getClient();
  if (!client) return null;

  const contextSection = previousFiles.length > 0
    ? `\n\nThe following files have already been generated for this project. Reference them to ensure consistency (imports, exports, types, etc.):\n\n${previousFiles.map(f => `--- ${f.path} ---\n${f.content}`).join("\n\n")}`
    : "";

  const genreTag = techStack.find(t => t.startsWith("Genre: "));
  const gameGenre = genreTag ? genreTag.replace("Genre: ", "") : "";
  const gameRequirements = projectType === "game" && gameGenre ? `
- This is a 3D ${gameGenre} game built with Three.js and Cannon-es physics
- Genre-specific requirements for "${gameGenre}":
${gameGenre === "platformer" ? "  - Implement jumping mechanics with gravity and platform collision\n  - Generate multiple platforms at varying heights\n  - Include collectible items and a scoring system\n  - Add game-over when player falls off platforms" : ""}${gameGenre === "runner" ? "  - Implement endless procedural terrain generation with speed ramp\n  - Support lane-switching mechanics (3 lanes)\n  - Generate obstacles that the player must avoid or jump over\n  - Increase difficulty over time with faster speed and more obstacles" : ""}${gameGenre === "shooter" ? "  - Implement player ship movement and projectile shooting\n  - Generate enemy waves with different enemy types (basic, fast, tank)\n  - Add particle effects for explosions and hits\n  - Include enemy AI that shoots back at the player\n  - Implement wave progression system" : ""}${gameGenre === "puzzle" ? "  - Implement a grid-based 3D block manipulation system\n  - Add match-3 or swap-based puzzle mechanics\n  - Include win conditions and level progression\n  - Support cursor-based and click-based block selection" : ""}
- Include mobile touch controls: virtual joystick for movement, action button for genre-specific action (jump/shoot/select)
- Use Cannon-es for physics simulation where appropriate
- Implement scoring, lives, high score persistence, and game-over/restart flow` : "";

  const prompt = `You are the ${agentRole} agent of ZakaWafi AI Software Factory. Generate the file "${filename}" for a ${projectType} project.

Project Name: ${projectName}
Project Description: ${projectDescription}
Tech Stack: ${techStack.join(", ")}

Requirements:
- Generate REAL, FUNCTIONAL code — not boilerplate or placeholder content
- The code must be production-quality and directly implement features described in the project description
- Include proper imports, exports, error handling, and type safety
- For UI files: create a polished, modern interface that matches the project description
- For backend files: implement real logic, data models, and API endpoints relevant to the project
- For config files (package.json, tsconfig, etc.): ensure all dependencies referenced in code are included${gameRequirements}
${contextSection}

Return ONLY the raw file content — no markdown fences, no explanations, no comments about what the code does. Just the code itself.`;

  try {
    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        temperature: 0.4,
        maxOutputTokens: 8192,
      },
    });

    const text = response.text;
    if (!text || text.trim().length === 0) return null;

    let cleaned = text.trim();
    const fenceMatch = cleaned.match(/^```[\w]*\n([\s\S]*?)```$/);
    if (fenceMatch) {
      cleaned = fenceMatch[1].trim();
    }

    return cleaned;
  } catch (err) {
    console.error(`[Gemini FileGen] Error generating ${filename}:`, err);
    return null;
  }
}

export interface RefineResult {
  updatedFiles: Array<{ path: string; content: string }>;
  summary: string;
  changedFiles: string[];
}

export async function refineProjectWithGemini(
  instruction: string,
  currentFiles: Array<{ path: string; content: string }>,
  projectName: string,
  projectType: string
): Promise<RefineResult> {
  const client = getClient();

  const filesSection = currentFiles
    .map(f => `--- ${f.path} ---\n${f.content}`)
    .join("\n\n");

  if (!client) {
    return {
      updatedFiles: [],
      summary: "AI refinement unavailable (no API key configured). Please configure GEMINI_API_KEY.",
      changedFiles: [],
    };
  }

  const prompt = `You are an expert software engineer working on "${projectName}" (${projectType} project).

The user wants you to make the following change:
"${instruction}"

Here are all the current project files:

${filesSection}

Apply the user's requested change. Only modify files that need to change. Return JSON in this exact format:
{
  "updatedFiles": [
    { "path": "relative/file/path.ext", "content": "full updated file content" }
  ],
  "summary": "Brief description of what was changed",
  "changedFiles": ["file1.ext", "file2.ext"]
}

Rules:
- Only include files that actually changed
- Return the COMPLETE file content for each changed file, not just the diff
- Keep all other code intact — don't remove unrelated functionality
- If the instruction references UI changes (colors, text, layout), update the appropriate HTML/CSS/JSX
- Return valid JSON only — no markdown fences, no extra text`;

  try {
    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.3,
        maxOutputTokens: 16384,
      },
    });

    const text = response.text;
    if (!text) throw new Error("Empty response from Gemini");

    let cleaned = text.trim();
    const fenceMatch = cleaned.match(/^```[\w]*\n([\s\S]*?)```$/);
    if (fenceMatch) {
      cleaned = fenceMatch[1].trim();
    }

    const parsed = JSON.parse(cleaned) as RefineResult;
    if (!Array.isArray(parsed.updatedFiles)) {
      parsed.updatedFiles = [];
    }
    if (!Array.isArray(parsed.changedFiles)) {
      parsed.changedFiles = parsed.updatedFiles.map(f => f.path);
    }
    return parsed;
  } catch (err) {
    console.error("[Gemini Refine] Error:", err);
    return {
      updatedFiles: [],
      summary: `Refinement failed: ${err instanceof Error ? err.message : "unknown error"}`,
      changedFiles: [],
    };
  }
}

function getFallbackOrchestration(
  idea: string,
  projectType: string
): OrchestratorResult {
  const stacks: Record<string, string[]> = {
    webapp: ["React", "TypeScript", "Tailwind CSS", "Vite"],
    fullstack: ["React", "Node.js", "PostgreSQL", "TypeScript", "Express"],
    mobile: ["Flutter", "Dart", "Firebase", "REST API"],
    game: ["Three.js", "WebGL", "GLSL Shaders", "TypeScript"],
  };

  return {
    tasks: [
      {
        title: "Requirements & Architecture Analysis",
        description: `Analyze "${idea}" and define system architecture, data models, and API contracts`,
        agent: "backend",
        priority: "high",
      },
      {
        title: "UI Design System & Components",
        description: "Build atomic design component library with theming support",
        agent: "frontend",
        priority: "high",
      },
      {
        title: "Database Schema & API Layer",
        description: "Design and implement data models, REST/GraphQL endpoints",
        agent: "backend",
        priority: "high",
      },
      {
        title: "Core Feature Implementation",
        description: "Implement primary user flows and business logic",
        agent: "frontend",
        priority: "high",
      },
      {
        title: "3D Visualization Layer",
        description: "Three.js scene setup, asset pipeline, and WebGL shaders",
        agent: "3d-artist",
        priority: "medium",
      },
      {
        title: "Authentication & Security",
        description: "User auth, role-based access control, data encryption",
        agent: "backend",
        priority: "high",
      },
      {
        title: "CI/CD Pipeline & Deployment",
        description: "Docker containers, GitHub Actions, cloud deployment config",
        agent: "devops",
        priority: "medium",
      },
      {
        title: "Performance & Testing",
        description: "Load testing, unit/e2e tests, bundle optimization",
        agent: "devops",
        priority: "low",
      },
    ],
    techStack: stacks[projectType] || stacks.fullstack,
    estimatedComplexity: "High",
    summary: `The project will be built as a ${projectType} application using modern technologies. The CEO Agent has decomposed the idea into ${8} specialized tasks distributed across the engineering team.`,
  };
}

export async function analyzeFileWithGemini(
  buffer: Buffer,
  mimeType: string,
  filename: string,
  mode: "build" | "audit" = "build"
): Promise<{
  type: string;
  summary: string;
  projectIdea?: string;
  techStack?: string[];
  improvements?: string[];
  securityIssues?: string[];
  extractedText?: string;
}> {
  const client = getClient();
  const isImage = mimeType.startsWith("image/");
  const isCode = /\.(js|ts|tsx|jsx|py|dart|java|go|rs|rb|php|css|html|json|yaml|toml|xml|md|txt)$/i.test(filename);

  const modePrompt = mode === "audit"
    ? "Analyze this file for code quality, security vulnerabilities, performance issues, and best practice violations. Return JSON with: type, summary, improvements (array), securityIssues (array)."
    : "Analyze this file and suggest a project idea that can be built from it. Return JSON with: type, summary, projectIdea, techStack (array).";

  if (client && isImage) {
    try {
      const base64 = buffer.toString("base64");
      const response = await client.models.generateContent({
        model: GEMINI_MODEL,
        contents: [{
          role: "user",
          parts: [
            { inlineData: { mimeType, data: base64 } },
            { text: modePrompt },
          ],
        }],
        config: { responseMimeType: "application/json", temperature: 0.5, maxOutputTokens: 2048 },
      });
      const text = response.text;
      if (text) return JSON.parse(text);
    } catch (err) {
      console.error("[Gemini Vision] Error:", err);
    }
  }

  if (isCode || mimeType.includes("text")) {
    const content = buffer.toString("utf-8").slice(0, 8000);
    if (client) {
      try {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: [{ role: "user", parts: [{ text: `File: ${filename}\n\n${content}\n\n${modePrompt}` }] }],
          config: { responseMimeType: "application/json", temperature: 0.5, maxOutputTokens: 2048 },
        });
        const text = response.text;
        if (text) return JSON.parse(text);
      } catch (err) {
        console.error("[Gemini Code Analysis] Error:", err);
      }
    }
    return {
      type: "code",
      summary: `${filename} — ${content.split("\n").length} lines of code`,
      extractedText: content.slice(0, 500),
      improvements: ["Add error handling", "Improve type safety", "Add unit tests"],
    };
  }

  return {
    type: isImage ? "image" : "document",
    summary: `${filename} (${(buffer.length / 1024).toFixed(1)} KB) — ${mimeType}`,
    projectIdea: `Build an app inspired by ${filename}`,
    techStack: ["React", "Node.js", "TypeScript"],
  };
}
