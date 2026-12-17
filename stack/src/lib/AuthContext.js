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

  const refreshUser = async () => {
    if (typeof window === "undefined") return null;
    const stored = localStorage.getItem("user");
    if (!stored) return null;
    try {
      const res = await axiosInstance.get("/subscription/me");
      if (res.data?.user) {
        persistUser(res.data.user);
        return res.data.user;
      }
    } catch {
      // ignore background refresh error if token expired
    }
    return null;
  };

  useEffect(() => {
    refreshUser();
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

  const Login = async ({ email, password }) => {
    setloading(true);
    seterror(null);
    try {
      const res = await axiosInstance.post("/user/login", {
        email,
        password,
      });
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

  const Logout = () => {
    setUser(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem("user");
    }
    toast.info("Logged out");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        Signup,
        Login,
        Logout,
        loading,
        error,
        persistUser,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
