// Mon compte (P12, F02) : formes des réponses de l'API, partagées par le serveur et les composants.

export type Profile = {
  id: string;
  email: string;
  email_verified: boolean;
  first_name: string;
  last_name: string;
  phone: string | null;
};

export type ProfileInput = { first_name: string; last_name: string; phone: string };

export type Session = {
  id: string;
  device_name: string | null;
  device_type: "WEB" | "IOS" | "ANDROID" | string;
  user_agent: string | null;
  started_at: string;
  last_used_at: string;
  current: boolean;
};

/** Nom lisible d'un appareil : son nom, sinon le navigateur et le système tirés de l'agent utilisateur. */
export function deviceLabel(session: Pick<Session, "device_name" | "device_type" | "user_agent">): string {
  if (session.device_name) return session.device_name;
  if (session.device_type === "IOS") return "Application iPhone";
  if (session.device_type === "ANDROID") return "Application Android";
  const agent = session.user_agent ?? "";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\//.test(agent)
      ? "Firefox"
      : /Chrome\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Navigateur";
  const system = /iPhone|iPad/.test(agent)
    ? "iPhone"
    : /Android/.test(agent)
      ? "Android"
      : /Mac OS X/.test(agent)
        ? "Mac"
        : /Windows/.test(agent)
          ? "Windows"
          : /Linux/.test(agent)
            ? "Linux"
            : null;
  return system ? `${browser} sur ${system}` : browser;
}
