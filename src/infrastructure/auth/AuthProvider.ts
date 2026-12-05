export interface AuthSession {
  providerId: string;
  /** Stable identifier of the account within its provider. */
  accountId: string;
  displayName: string;
  accessToken: string;
  expiresAt: number;
}

/**
 * Third-party sign-in only; the application never sees a password.
 * TODO: add a WCA provider. A WCA token cannot write to Google Drive, so it needs its own CloudBackend
 * with a RemoteStore backed by a server that verifies WCA identities.
 */
export interface AuthProvider {
  readonly id: string;
  readonly label: string;
  readonly isConfigured: boolean;
  /** Loads whatever signIn needs, so that signIn can open its popup directly from a click. */
  prepare(): Promise<void>;
  signIn(): Promise<AuthSession>;
  signOut(session: AuthSession): Promise<void>;
}
