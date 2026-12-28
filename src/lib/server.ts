import "server-only";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  Attachment,
  Room,
  TTL,
  MAX_TOTAL,
  validFile,
  validSignature,
  validRoom,
  LANGUAGES,
} from "./shared";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const isCloud = !!(url && secret && key);
const db = isCloud
  ? createClient(url!, secret!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;
const root =
  process.env.SYNCDROP_DATA_DIR || path.join(process.cwd(), ".syncdrop");
const disk = path.join(root, "state.json");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type LocalRoom = Omit<Room, "files" | "online" | "me"> & {
  members: Record<string, number>;
  files: Attachment[];
};
type LocalState = { rooms: Record<string, LocalRoom> };
export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function requireLocal() {
  if (url || secret || key)
    throw new ApiError(
      "Incomplete Supabase configuration. Set all three keys or leave them blank for local development.",
      503,
    );
  if (
    process.env.VERCEL ||
    (process.env.NODE_ENV === "production" &&
      process.env.ALLOW_LOCAL_PRODUCTION !== "1")
  )
    throw new ApiError(
      "Configure Supabase for production (or explicitly enable local production).",
      503,
    );
}
function read(): LocalState {
  requireLocal();
  fs.mkdirSync(root, { recursive: true });
  const s: LocalState = fs.existsSync(disk)
    ? JSON.parse(fs.readFileSync(disk, "utf8"))
    : { rooms: {} };
  let changed = false;
  for (const [id, r] of Object.entries(s.rooms)) {
    if (Date.parse(r.expires_at) <= Date.now()) {
      fs.rmSync(path.join(root, "files", id), { recursive: true, force: true });
      delete s.rooms[id];
      changed = true;
    } else
      for (const f of r.files) {
        if (
          f.state === "pending" &&
          Date.now() - Date.parse(f.created_at) > 7800000
        ) {
          fs.rmSync(path.join(root, "files", f.file_path), { force: true });
          f.state = "deleted";
          changed = true;
        }
      }
  }
  if (changed) write(s);
  return s;
}
function write(s: LocalState) {
  fs.writeFileSync(disk + ".tmp", JSON.stringify(s));
  fs.renameSync(disk + ".tmp", disk);
}
function expire(r: LocalRoom) {
  r.updated_at = new Date().toISOString();
  r.expires_at = new Date(Date.now() + TTL).toISOString();
}
function localRoom(s: LocalState, id: string, user: string) {
  const r = Object.hasOwn(s.rooms, id) ? s.rooms[id] : undefined;
  if (!r || Date.parse(r.expires_at) <= Date.now())
    throw new ApiError("Room expired or not found", 404);
  if (!Object.hasOwn(r.members, user))
    throw new ApiError("Join the room first", 403);
  return r;
}
function snapshot(r: LocalRoom, user: string): Room {
  const { members, files, ...rest } = r;
  return {
    ...rest,
    files: files.filter((f) => f.state === "ready"),
    online: Object.values(members).filter((t) => Date.now() - t < 60000).length,
    me: user,
  };
}
function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) {
    console.error(result.error.message);
    throw new ApiError(
      result.error.message.includes("quota")
        ? "Room storage quota reached"
        : result.error.message.includes("rate limit")
          ? "Slow down and try again"
          : "Database operation failed",
      result.error.message.includes("quota")
        ? 409
        : result.error.message.includes("rate limit")
          ? 429
          : 500,
    );
  }
  return result.data;
}
const rateMap = new Map<string, { n: number; until: number }>();
async function rate(user: string, action: string, limit: number) {
  if (db) {
    check(
      await db.rpc("sd_rate", { p_key: user + ":" + action, p_limit: limit }),
    );
    return;
  }
  const k = user + ":" + action;
  const now = Date.now();
  if (rateMap.size > 10000)
    for (const [key, v] of rateMap) if (v.until < now) rateMap.delete(key);
  let r = rateMap.get(k);
  if (!r || r.until < now) r = { n: 0, until: now + 60000 };
  r.n++;
  rateMap.set(k, r);
  if (r.n > limit) throw new ApiError("Slow down and try again", 429);
}
export async function identity(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) throw new ApiError("Missing session", 401);
  if (db) {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) throw new ApiError("Invalid session", 401);
    return data.user.id;
  }
  requireLocal();
  if (!uuid.test(token)) throw new ApiError("Invalid local session", 401);
  return token;
}
async function cloudRoom(id: string, user: string) {
  const r = check(
    await db!
      .from("rooms")
      .select("*")
      .eq("id", id)
      .gt("expires_at", new Date().toISOString())
      .eq("deleting", false)
      .maybeSingle(),
  );
  if (!r) throw new ApiError("Room expired or not found", 404);
  const member = check(
    await db!
      .from("room_members")
      .select("user_id")
      .eq("room_id", id)
      .eq("user_id", user)
      .maybeSingle(),
  );
  if (!member) throw new ApiError("Join the room first", 403);
  return r;
}
export async function getRoom(
  id: string,
  user: string,
  heartbeat = false,
): Promise<Room> {
  if (!db) {
    const s = read();
    const r = localRoom(s, id, user);
    if (heartbeat) {
      r.members[user] = Date.now();
      write(s);
    }
    return snapshot(r, user);
  }
  const r = await cloudRoom(id, user);
  if (heartbeat)
    check(
      await db
        .from("room_members")
        .update({ last_seen: new Date().toISOString() })
        .eq("room_id", id)
        .eq("user_id", user),
    );
  const [files, count] = await Promise.all([
    db
      .from("attachments")
      .select("*")
      .eq("room_id", id)
      .eq("state", "ready")
      .order("created_at", { ascending: false }),
    db
      .from("room_members")
      .select("user_id", { count: "exact", head: true })
      .eq("room_id", id)
      .gt("last_seen", new Date(Date.now() - 60000).toISOString()),
  ]);
  return {
    ...r,
    files: check(files) || [],
    online: count.count ?? 0,
    me: user,
  };
}
export async function join(id: string, user: string) {
  if (!validRoom(id)) throw new ApiError("Invalid room name");
  await rate(user, "join", 15);
  if (db) {
    check(await db.rpc("sd_join", { p_room: id, p_user: user }));
    return getRoom(id, user, true);
  }
  const s = read();
  let r = Object.hasOwn(s.rooms, id) ? s.rooms[id] : undefined;
  if (r && Date.parse(r.expires_at) <= Date.now()) {
    fs.rmSync(path.join(root, "files", id), { recursive: true, force: true });
    delete s.rooms[id];
    r = undefined;
  }
  if (!r) {
    r = {
      id,
      content: "",
      language: "plaintext",
      revision: 0,
      expires_at: "",
      updated_at: "",
      members: {},
      files: [],
    };
    expire(r);
    s.rooms[id] = r;
  }
  r.members[user] = Date.now();
  write(s);
  return snapshot(r, user);
}
export async function save(
  id: string,
  user: string,
  content: unknown,
  language: unknown,
  revision: unknown,
) {
  if (
    typeof content !== "string" ||
    content.length > 100000 ||
    typeof language !== "string" ||
    !LANGUAGES.includes(language) ||
    typeof revision !== "number" ||
    !Number.isInteger(revision) ||
    revision < 0
  )
    throw new ApiError("Invalid editor data");
  await rate(user, "save", 180);
  if (db) {
    await cloudRoom(id, user);
    const data = check(
      await db
        .from("rooms")
        .update({
          content,
          language,
          revision: revision + 1,
          updated_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + TTL).toISOString(),
        })
        .eq("id", id)
        .eq("revision", revision)
        .gt("expires_at", new Date().toISOString())
        .eq("deleting", false)
        .select("revision")
        .maybeSingle(),
    );
    if (!data)
      throw new ApiError(
        "Another user edited the room. Review the latest text before saving.",
        409,
      );
    return getRoom(id, user);
  }
  const s = read();
  const r = localRoom(s, id, user);
  if (r.revision !== revision)
    throw new ApiError(
      "Another user edited the room. Review the latest text before saving.",
      409,
    );
  r.content = content;
  r.language = language;
  r.revision++;
  expire(r);
  write(s);
  return snapshot(r, user);
}
export async function reserve(
  id: string,
  user: string,
  name: unknown,
  type: unknown,
  size: unknown,
) {
  if (
    typeof name !== "string" ||
    typeof type !== "string" ||
    typeof size !== "number" ||
    !validFile(name, type, size)
  )
    throw new ApiError("Use a PNG, JPEG, WebP or PDF up to 5 MiB.");
  await rate(user, "upload", 10);
  const file: Attachment = {
    id: randomUUID(),
    room_id: id,
    file_name: name,
    file_type: type,
    file_size: size,
    file_path: "",
    uploaded_by: user,
    created_at: new Date().toISOString(),
    state: "pending",
  };
  file.file_path = id + "/" + file.id;
  if (db) {
    await cloudRoom(id, user);
    check(
      await db.rpc("sd_reserve", {
        p_id: file.id,
        p_room: id,
        p_user: user,
        p_name: name,
        p_type: type,
        p_size: size,
        p_path: file.file_path,
      }),
    );
    const data = check(
      await db.storage.from("room-files").createSignedUploadUrl(file.file_path),
    );
    return { file, token: data!.token };
  }
  const s = read();
  const r = localRoom(s, id, user);
  const active = r.files.filter(
    (f) =>
      f.state !== "deleted" &&
      (f.state === "ready" || Date.now() - Date.parse(f.created_at) < 7800000),
  );
  if (
    active.length >= 10 ||
    active.reduce((n, f) => n + f.file_size, 0) + size > MAX_TOTAL
  )
    throw new ApiError("Room quota reached (10 files / 25 MiB)", 409);
  r.files.push(file);
  write(s);
  return { file, token: null };
}
async function attachment(
  id: string,
  user: string,
  fileId: string,
  pending = false,
) {
  if (!uuid.test(fileId)) throw new ApiError("Invalid attachment");
  if (db) {
    await cloudRoom(id, user);
    const f = check(
      await db
        .from("attachments")
        .select("*")
        .eq("room_id", id)
        .eq("id", fileId)
        .maybeSingle(),
    ) as Attachment | null;
    if (!f || f.state === "deleted" || (!pending && f.state !== "ready"))
      throw new ApiError("File not found", 404);
    return f;
  }
  const r = localRoom(read(), id, user);
  const f = r.files.find((x) => x.id === fileId);
  if (!f || f.state === "deleted" || (!pending && f.state !== "ready"))
    throw new ApiError("File not found", 404);
  return f;
}
export async function uploadLocal(
  id: string,
  user: string,
  fileId: string,
  file: File,
) {
  if (db) throw new ApiError("Use signed cloud uploads");
  const f = await attachment(id, user, fileId, true);
  if (f.uploaded_by !== user || f.state !== "pending")
    throw new ApiError("Not authorized", 403);
  if (file.size !== f.file_size || file.size > 5242880)
    throw new ApiError("Invalid file size");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validSignature(bytes, f.file_type))
    throw new ApiError("Invalid file signature");
  const target = path.join(root, "files", f.file_path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
}
export async function complete(id: string, user: string, fileId: string) {
  const f = await attachment(id, user, fileId, true);
  if (f.uploaded_by !== user) throw new ApiError("Not authorized", 403);
  if (f.state === "ready") return getRoom(id, user);
  if (Date.now() - Date.parse(f.created_at) > 7200000)
    throw new ApiError("Upload reservation expired", 409);
  let bytes: Uint8Array;
  if (db) {
    const blob = check(
      await db.storage.from("room-files").download(f.file_path),
    );
    bytes = new Uint8Array(await blob!.arrayBuffer());
  } else {
    const target = path.join(root, "files", f.file_path);
    if (!fs.existsSync(target)) throw new ApiError("File was not uploaded");
    bytes = fs.readFileSync(target);
  }
  if (bytes.length !== f.file_size || !validSignature(bytes, f.file_type))
    throw new ApiError("Invalid uploaded file");
  if (db) {
    check(
      await db.rpc("sd_complete", { p_room: id, p_id: fileId, p_user: user }),
    );
    return getRoom(id, user);
  }
  const s = read();
  const r = localRoom(s, id, user);
  r.files.find((x) => x.id === fileId)!.state = "ready";
  expire(r);
  write(s);
  return snapshot(r, user);
}
export async function fileAccess(
  id: string,
  user: string,
  fileId: string,
  download: boolean,
) {
  const f = await attachment(id, user, fileId);
  if (db) {
    const data = check(
      await db.storage
        .from("room-files")
        .createSignedUrl(
          f.file_path,
          300,
          download ? { download: f.file_name } : undefined,
        ),
    );
    return { url: data!.signedUrl };
  }
  return {
    bytes: fs.readFileSync(path.join(root, "files", f.file_path)),
    file: f,
  };
}
export async function remove(id: string, user: string, fileId: string) {
  const f = await attachment(id, user, fileId, true);
  if (f.uploaded_by !== user)
    throw new ApiError("Only the uploader can delete this file", 403);
  if (db) {
    if (f.state === "pending") {
      throw new ApiError("Pending uploads expire automatically", 409);
    }
    check(await db.storage.from("room-files").remove([f.file_path]));
    check(
      await db
        .from("attachments")
        .update({ state: "deleted" })
        .eq("id", fileId),
    );
    return getRoom(id, user);
  }
  const s = read();
  const r = localRoom(s, id, user);
  fs.rmSync(path.join(root, "files", f.file_path), { force: true });
  r.files.find((x) => x.id === fileId)!.state = "deleted";
  write(s);
  return snapshot(r, user);
}
export async function cleanup() {
  if (!db) {
    const s = read();
    let removed = 0;
    for (const [id, r] of Object.entries(s.rooms)) {
      if (Date.parse(r.expires_at) < Date.now()) {
        fs.rmSync(path.join(root, "files", id), {
          force: true,
          recursive: true,
        });
        delete s.rooms[id];
        removed++;
      } else
        for (const f of r.files)
          if (
            f.state === "pending" &&
            Date.now() - Date.parse(f.created_at) > 7800000
          ) {
            fs.rmSync(path.join(root, "files", f.file_path), { force: true });
            f.state = "deleted";
          }
    }
    write(s);
    return { removed };
  }
  const old = check(await db.rpc("sd_claim_cleanup")) as { id: string }[];
  let removed = 0;
  for (const r of old) {
    const files = check(
      await db.from("attachments").select("file_path").eq("room_id", r.id),
    );
    const paths = (files || []).map((f) => f.file_path);
    if (paths.length) {
      const { error } = await db.storage.from("room-files").remove(paths);
      if (error) {
        console.error(error.message);
        continue;
      }
    }
    check(await db.from("rooms").delete().eq("id", r.id).eq("deleting", true));
    removed++;
  }
  const pending = check(
    await db
      .from("attachments")
      .select("id,file_path")
      .eq("state", "pending")
      .lt("created_at", new Date(Date.now() - 7800000).toISOString())
      .limit(100),
  );
  for (const f of pending || []) {
    const { error } = await db.storage.from("room-files").remove([f.file_path]);
    if (!error)
      await db
        .from("attachments")
        .update({ state: "deleted" })
        .eq("id", f.id)
        .eq("state", "pending");
  }
  return { removed };
}
export function failure(error: unknown) {
  if (error instanceof ApiError)
    return Response.json({ error: error.message }, { status: error.status });
  console.error(error);
  return Response.json(
    { error: "Something went wrong. Try again." },
    { status: 500 },
  );
}
