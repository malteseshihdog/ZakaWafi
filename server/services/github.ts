interface GitHubFile {
  path: string;
  content: string;
}

interface GitHubRepo {
  name: string;
  fullName: string;
  url: string;
  defaultBranch: string;
  private: boolean;
}

interface CommitResult {
  sha: string;
  url: string;
  message: string;
}

function getGitHubToken(): string | null {
  return process.env.GITHUB_TOKEN || null;
}

function getBaseUrl() {
  return "https://api.github.com";
}

async function githubFetch(
  path: string,
  method = "GET",
  body?: any
): Promise<any> {
  const token = getGitHubToken();
  if (!token) throw new Error("GITHUB_TOKEN not configured");

  const res = await fetch(`${getBaseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "ZakaWafi-AI-Factory",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub API ${res.status}: ${err}`);
  }

  return res.json();
}

export async function getAuthenticatedUser(): Promise<{
  login: string;
  name: string;
  avatarUrl: string;
} | null> {
  try {
    const user = await githubFetch("/user");
    return {
      login: user.login,
      name: user.name || user.login,
      avatarUrl: user.avatar_url,
    };
  } catch {
    return null;
  }
}

export async function listUserRepos(): Promise<GitHubRepo[]> {
  const repos = await githubFetch(
    "/user/repos?sort=updated&per_page=30&type=all"
  );
  return repos.map((r: any) => ({
    name: r.name,
    fullName: r.full_name,
    url: r.html_url,
    defaultBranch: r.default_branch,
    private: r.private,
  }));
}

export async function createRepo(
  name: string,
  description: string,
  isPrivate = true
): Promise<GitHubRepo> {
  const repo = await githubFetch("/user/repos", "POST", {
    name: name.toLowerCase().replace(/\s+/g, "-"),
    description,
    private: isPrivate,
    auto_init: true,
    gitignore_template: "Node",
  });

  return {
    name: repo.name,
    fullName: repo.full_name,
    url: repo.html_url,
    defaultBranch: repo.default_branch,
    private: repo.private,
  };
}

export async function pushFiles(
  repoFullName: string,
  files: GitHubFile[],
  commitMessage: string,
  branch = "main"
): Promise<CommitResult> {
  const [owner, repo] = repoFullName.split("/");

  let latestSha: string | null = null;
  try {
    const ref = await githubFetch(
      `/repos/${owner}/${repo}/git/refs/heads/${branch}`
    );
    latestSha = ref.object.sha;
  } catch {
    // Branch may not exist yet
  }

  // Get base tree SHA
  let baseTree: string | undefined;
  if (latestSha) {
    const commit = await githubFetch(
      `/repos/${owner}/${repo}/git/commits/${latestSha}`
    );
    baseTree = commit.tree.sha;
  }

  // Create blobs for each file
  const treeItems = await Promise.all(
    files.map(async (file) => {
      const blob = await githubFetch(`/repos/${owner}/${repo}/git/blobs`, "POST", {
        content: Buffer.from(file.content).toString("base64"),
        encoding: "base64",
      });
      return {
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: blob.sha,
      };
    })
  );

  // Create tree
  const tree = await githubFetch(`/repos/${owner}/${repo}/git/trees`, "POST", {
    base_tree: baseTree,
    tree: treeItems,
  });

  // Create commit
  const newCommit = await githubFetch(
    `/repos/${owner}/${repo}/git/commits`,
    "POST",
    {
      message: commitMessage,
      tree: tree.sha,
      parents: latestSha ? [latestSha] : [],
    }
  );

  // Update reference
  await githubFetch(
    `/repos/${owner}/${repo}/git/refs/heads/${branch}`,
    "PATCH",
    {
      sha: newCommit.sha,
      force: false,
    }
  );

  return {
    sha: newCommit.sha,
    url: `https://github.com/${repoFullName}/commit/${newCommit.sha}`,
    message: commitMessage,
  };
}

export async function getFileContent(
  repoFullName: string,
  path: string,
  branch = "main"
): Promise<string | null> {
  try {
    const [owner, repo] = repoFullName.split("/");
    const file = await githubFetch(
      `/repos/${owner}/${repo}/contents/${path}?ref=${branch}`
    );
    return Buffer.from(file.content, "base64").toString("utf-8");
  } catch {
    return null;
  }
}

export function isGitHubConfigured(): boolean {
  return !!getGitHubToken();
}
