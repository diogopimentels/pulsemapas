import { useCallback, useEffect, useState } from "react";
import {
  api,
  clearSession,
  getToken,
  getUsername,
  type Montadora,
} from "@/api";
import { BoardsScreen } from "@/BoardsScreen";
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

  if (screen === "login") {
    return (
      <LoginScreen
        onSuccess={(u) => {
          setUsername(u);
          setScreen("makers");
        }}
      />
    );
  }

  if (screen === "makers" || !maker) {
    return (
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
  }

  if (screen === "boards" || boardId == null) {
    return (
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
  }

  return (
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
