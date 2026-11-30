type AdminDiagnosticsAccessContext = {
  isSignedIn: boolean;
  userEmail: string | null;
  role: string | null;
};

export const canUseAdminDiagnostics = ({
  isSignedIn,
  userEmail,
  role,
}: AdminDiagnosticsAccessContext): boolean =>
  isSignedIn && Boolean(userEmail?.trim()) && role === "super_admin";
