import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { errorMessage } from "../../../shared/api/client";
import { useAuth } from "../../../shared/api/ConnectionProvider";

export function useAuthCallback() {
  const { exchangeCode } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("error");
    const code = params.get("code");
    if (oauthError) {
      setError(oauthError);
      return;
    }
    if (!code) {
      setError("Login link is missing a code.");
      return;
    }
    exchangeCode(code)
      .then(() => navigate({ to: "/months", replace: true }))
      .catch((err) => setError(errorMessage(err)));
  }, [exchangeCode, navigate]);

  const backToLogin = () => {
    window.location.href = import.meta.env.BASE_URL;
  };

  return { error, backToLogin };
}
