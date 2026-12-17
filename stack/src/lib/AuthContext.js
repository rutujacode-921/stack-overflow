import { createContext, useContext, useEffect, useState } from "react";
import { toast } from "react-toastify";
import axiosInstance from "./axiosinstance";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("user");
      return stored ? JSON.parse(stored) : null;
    }
    return null;
  });
  const [loading, setloading] = useState(false);
  const [error, seterror] = useState(null);

  const persistUser = (userData, tokenOverride) => {
    if (typeof window === "undefined") return;
    const existing = localStorage.getItem("user");
    const existingToken = existing ? JSON.parse(existing)?.token : null;
    const token = tokenOverride || userData?.token || existingToken;
    const merged = { ...userData, token };
    localStorage.setItem("user", JSON.stringify(merged));
    setUser(merged);
  };

  const clearLocalSession = () => {
    setUser(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem("user");
    }
  };

  const refreshUser = async () => {
    if (typeof window === "undefined") return null;
    const stored = localStorage.getItem("user");
    if (!stored) return null;
    try {
      const res = await axiosInstance.get("/user/me");
      if (res.data?.data) {
        persistUser(res.data.data);
        return res.data.data;
      }
    } catch {
      // A dead session is handled by the auth:expired listener below.
    }
    return null;
  };

  useEffect(() => {
    refreshUser();
    const onExpired = (e) => {
      clearLocalSession();
      toast.info(e.detail || "Your session ended. Please log in again.");
    };
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, []);

  const Signup = async ({ name, email, phone, password }) => {
    setloading(true);
    seterror(null);
    try {
      const res = await axiosInstance.post("/user/signup", {
        name,
        email,
        phone,
        password,
      });
      const { data, token } = res.data;
      persistUser(data, token);
      toast.success("Signup Successful");
      return data;
    } catch (err) {
      const msg = err.response?.data?.message || "Signup failed";
      seterror(msg);
      toast.error(msg);
      throw err;
    } finally {
      setloading(false);
    }
  };

  /**
   * Returns the user on success, or `{ otpRequired, challengeId, destination, ... }`
   * when this device isn't trusted yet and an emailed code is needed.
   */
  const Login = async ({ email, password }) => {
    setloading(true);
    seterror(null);
    try {
      const res = await axiosInstance.post("/user/login", {
        email,
        password,
      });
      if (res.data.otpRequired) return res.data;
      const { data, token } = res.data;
      persistUser(data, token);
      toast.success("Login Successful");
      return data;
    } catch (err) {
      const msg = err.response?.data?.message || "Login failed";
      seterror(msg);
      toast.error(msg);
      throw err;
    } finally {
      setloading(false);
    }
  };

  const verifyLoginOtp = async ({ challengeId, code, rememberDevice }) => {
    setloading(true);
    try {
      const res = await axiosInstance.post("/user/login/verify-otp", {
        challengeId,
        code,
        rememberDevice,
      });
      const { data, token } = res.data;
      persistUser(data, token);
      toast.success("Login Successful");
      return data;
    } finally {
      setloading(false);
    }
  };

  const resendLoginOtp = async (challengeId) => {
    const res = await axiosInstance.post("/user/login/resend-otp", { challengeId });
    return res.data;
  };

  const Logout = async () => {
    try {
      await axiosInstance.post("/user/logout");
    } catch {
      // Already signed out server-side.
    }
    clearLocalSession();
    toast.info("Logged out");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        Signup,
        Login,
        verifyLoginOtp,
        resendLoginOtp,
        Logout,
        loading,
        error,
        persistUser,
        refreshUser,
        clearLocalSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
