import type { AuthProvider, AuthSession } from "../auth/AuthProvider.ts";
import type { CloudBackend, RemoteStore } from "./RemoteStore.ts";

// drive.appdata only reaches a hidden folder owned by this application, never the user's own files.
const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";
const IDENTITY_SCRIPT = "https://accounts.google.com/gsi/client";
const FILE_PREFIX = "bld-trainer-snapshot-";

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

interface TokenClient {
  requestAccessToken(): void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
            error_callback: (error: { type: string }) => void;
          }): TokenClient;
          revoke(token: string, done: () => void): void;
        };
      };
    };
  }
}

async function request(
  token: string,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(url, { ...init, headers, cache: "no-store" });
  if (response.status === 401)
    throw new Error("The Google session expired. Sign in again.");
  if (!response.ok)
    throw new Error(`Google Drive request failed (${response.status}).`);
  return response;
}

class GoogleAuthProvider implements AuthProvider {
  readonly id = "google";
  readonly label = "Google";
  private readonly clientId: string;
  private script: Promise<void> | undefined;

  constructor(clientId: string) {
    this.clientId = clientId;
  }

  get isConfigured(): boolean {
    return this.clientId !== "";
  }

  prepare(): Promise<void> {
    this.script ??= new Promise((resolve, reject) => {
      const element = document.createElement("script");
      element.src = IDENTITY_SCRIPT;
      element.onload = () => resolve();
      element.onerror = () => {
        this.script = undefined;
        element.remove();
        reject(
          new Error("Could not load Google sign-in. Check your connection."),
        );
      };
      document.head.append(element);
    });
    return this.script;
  }

  async signIn(): Promise<AuthSession> {
    if (!window.google) await this.prepare();
    const oauth = window.google!.accounts.oauth2;
    const response = await new Promise<TokenResponse>((resolve, reject) => {
      oauth
        .initTokenClient({
          client_id: this.clientId,
          scope: SCOPE,
          callback: resolve,
          error_callback: (error) =>
            reject(new Error(`Sign-in was not completed (${error.type}).`)),
        })
        .requestAccessToken();
    });
    const token = response.access_token;
    if (!token || !response.scope?.split(" ").includes(SCOPE)) {
      throw new Error("Access to the application data folder was not granted.");
    }
    const about = await request(
      token,
      `${API}/about?fields=user(permissionId,emailAddress,displayName)`,
    );
    const { user } = (await about.json()) as {
      user: {
        permissionId: string;
        emailAddress?: string;
        displayName: string;
      };
    };
    return {
      providerId: this.id,
      accountId: user.permissionId,
      displayName: user.emailAddress ?? user.displayName,
      accessToken: token,
      expiresAt: Date.now() + (response.expires_in ?? 3600) * 1000,
    };
  }

  signOut(session: AuthSession): Promise<void> {
    return new Promise(
      (resolve) =>
        window.google?.accounts.oauth2.revoke(session.accessToken, () =>
          resolve(),
        ) ?? resolve(),
    );
  }
}

interface DriveFile {
  id: string;
  createdTime: string;
  appProperties?: Record<string, string>;
}

function createDriveStore({ accessToken }: AuthSession): RemoteStore {
  return {
    async list() {
      const files: DriveFile[] = [];
      let pageToken = "";
      do {
        const query = new URLSearchParams({
          spaces: "appDataFolder",
          fields: "nextPageToken,files(id,createdTime,appProperties)",
          pageSize: "100",
          ...(pageToken ? { pageToken } : {}),
        });
        const page = (await (
          await request(accessToken, `${API}/files?${query}`)
        ).json()) as {
          files: DriveFile[];
          nextPageToken?: string;
        };
        files.push(...page.files);
        pageToken = page.nextPageToken ?? "";
      } while (pageToken);

      return files.flatMap((file) => {
        const { snapshotId, ...rest } = file.appProperties ?? {};
        if (!snapshotId) return [];
        return [
          {
            fileId: file.id,
            snapshotId,
            parentIds: Object.values(rest),
            createdAt: Date.parse(file.createdTime),
          },
        ];
      });
    },

    async download(fileId) {
      return (
        await request(accessToken, `${API}/files/${fileId}?alt=media`)
      ).text();
    },

    async upload(snapshotId, parentIds, content) {
      const appProperties = {
        snapshotId,
        ...Object.fromEntries(
          parentIds.map((id, index) => [`parent${index}`, id]),
        ),
      };
      // A resumable session has no practical size limit, which unlimited history requires.
      const session = await request(
        accessToken,
        `${UPLOAD_API}?uploadType=resumable`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `${FILE_PREFIX}${snapshotId}.json`,
            parents: ["appDataFolder"],
            appProperties,
          }),
        },
      );
      const location = session.headers.get("Location");
      if (!location)
        throw new Error("Google Drive did not open an upload session.");
      await request(accessToken, location, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: content,
      });
    },

    async remove(fileId) {
      await request(accessToken, `${API}/files/${fileId}`, {
        method: "DELETE",
      });
    },
  };
}

export function createGoogleDriveBackend(clientId: string): CloudBackend {
  return {
    auth: new GoogleAuthProvider(clientId),
    createStore: createDriveStore,
  };
}
