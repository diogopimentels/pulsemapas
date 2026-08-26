import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  api,
  clearSession,
  getToken,
  getUsername,
  type Montadora,
} from "@/api";
import { BoardsScreen } from "@/BoardsScreen";
import { CinemaShell } from "@/components/CinemaShell";
import { LoginScreen } from "@/LoginScreen";
import { MontadorasScreen } from "@/MontadorasScreen";
import { ViewerScreen } from "@/ViewerScreen";

type Screen = "login" | "makers" | "boards" | "viewer";

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => (getToken() ? "makers" : "login"));
  const [username, setUsername] = useState(() => getUsername() || "");
  const [maker, setMaker] = useState<Montadora | null>(null);
  const [boardId, setBoardId] = useState<number | null>(null);

  useEffect(() => {
    if (screen === "login") return;
    api.me().catch(() => {
      clearSession();
      setScreen("login");
      setUsername("");
      setMaker(null);
      setBoardId(null);
    });
  }, [screen]);

  const onLogout = useCallback(() => {
    clearSession();
    setUsername("");
    setMaker(null);
    setBoardId(null);
    setScreen("login");
  }, []);

  let body: ReactNode = null;

  if (screen === "login") {
    body = (
      <LoginScreen
        onSuccess={(u) => {
          setUsername(u);
          setScreen("makers");
        }}
      />
    );
  } else if (screen === "makers" || !maker) {
    body = (
      <MontadorasScreen
        username={username}
        onLogout={onLogout}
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

  return <CinemaShell>{body}</CinemaShell>;
}
