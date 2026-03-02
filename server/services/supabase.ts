import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let _client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) return null;

  if (!_client) {
    _client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return _client;
}

export function isSupabaseConfigured(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
}

export async function syncProjectToSupabase(project: {
  id: string;
  name: string;
  description: string;
  type: string;
  status: string;
  progress: number;
}): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: "Supabase not configured" };
  }

  try {
    const { error } = await client
      .from("projects")
      .upsert({
        id: project.id,
        name: project.name,
        description: project.description,
        type: project.type,
        status: project.status,
        progress: project.progress,
        updated_at: new Date().toISOString(),
      });

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getProjectFromSupabase(
  projectId: string
): Promise<any | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .single();

    if (error) throw error;
    return data;
  } catch {
    return null;
  }
}

export async function storeEncryptedApiKey(
  projectId: string,
  keyName: string,
  keyValue: string
): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: "Supabase not configured" };
  }

  try {
    const { error } = await client.from("project_api_keys").upsert({
      project_id: projectId,
      key_name: keyName,
      // In production, values should be encrypted via Supabase Vault
      // For now we store a masked version
      key_masked: `${keyValue.substring(0, 4)}${"*".repeat(Math.max(0, keyValue.length - 8))}${keyValue.slice(-4)}`,
      created_at: new Date().toISOString(),
    });

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getProjectApiKeys(
  projectId: string
): Promise<Array<{ keyName: string; keyMasked: string }>> {
  const client = getSupabaseClient();
  if (!client) return [];

  try {
    const { data, error } = await client
      .from("project_api_keys")
      .select("key_name, key_masked")
      .eq("project_id", projectId);

    if (error) throw error;
    return (data || []).map((row: any) => ({
      keyName: row.key_name,
      keyMasked: row.key_masked,
    }));
  } catch {
    return [];
  }
}

export async function getSupabaseHealth(): Promise<{
  connected: boolean;
  url: string | null;
  projectRef: string | null;
}> {
  const url = process.env.SUPABASE_URL || null;
  const client = getSupabaseClient();

  if (!client || !url) {
    return { connected: false, url: null, projectRef: null };
  }

  try {
    const { error } = await client.from("projects").select("id").limit(1);
    const ref = url.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1] || null;
    return { connected: !error, url, projectRef: ref };
  } catch {
    const ref = url.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1] || null;
    return { connected: false, url, projectRef: ref };
  }
}
