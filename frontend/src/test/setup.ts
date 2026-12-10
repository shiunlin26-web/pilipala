/**
 * 每個測試檔開始前自動執行（vitest.config.ts 的 setupFiles）
 *
 * 第 2 課只做兩件事：
 * 1. 加 jest-dom 的 matcher：expect(element).toBeInTheDocument() 這些
 * 2. 每個測試後把畫面清乾淨，測試之間不互相影響
 * MSW 假後端、TanStack Query 快取、authStore 的清理，到用到的那課再加
 */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});
