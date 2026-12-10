/**
 * 所有頁面的路由表：哪個網址顯示哪個頁面
 *
 * 第 2 課只有首頁。登入頁、註冊頁、守門員（RequireAuth、GuestOnly）在第 5～7 課加。
 */
import { createBrowserRouter } from "react-router";
import { HomePage } from "../pages/HomePage";

export const router = createBrowserRouter([{ path: "/", element: <HomePage /> }]);
