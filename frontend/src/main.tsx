import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "./index.css";
import { router } from "./app/router.tsx";

// 第 5 課加回 zodConfig（要放第一行）；第 6 課加回 QueryClientProvider；第 7 課加回 initializeAuth
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* RouterProvider：依網址顯示 router.tsx 裡對應的頁面 */}
    <RouterProvider router={router} />
  </StrictMode>,
);
