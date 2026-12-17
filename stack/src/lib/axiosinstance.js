import axios from "axios";
import { getDeviceId, getTimezone } from "./device";

export const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:5000";

/** Absolute URL for files the API serves (e.g. uploaded feed images). */
export const assetUrl = (path) =>
  !path ? "" : /^https?:\/\//.test(path) ? path : `${BACKEND_URL}${path}`;

const axiosInstance = axios.create({
  baseURL: BACKEND_URL,
  headers: {
    "Content-Type": "application/json",
  },
});
axiosInstance.interceptors.request.use((req) => {
  if (typeof window !== "undefined") {
    req.headers["X-Device-Id"] = getDeviceId();
    req.headers["X-Timezone"] = getTimezone();
    const user = localStorage.getItem("user");
    if (user) {
      const token = JSON.parse(user).token;
      if (token) {
        req.headers.Authorization = `Bearer ${token}`;
      }
    }
  }
  return req;
});

// When the server says the session is gone (revoked, idle, expired), sign out locally.
axiosInstance.interceptors.response.use(
  (res) => res,
  (err) => {
    const code = err.response?.data?.code;
    if (
      typeof window !== "undefined" &&
      err.response?.status === 401 &&
      ["SESSION_EXPIRED", "SESSION_REVOKED"].includes(code) &&
      localStorage.getItem("user")
    ) {
      window.dispatchEvent(
        new CustomEvent("auth:expired", { detail: err.response.data.message })
      );
    }
    return Promise.reject(err);
  }
);
export default axiosInstance;
