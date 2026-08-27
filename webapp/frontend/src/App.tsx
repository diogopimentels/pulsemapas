import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  api,
  clearSession,
  getProfile,
  getToken,
  getUsername,
  isStaff,
  setProfile,
  type Montadora,
  type Profile,
} from "@/api";
import { AdminScreen } from "@/AdminScreen";
import { BoardsScreen } from "@/BoardsScreen";
import { CinemaShell } from "@/components/CinemaShell";
import { EcuManualScreen } from "@/EcuManualScreen";
import { EcuWorldScreen } from "@/EcuWorldScreen";
import { HubScreen } from "@/HubScreen";
import { LoginScreen } from "@/LoginScreen";
import { MontadorasScreen } from "@/MontadorasScreen";
import { ViewerScreen } from "@/ViewerScreen";

type Screen = "login" | "hub" | "admin" | "makers" | "boards" | "viewer" | "ecuworld" | "ecu-manual";

function homeForRole(role: Profile["role"] | undefined): Screen {
  return isStaff(role) ? "admin" : "hub";
}

function syncPath(screen: Screen) {
  const path = screen === "admin" ? "/admin" : screen === "login" ? "/" : "/";
  if (window.location.pathname !== path && (screen === "admin" || screen === "login" || screen === "hub")) {
    window.history.replaceState({}, "", path);
  }
}

function initialScreen(): Screen {
  if (new URLSearchParams(window.location.search).get("logout") === "1") {
    clearSession();
    window.history.replaceState({}, "", "/");
    return "login";
  }
  if (!getToken()) return "login";
  const role = getProfile()?.role;
  // /admin na URL só faz sentido pra staff; cliente volta pro hub
  if (window.location.pathname.startsWith("/admin") && !isStaff(role)) {
    return homeForRole(role);
  }
  return homeForRole(role);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [username, setUsername] = useState(() => getUsername() || "");
  const [maker, setMaker] = useState<Montadora | null>(null);
  const [boardId, setBoardId] = useState<number | null>(null);
  const [ecuManualId, setEcuManualId] = useState<string | null>(null);

  useEffect(() => {
    syncPath(screen);
  }, [screen]);

  useEffect(() => {
    if (screen === "login") return;
    api
      .me()
      .then((r) => {
        const profile: Profile = {
          username: r.username,
          display_name: r.display_name,
          role: r.role,
          team: r.team,
        };
        setProfile(profile);
        setUsername(r.username);
        if (!isStaff(r.role) && screen === "admin") setScreen("hub");
      })
      .catch(() => {
        clearSession();
        setScreen("login");
        setUsername("");
        setMaker(null);
        setBoardId(null);
        setEcuManualId(null);
      });
  }, [screen]);

  const onLogout = useCallback(() => {
    clearSession();
    setUsername("");
    setMaker(null);
    setBoardId(null);
    setEcuManualId(null);
    setScreen("login");
  }, []);

  let body: ReactNode = null;

  if (screen === "login") {
    body = (
      <LoginScreen
        onSuccess={(u, role) => {
          setUsername(u);
          setScreen(homeForRole(role));
        }}
      />
    );
  } else if (screen === "admin") {
    body = (
      <AdminScreen
        onBack={() => setScreen("hub")}
        onLogout={onLogout}
      />
    );
  } else if (screen === "hub") {
    body = (
      <HubScreen
        username={username}
        onLogout={onLogout}
        onOpenAdmin={() => setScreen("admin")}
        onOpenEcuWorld={() => {
          setEcuManualId(null);
          setScreen("ecuworld");
        }}
        onOpenBrasilMapas={() => {
          setMaker(null);
          setBoardId(null);
          setScreen("makers");
        }}
      />
    );
  } else if (screen === "ecuworld") {
    body = (
      <EcuWorldScreen
        username={username}
        onLogout={onLogout}
        onBack={() => setScreen("hub")}
        onOpenManual={(id) => {
          setEcuManualId(id);
          setScreen("ecu-manual");
        }}
      />
    );
  } else if (screen === "ecu-manual" && ecuManualId) {
    body = (
      <EcuManualScreen
        manualId={ecuManualId}
        username={username}
        onLogout={onLogout}
        onBack={() => {
          setEcuManualId(null);
          setScreen("ecuworld");
        }}
      />
    );
  } else if (screen === "makers" || !maker) {
    body = (
      <MontadorasScreen
        username={username}
        onLogout={onLogout}
        onBack={() => setScreen("hub")}
        onPick={(m) => {
          setMaker(m);
          setBoardId(null);
          setScreen("boards");
        }}
      />
    );
  } else if (screen === "boards" || boardId == null) {
    body = (
      <BoardsScreen
        maker={maker}
        username={username}
        onLogout={onLogout}
        onBack={() => {
          setMaker(null);
          setScreen("makers");
        }}
        onPick={(id) => {
          setBoardId(id);
          setScreen("viewer");
        }}
      />
    );
  } else {
    body = (
      <ViewerScreen
        maker={maker}
        initialBoardId={boardId}
        onBack={() => {
          setBoardId(null);
          setScreen("boards");
        }}
        onLogout={onLogout}
      />
    );
  }

  return screen === "admin" ? <>{body}</> : <CinemaShell>{body}</CinemaShell>;
}
